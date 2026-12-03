import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

export type H264EncoderName =
  | 'h264_nvenc'
  | 'h264_qsv'
  | 'h264_amf'
  | 'h264_mf'
  | 'libopenh264';

export interface SelectedH264Encoder {
  encoder: H264EncoderName;
  hardware: boolean;
  args: string[];
}

interface HardwareCandidate {
  encoder: Exclude<H264EncoderName, 'libopenh264'>;
  args: string[];
}

const HARDWARE_CANDIDATES: ReadonlyArray<HardwareCandidate> = [
  {
    encoder: 'h264_nvenc',
    args: ['-c:v', 'h264_nvenc', '-preset', 'p2', '-rc', 'vbr', '-cq', '21', '-b:v', '8M'],
  },
  {
    encoder: 'h264_qsv',
    args: ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '21', '-b:v', '8M'],
  },
  {
    encoder: 'h264_amf',
    args: ['-c:v', 'h264_amf', '-quality', 'balanced', '-b:v', '8M'],
  },
  {
    encoder: 'h264_mf',
    args: ['-c:v', 'h264_mf', '-rate_control', 'quality', '-quality', '80', '-b:v', '8M'],
  },
];

const probeCache = new Map<string, SelectedH264Encoder>();

export function getSoftwareH264Encoder(): SelectedH264Encoder {
  const slices = Math.max(1, Math.min(8, os.cpus().length || 1));
  return {
    encoder: 'libopenh264',
    hardware: false,
    args: [
      '-c:v',
      'libopenh264',
      '-b:v',
      '8M',
      '-slices',
      String(slices),
      '-allow_skip_frames',
      '0',
    ],
  };
}

export function clearEncoderProbeCache(): void {
  probeCache.clear();
}

function smokeTestEncoder(ffmpegPath: string, candidate: HardwareCandidate): boolean {
  try {
    const res = spawnSync(
      ffmpegPath,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=128x128:r=30:d=0.1',
        '-frames:v',
        '2',
        '-pix_fmt',
        'yuv420p',
        ...candidate.args,
        '-f',
        'null',
        '-',
      ],
      {
        cwd: path.dirname(ffmpegPath),
        timeout: 2500,
        windowsHide: true,
        stdio: 'pipe',
        killSignal: 'SIGKILL',
      },
    );
    return !res.error && res.status === 0;
  } catch {
    return false;
  }
}

export function selectBestH264Encoder(
  ffmpegPath: string,
  opts?: { forceSoftware?: boolean; bypassCache?: boolean },
): SelectedH264Encoder {
  if (opts?.forceSoftware || process.env.PROMO_RENDER_ENCODER === 'software') {
    return getSoftwareH264Encoder();
  }

  const cacheKey = path.resolve(ffmpegPath);
  if (!opts?.bypassCache) {
    const cached = probeCache.get(cacheKey);
    if (cached) {
      return { ...cached, args: [...cached.args] };
    }
  }

  for (const candidate of HARDWARE_CANDIDATES) {
    if (smokeTestEncoder(ffmpegPath, candidate)) {
      const selected: SelectedH264Encoder = {
        encoder: candidate.encoder,
        hardware: true,
        args: [...candidate.args],
      };
      probeCache.set(cacheKey, selected);
      return { ...selected, args: [...selected.args] };
    }
  }

  const fallback = getSoftwareH264Encoder();
  probeCache.set(cacheKey, fallback);
  return { ...fallback, args: [...fallback.args] };
}

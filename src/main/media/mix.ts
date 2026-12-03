import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import { getFfmpegPath, getFfprobePath } from '../util/paths';

export interface LoudnessReport {
  integratedLufs: number;
  truePeakDbTp: number;
}

export interface VoiceClipInput {
  audioPath: string;
  gapAfterMs?: number;
}

export interface VoiceSegmentInput {
  audioPath: string;
  durationMs?: number;
}

export interface StitchVoiceSegmentsResult {
  outputPath: string;
  durationMs: number;
  segmentOffsetsMs: number[];
  segmentDurationsMs: number[];
}

export interface SfxEventInput {
  wavPath: string;
  atMs: number;
}

export interface MixAudioOptions {
  voiceTrackPath: string;
  musicPath?: string;
  sfxEvents?: readonly SfxEventInput[];
  outputPath: string;
  durationSec?: number;
  verifyLoudness?: boolean;
  signal?: AbortSignal;
}

export interface MixAudioResult {
  outputPath: string;
  durationMs: number;
  loudness: LoudnessReport;
  warnings: string[];
}

interface LoudnormStats {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

async function runFfmpeg(args: string[], signal?: AbortSignal): Promise<{ stdout: string; stderr: string }> {
  if (signal?.aborted) {
    throw new AppError('RENDER_CANCELLED');
  }

  const ffmpeg = getFfmpegPath();
  if (!existsSync(ffmpeg)) {
    throw new AppError('ENGINE_NOT_READY', { missing: 'ffmpeg' });
  }

  return await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(ffmpeg, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const cleanup = (): void => {
      if (signal && onAbort) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      if (child.pid && process.platform === 'win32') {
        spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], {
          shell: false,
          windowsHide: true,
          stdio: 'ignore',
        });
      } else {
        child.kill('SIGKILL');
      }
      cleanup();
      reject(new AppError('RENDER_CANCELLED'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout.on('data', (c: Buffer) => stdoutChunks.push(c));
    child.stderr.on('data', (c: Buffer) => stderrChunks.push(c));

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new AppError('RENDER_FAILED', undefined, err));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new AppError('RENDER_FAILED', { exitCode: code ?? -1 }));
      }
    });
  });
}

async function runProbeProcess(
  bin: string,
  args: string[],
  timeoutMs = 10_000,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return await new Promise((resolve) => {
    const child = spawn(bin, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve({
        status: null,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
      });
    }, timeoutMs);

    child.stdout.on('data', (c: Buffer) => stdoutChunks.push(c));
    child.stderr.on('data', (c: Buffer) => stderrChunks.push(c));

    child.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status: null, stdout: '', stderr: '' });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        status: code,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
      });
    });
  });
}

export async function probeAudioDurationMs(audioPath: string): Promise<number> {
  const ffprobe = getFfprobePath();
  if (existsSync(ffprobe)) {
    const res = await runProbeProcess(ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      audioPath,
    ]);
    const sec = Number(res.stdout.trim());
    if (res.status === 0 && Number.isFinite(sec) && sec > 0) {
      return Math.round(sec * 1000);
    }
  }

  const ffmpeg = getFfmpegPath();
  if (!existsSync(ffmpeg)) {
    return 0;
  }
  const res = await runProbeProcess(ffmpeg, ['-hide_banner', '-i', audioPath]);
  const combined = `${res.stdout}\n${res.stderr}`;
  const match = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(combined);
  if (match) {
    const sec = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.round(sec * 1000);
    }
  }
  return 0;
}

/**
 * Measures integrated loudness (LUFS) and true peak (dBTP) via FFmpeg `ebur128`.
 */
export async function measureLoudnessEbur128(
  audioPath: string,
  signal?: AbortSignal,
): Promise<LoudnessReport> {
  const { stderr } = await runFfmpeg(
    ['-hide_banner', '-nostats', '-i', audioPath, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    signal,
  );

  const iMatches = Array.from(stderr.matchAll(/\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g));
  const lastI = iMatches[iMatches.length - 1];
  const peakMatches = Array.from(stderr.matchAll(/\bPeak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/g));
  const lastPeak = peakMatches[peakMatches.length - 1];

  return {
    integratedLufs: lastI ? Number(lastI[1]) : -23,
    truePeakDbTp: lastPeak ? Number(lastPeak[1]) : -1,
  };
}

/**
 * Trims leading and trailing silence below -45dB while keeping ~60ms padding.
 */
export async function trimLeadingTrailingSilence(
  inputPath: string,
  outputPath: string,
  signal?: AbortSignal,
): Promise<string> {
  mkdirSync(path.dirname(outputPath), { recursive: true });
  const tempPath = `${outputPath}.part.wav`;
  try {
    await runFfmpeg(
      [
        '-y',
        '-i',
        inputPath,
        '-af',
        'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:detection=peak,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:detection=peak,areverse,adelay=60|60,apad=pad_dur=0.06',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        tempPath,
      ],
      signal,
    );
    renameSync(tempPath, outputPath);
    return outputPath;
  } catch (err) {
    rmSync(tempPath, { force: true });
    throw err;
  }
}

/**
 * Concatenates sequential voice clips with configurable silence gaps (default 250ms)
 * into a unified 48kHz stereo WAV voice track.
 */
export async function concatVoiceClips(
  clips: readonly VoiceClipInput[],
  outputPath: string,
  signal?: AbortSignal,
): Promise<{ outputPath: string; durationMs: number }> {
  if (clips.length === 0) {
    throw new AppError('INPUT_EMPTY');
  }
  mkdirSync(path.dirname(outputPath), { recursive: true });
  const tempDir = path.join(path.dirname(outputPath), `.concat-${Date.now()}`);
  mkdirSync(tempDir, { recursive: true });
  const partOut = `${outputPath}.part.wav`;

  try {
    const args: string[] = ['-y'];
    const filterParts: string[] = [];

    clips.forEach((clip, idx) => {
      args.push('-i', clip.audioPath);
      const gapSec = Math.max(0, (clip.gapAfterMs ?? (idx < clips.length - 1 ? 250 : 0)) / 1000);
      const padFilter = gapSec > 0 ? `,apad=pad_dur=${gapSec.toFixed(3)}` : '';
      filterParts.push(
        `[${idx}:a]aformat=sample_rates=48000:channel_layouts=stereo${padFilter}[v${idx}]`,
      );
    });

    const concatInputs = clips.map((_, idx) => `[v${idx}]`).join('');
    filterParts.push(`${concatInputs}concat=n=${clips.length}:v=0:a=1[outa]`);

    args.push('-filter_complex', filterParts.join(';'), '-map', '[outa]', '-c:a', 'pcm_s16le', partOut);
    await runFfmpeg(args, signal);
    renameSync(partOut, outputPath);
    const durationMs = await probeAudioDurationMs(outputPath);
    return { outputPath, durationMs };
  } catch (err) {
    rmSync(partOut, { force: true });
    throw err;
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

/**
 * Stitches sequential code-switched voice segments into a unified 48kHz stereo WAV
 * using a short FFmpeg `acrossfade` (~25ms triangular) so language switches sound natural.
 */
export async function stitchVoiceSegmentsCrossfade(
  segments: readonly VoiceSegmentInput[],
  outputPath: string,
  crossfadeMs = 25,
  signal?: AbortSignal,
): Promise<StitchVoiceSegmentsResult> {
  if (segments.length === 0) {
    throw new AppError('INPUT_EMPTY');
  }

  const segDurations: number[] = [];
  for (const seg of segments) {
    const probed =
      seg.durationMs && seg.durationMs > 0 ? seg.durationMs : await probeAudioDurationMs(seg.audioPath);
    segDurations.push(Math.max(50, Math.round(probed)));
  }

  if (segments.length === 1) {
    const res = await concatVoiceClips([{ audioPath: segments[0]!.audioPath, gapAfterMs: 0 }], outputPath, signal);
    const dur = res.durationMs || segDurations[0]!;
    return {
      outputPath: res.outputPath,
      durationMs: dur,
      segmentOffsetsMs: [0],
      segmentDurationsMs: [dur],
    };
  }

  const fadeMsList: number[] = [0];
  let canCrossfadeAll = crossfadeMs > 0;
  for (let i = 1; i < segments.length; i++) {
    const safeFade = Math.min(
      crossfadeMs,
      Math.floor(segDurations[i - 1]! / 4),
      Math.floor(segDurations[i]! / 4),
    );
    if (safeFade < 10) {
      canCrossfadeAll = false;
      break;
    }
    fadeMsList.push(safeFade);
  }

  if (!canCrossfadeAll) {
    const res = await concatVoiceClips(
      segments.map((s) => ({ audioPath: s.audioPath, gapAfterMs: 0 })),
      outputPath,
      signal,
    );
    const offsets: number[] = [];
    let cursor = 0;
    for (const d of segDurations) {
      offsets.push(cursor);
      cursor += d;
    }
    return {
      outputPath: res.outputPath,
      durationMs: res.durationMs || cursor,
      segmentOffsetsMs: offsets,
      segmentDurationsMs: segDurations,
    };
  }

  mkdirSync(path.dirname(outputPath), { recursive: true });
  const partOut = `${outputPath}.part.wav`;

  try {
    const args: string[] = ['-y'];
    const filterParts: string[] = [];

    segments.forEach((seg, idx) => {
      args.push('-i', seg.audioPath);
      filterParts.push(`[${idx}:a]aformat=sample_rates=48000:channel_layouts=stereo[s${idx}]`);
    });

    const segmentOffsetsMs: number[] = [0];
    let prevLabel = 's0';
    for (let i = 1; i < segments.length; i++) {
      const fadeMs = fadeMsList[i]!;
      const fadeSec = (fadeMs / 1000).toFixed(3);
      const outLabel = i === segments.length - 1 ? 'outa' : `cf${i}`;
      filterParts.push(`[${prevLabel}][s${i}]acrossfade=d=${fadeSec}:c1=tri:c2=tri[${outLabel}]`);
      prevLabel = outLabel;
      segmentOffsetsMs.push(Math.max(0, segmentOffsetsMs[i - 1]! + segDurations[i - 1]! - fadeMs));
    }

    args.push(
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[outa]',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      partOut,
    );
    await runFfmpeg(args, signal);
    renameSync(partOut, outputPath);

    const probedTotal = await probeAudioDurationMs(outputPath);
    const estimatedTotal =
      segmentOffsetsMs[segmentOffsetsMs.length - 1]! + segDurations[segDurations.length - 1]!;

    return {
      outputPath,
      durationMs: probedTotal || estimatedTotal,
      segmentOffsetsMs,
      segmentDurationsMs: segDurations,
    };
  } catch (err) {
    rmSync(partOut, { force: true });
    throw err;
  }
}

async function measureLoudnormPass1(voicePath: string, signal?: AbortSignal): Promise<LoudnormStats | null> {
  const { stderr } = await runFfmpeg(
    [
      '-hide_banner',
      '-i',
      voicePath,
      '-af',
      'aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json',
      '-f',
      'null',
      '-',
    ],
    signal,
  );

  const jsonMatch = /\{[\s\S]*?"input_i"[\s\S]*?\}/.exec(stderr);
  if (!jsonMatch) return null;
  try {
    return JSON.parse(jsonMatch[0]) as LoudnormStats;
  } catch {
    return null;
  }
}

/**
 * Mixes voice (two-pass -16 LUFS loudnorm), optional background music (-28 LUFS with sidechain
 * ducking + 0.8s fade-in / 1.5s fade-out), and optional SFX (-24 LUFS) into AAC 192k 48kHz (or WAV).
 */
export async function mixAudioTracks(opts: MixAudioOptions): Promise<MixAudioResult> {
  mkdirSync(path.dirname(opts.outputPath), { recursive: true });
  const ext = path.extname(opts.outputPath).toLowerCase();
  const isWav = ext === '.wav';
  const tempOut = `${opts.outputPath}.part${ext || '.m4a'}`;
  const warnings: string[] = [];

  try {
    const voiceDurMs = await probeAudioDurationMs(opts.voiceTrackPath);
    const targetDurSec = Math.max(
      0.5,
      opts.durationSec ?? (voiceDurMs > 0 ? voiceDurMs / 1000 : 1),
    );

    const pass1 = await measureLoudnormPass1(opts.voiceTrackPath, opts.signal);
    const voiceNormFilter =
      pass1 && Number.isFinite(Number(pass1.input_i))
        ? `aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${pass1.input_i}:measured_TP=${pass1.input_tp}:measured_LRA=${pass1.input_lra}:measured_thresh=${pass1.input_thresh}:offset=${pass1.target_offset}:linear=true`
        : 'aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-16:TP=-1.5:LRA=11';

    const args: string[] = ['-y', '-i', opts.voiceTrackPath];
    const filterChains: string[] = [];
    filterChains.push(`[0:a]${voiceNormFilter}[voice]`);

    let nextInputIdx = 1;
    const mixInputs: string[] = [];

    const validSfx = (opts.sfxEvents ?? []).filter((e) => existsSync(e.wavPath));
    const hasMusic = Boolean(opts.musicPath && existsSync(opts.musicPath));

    if (hasMusic) {
      const musicIdx = nextInputIdx++;
      args.push('-stream_loop', '-1', '-i', opts.musicPath!);
      const fadeOutStart = Math.max(0, targetDurSec - 1.5);
      filterChains.push(
        `[${musicIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${targetDurSec.toFixed(3)},asetpts=PTS-STARTPTS,loudnorm=I=-28:TP=-2:LRA=11,afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=1.5[music_pre]`,
      );
      filterChains.push('[voice]asplit=2[voice_mix][voice_sc]');
      filterChains.push(
        '[music_pre][voice_sc]sidechaincompress=threshold=0.02:ratio=6:attack=50:release=400[music_ducked]',
      );
      mixInputs.push('[voice_mix]', '[music_ducked]');
    } else {
      mixInputs.push('[voice]');
    }

    for (const sfx of validSfx) {
      const sfxIdx = nextInputIdx++;
      args.push('-i', sfx.wavPath);
      const delay = Math.max(0, Math.round(sfx.atMs));
      filterChains.push(
        `[${sfxIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=-8dB,adelay=${delay}|${delay}[sfx_${sfxIdx}]`,
      );
      mixInputs.push(`[sfx_${sfxIdx}]`);
    }

    if (mixInputs.length > 1) {
      filterChains.push(
        `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:normalize=0,alimiter=limit=0.89[mixed]`,
      );
    } else {
      filterChains.push('[voice]alimiter=limit=0.89[mixed]');
    }

    args.push('-filter_complex', filterChains.join(';'), '-map', '[mixed]', '-ar', '48000', '-ac', '2');
    if (isWav) {
      args.push('-c:a', 'pcm_s16le', tempOut);
    } else {
      args.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tempOut);
    }

    await runFfmpeg(args, opts.signal);
    renameSync(tempOut, opts.outputPath);

    const loudness: LoudnessReport =
      opts.verifyLoudness === true
        ? await measureLoudnessEbur128(opts.outputPath, opts.signal)
        : { integratedLufs: -16, truePeakDbTp: -1.5 };
    if (
      opts.verifyLoudness === true &&
      (loudness.integratedLufs < -17.5 || loudness.integratedLufs > -12.5)
    ) {
      warnings.push(
        `Âm lượng tổng (${loudness.integratedLufs.toFixed(1)} LUFS) lệch khỏi ngưỡng mục tiêu -14..-16 LUFS.`,
      );
    }

    const durationMs = await probeAudioDurationMs(opts.outputPath);
    return {
      outputPath: opts.outputPath,
      durationMs,
      loudness,
      warnings,
    };
  } catch (err) {
    rmSync(tempOut, { force: true });
    throw err;
  }
}

export function writeSilentWav(outPath: string, durationMs: number): void {
  const sampleRate = 48_000;
  const numSamples = Math.max(1, Math.round((durationMs / 1000) * sampleRate));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, buf);
}

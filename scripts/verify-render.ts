import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, openSync, readSync, closeSync } from 'node:fs';
import path from 'node:path';
import { OUTRO_TAIL_SEC } from '../src/main/render/composeHtml';
import { PlaywrightFfmpegEngine } from '../src/main/render/playwrightFfmpegEngine';
import { buildPhase0SpikeRequest } from '../src/main/render/spikeFixture';
import { getFfmpegPath, getFfprobePath } from '../src/main/util/paths';

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  r_frame_rate?: string;
  duration?: string;
}

interface ProbeFormat {
  duration?: string;
}

function checkFaststart(mp4Path: string): boolean {
  const fd = openSync(mp4Path, 'r');
  try {
    // Check top-level atoms in the first 1MB (moov before mdat indicates faststart)
    const buf = Buffer.alloc(1024 * 1024);
    const bytesRead = readSync(fd, buf, 0, buf.length, 0);
    let offset = 0;
    let moovOffset = -1;
    let mdatOffset = -1;

    while (offset + 8 <= bytesRead) {
      const size = buf.readUInt32BE(offset);
      const atom = buf.toString('ascii', offset + 4, offset + 8);
      if (atom === 'moov' && moovOffset === -1) moovOffset = offset;
      if (atom === 'mdat' && mdatOffset === -1) mdatOffset = offset;
      if (size < 8) break;
      offset += size;
    }

    return moovOffset !== -1 && (mdatOffset === -1 || moovOffset < mdatOffset);
  } finally {
    closeSync(fd);
  }
}

function runFfprobeCheck(mp4Path: string) {
  const ffprobePath = getFfprobePath();
  const out = execFileSync(
    ffprobePath,
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,duration',
      '-of',
      'json',
      mp4Path,
    ],
    { encoding: 'utf8', windowsHide: true },
  );

  const parsed = JSON.parse(out) as { streams: ProbeStream[]; format: ProbeFormat };
  const video = parsed.streams.find((s) => s.codec_type === 'video');
  const audio = parsed.streams.find((s) => s.codec_type === 'audio');
  const durationSec = Number(parsed.format.duration ?? video?.duration ?? 0);
  const faststart = checkFaststart(mp4Path);

  if (!video || !audio) {
    throw new Error(`Missing video or audio stream: video=${Boolean(video)}, audio=${Boolean(audio)}`);
  }
  if (video.width !== 1080 || video.height !== 1920) {
    throw new Error(`Unexpected dimensions: ${video.width}x${video.height}`);
  }
  if (video.r_frame_rate !== '30/1') {
    throw new Error(`Unexpected fps: ${video.r_frame_rate}`);
  }
  if (video.codec_name !== 'h264' || video.pix_fmt !== 'yuv420p') {
    throw new Error(`Unexpected video codec/pix_fmt: ${video.codec_name}/${video.pix_fmt}`);
  }
  if (audio.codec_name !== 'aac') {
    throw new Error(`Unexpected audio codec: ${audio.codec_name}`);
  }
  const expectedDurationSec = 15.0 + OUTRO_TAIL_SEC;
  if (Math.abs(durationSec - expectedDurationSec) > 0.1) {
    throw new Error(`Duration out of tolerance (${expectedDurationSec.toFixed(1)} +- 0.1s): ${durationSec}`);
  }
  if (!faststart) {
    throw new Error('MP4 does not have moov atom before mdat (faststart missing)');
  }

  return {
    width: video.width,
    height: video.height,
    r_frame_rate: video.r_frame_rate,
    videoCodec: video.codec_name,
    pix_fmt: video.pix_fmt,
    audioCodec: audio.codec_name,
    durationSec,
    faststart,
  };
}

function extractRawFrameRgb(mp4Path: string, tSec: number): Buffer {
  const ffmpegPath = getFfmpegPath();
  return execFileSync(
    ffmpegPath,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      tSec.toFixed(2),
      '-i',
      mp4Path,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ],
    { maxBuffer: 16 * 1024 * 1024, windowsHide: true },
  );
}

function computePixelDiffPercent(bufA: Buffer, bufB: Buffer): number {
  if (bufA.length !== bufB.length) return 100;
  const totalPixels = Math.floor(bufA.length / 3);
  let diffPixels = 0;
  for (let i = 0; i < totalPixels * 3; i += 3) {
    const dr = Math.abs(bufA[i]! - bufB[i]!);
    const dg = Math.abs(bufA[i + 1]! - bufB[i + 1]!);
    const db = Math.abs(bufA[i + 2]! - bufB[i + 2]!);
    if (dr > 2 || dg > 2 || db > 2) {
      diffPixels++;
    }
  }
  return (diffPixels / totalPixels) * 100;
}

function listRenderProcesses(): string[] {
  const out = execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      "Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match 'ffmpeg|chrome-headless-shell' } | Select-Object -ExpandProperty ProcessName",
    ],
    { encoding: 'utf8', windowsHide: true },
  );
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function main(): Promise<void> {
  const outRoot = path.resolve(process.cwd(), 'tmp', 'phase0-verify');
  rmSync(outRoot, { recursive: true, force: true });
  mkdirSync(outRoot, { recursive: true });

  const engine = new PlaywrightFfmpegEngine();
  const status = await engine.prepare();

  // 1 & 2. Render #1 + ffprobe + speed
  const workDir1 = path.join(outRoot, 'run1');
  const composed1 = await engine.compose(buildPhase0SpikeRequest(workDir1));
  const mp4Run1 = path.join(outRoot, 'render-1.mp4');
  const stillPath = path.join(outRoot, 'still-5s.png');

  await engine.still(composed1, { sceneId: 'scene-hook-1', tSec: 5.0, format: '9:16' }, stillPath);
  const res1 = await engine.render(
    composed1,
    { format: '9:16', fps: 30, out: mp4Run1, onProgress: () => {} },
    new AbortController().signal,
  );
  const probe1 = runFfprobeCheck(mp4Run1);
  if (res1.elapsedMs > 45_000) {
    throw new Error(`Render exceeded 3x speed budget (45s): ${res1.elapsedMs}ms`);
  }

  // 3. Determinism: Render #2 & compare mid-frame (5.0s)
  const mp4Run2 = path.join(outRoot, 'render-2.mp4');
  const res2 = await engine.render(
    composed1,
    { format: '9:16', fps: 30, out: mp4Run2, onProgress: () => {} },
    new AbortController().signal,
  );
  const frame1 = extractRawFrameRgb(mp4Run1, 5.0);
  const frame2 = extractRawFrameRgb(mp4Run2, 5.0);
  const hash1 = createHash('sha256').update(frame1).digest('hex');
  const hash2 = createHash('sha256').update(frame2).digest('hex');
  const diffPct = computePixelDiffPercent(frame1, frame2);
  if (diffPct > 1.0) {
    throw new Error(`Determinism failed: pixel diff ${diffPct.toFixed(4)}% > 1%`);
  }

  // 5. Vietnamese diacritics & spaces in Windows path
  const vnWorkDir = path.join(outRoot, 'Nguyễn Văn A', 'Dự án 1');
  const vnComposed = await engine.compose(buildPhase0SpikeRequest(vnWorkDir));
  const vnMp4 = path.join(vnWorkDir, 'Xuất video 9x16.mp4');
  await engine.render(
    vnComposed,
    { format: '9:16', fps: 30, out: vnMp4, onProgress: () => {} },
    new AbortController().signal,
  );
  const probeVn = runFfprobeCheck(vnMp4);

  // 6. AbortSignal cancel <= 3s, zero orphan processes, partial output deleted
  const cancelOut = path.join(outRoot, 'cancelled.mp4');
  const cancelCtrl = new AbortController();
  let cancelStartedAt = 0;
  let cancelDurationMs: number;
  let cancelError: string;

  setTimeout(() => {
    cancelStartedAt = Date.now();
    cancelCtrl.abort();
  }, 1500);

  try {
    await engine.render(
      composed1,
      { format: '9:16', fps: 30, out: cancelOut, onProgress: () => {} },
      cancelCtrl.signal,
    );
    throw new Error('Expected cancelled render to throw RENDER_CANCELLED');
  } catch (err) {
    cancelDurationMs = Date.now() - cancelStartedAt;
    cancelError = err instanceof Error ? err.message : String(err);
  }

  if (cancelError !== 'RENDER_CANCELLED') {
    throw new Error(`Unexpected cancel error: ${cancelError}`);
  }
  if (cancelDurationMs > 3000) {
    throw new Error(`Cancel took longer than 3000ms: ${cancelDurationMs}ms`);
  }
  if (existsSync(cancelOut) || existsSync(`${cancelOut}.part.mp4`)) {
    throw new Error('Partial output was not deleted after cancel');
  }

  // Wait 300ms then check no orphan ffmpeg/chrome-headless-shell processes
  await new Promise((r) => setTimeout(r, 300));
  const orphans = listRenderProcesses();
  if (orphans.length > 0) {
    throw new Error(`Orphan render processes found after cancel: ${orphans.join(', ')}`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        engineId: status.engineId,
        render1ElapsedMs: res1.elapsedMs,
        render2ElapsedMs: res2.elapsedMs,
        sizeBytes: res1.sizeBytes,
        ffprobe: probe1,
        determinism: { hash1, hash2, identical: hash1 === hash2, diffPct },
        stillPath,
        vietnamesePathOk: probeVn.durationSec > 14.9,
        cancel: { cancelDurationMs, error: cancelError, orphans },
      },
      null,
      2,
    ),
  );
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type CDPSession, type Page } from 'playwright-core';
import { AppError, type ErrorCode, type ErrorParams } from '../../shared/errors';
import { assertPageAssetsLoaded } from './assetVerification';
import {
  getSoftwareH264Encoder,
  selectBestH264Encoder,
  type SelectedH264Encoder,
} from './encoderProbe';
import { startComposeStaticServer, type LocalStaticServer } from './localStaticServer';
import { measureProductImagesOnPage } from './productMetrics';
import type { CapturedStillResult, ProductImageMetric, RenderStillTarget } from './RenderEngine';

export type WorkerRequest =
  | {
      type: 'render';
      indexHtmlPath: string;
      audioPath: string;
      width: number;
      height: number;
      durationSec: number;
      fps: 30 | 60;
      outPath: string;
      ffmpegPath: string;
      chromiumPath: string;
      quality?: 'draft' | 'full';
      stillTargets?: RenderStillTarget[];
    }
  | {
      type: 'still';
      indexHtmlPath: string;
      width: number;
      height: number;
      tSec: number;
      outPath: string;
      chromiumPath: string;
    }
  | {
      type: 'stills-batch';
      indexHtmlPath: string;
      width: number;
      height: number;
      targets: RenderStillTarget[];
      chromiumPath: string;
    }
  | {
      type: 'cancel';
    };

export type WorkerResponse =
  | { type: 'progress'; progress: number }
  | {
      type: 'done';
      path: string;
      durationMs: number;
      sizeBytes: number;
      blockedRequests: string[];
      capturedStills?: CapturedStillResult[];
      encoder?: string;
    }
  | {
      type: 'still-done';
      path: string;
      fontsLoaded: boolean;
      productAreaRatio: number;
      productImages: ProductImageMetric[];
    }
  | {
      type: 'stills-batch-done';
      stills: CapturedStillResult[];
    }
  | { type: 'error'; message: string; code?: ErrorCode; params?: ErrorParams; cancelled?: boolean };

let cancelled = false;
let activeBrowser: Browser | null = null;
let activeServer: LocalStaticServer | null = null;
let activeFfmpeg: ChildProcess | null = null;
let activePartPath: string | null = null;

function forceKillPidTree(pid: number | undefined): void {
  if (!pid || pid <= 0) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], {
      windowsHide: true,
      stdio: 'ignore',
    });
  } else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Ignore already exited
    }
  }
}

function removeIfExists(filePath: string | null): void {
  if (!filePath) return;
  try {
    if (existsSync(filePath)) unlinkSync(filePath);
  } catch {
    // Best-effort cleanup
  }
}

async function cleanupActive(): Promise<void> {
  forceKillPidTree(activeFfmpeg?.pid);
  activeFfmpeg = null;

  if (activeBrowser) {
    try {
      await Promise.race([
        activeBrowser.close(),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]);
    } catch {
      // Ignore close error on cancel; parent taskkill /T cleans tree if wedged
    }
    activeBrowser = null;
  }

  if (activeServer) {
    try {
      await Promise.race([
        activeServer.close(),
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    } catch {
      // Ignore server close error
    }
    activeServer = null;
  }

  removeIfExists(activePartPath);
  activePartPath = null;
}

function sendMsg(msg: WorkerResponse): Promise<void> {
  return new Promise((resolve) => {
    if (!process.send) {
      resolve();
      return;
    }
    process.send(msg, () => resolve());
  });
}

async function sendError(err: unknown, isCancelled?: boolean): Promise<void> {
  if (err instanceof AppError) {
    await sendMsg({
      type: 'error',
      message: `${err.code}${err.params ? ` ${JSON.stringify(err.params)}` : ''}`,
      code: err.code,
      params: err.params,
      ...(isCancelled !== undefined ? { cancelled: isCancelled } : {}),
    });
    return;
  }
  await sendMsg({
    type: 'error',
    message: err instanceof Error ? err.message : String(err),
    ...(isCancelled !== undefined ? { cancelled: isCancelled } : {}),
  });
}

function isAllowedUrl(rawUrl: string, allowedOrigin: string): boolean {
  return (
    rawUrl.startsWith(allowedOrigin) || rawUrl.startsWith('data:') || rawUrl === 'about:blank'
  );
}

function computePageCount(totalFrames: number): number {
  if (totalFrames < 30) return 1;
  const cpuHalf = Math.floor((os.cpus().length || 2) / 2);
  return Math.max(2, Math.min(4, cpuHalf));
}

async function waitPageReady(page: Page): Promise<{ fontsLoaded: boolean; wordCount: number }> {
  return page.evaluate(async () => {
    const w = window as unknown as {
      __waitReady?: () => Promise<{ fontsLoaded: boolean; wordCount: number }>;
    };
    if (w.__waitReady) {
      return await w.__waitReady();
    }
    await document.fonts.ready;
    return { fontsLoaded: true, wordCount: 0 };
  });
}

async function launchIsolatedPages(
  chromiumPath: string,
  indexHtmlPath: string,
  width: number,
  height: number,
  pageCount: number,
) {
  const blockedRequests: string[] = [];
  const server = await startComposeStaticServer(path.dirname(indexHtmlPath));
  activeServer = server;

  const browser = await chromium.launch({
    executablePath: chromiumPath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-gpu-sandbox',
      '--disable-dev-shm-usage',
      '--font-render-hinting=none',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  });
  activeBrowser = browser;

  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });

  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isAllowedUrl(url, server.origin)) {
      return route.continue();
    }
    blockedRequests.push(url);
    return route.abort();
  });

  const pages: Page[] = [];
  for (let i = 0; i < pageCount; i++) {
    pages.push(await context.newPage());
  }

  const readinessResults = await Promise.all(
    pages.map(async (page) => {
      await page.goto(server.baseUrl, { waitUntil: 'load' });
      return waitPageReady(page);
    }),
  );

  await assertPageAssetsLoaded(pages[0]!);

  return {
    browser,
    context,
    pages,
    readiness: readinessResults[0]!,
    blockedRequests,
  };
}

async function captureStillOnPage(
  page: Page,
  target: { tSec: number; outPath: string },
  width: number,
  height: number,
): Promise<{ productAreaRatio: number; productImages: ProductImageMetric[] }> {
  mkdirSync(path.dirname(target.outPath), { recursive: true });
  await page.evaluate((t) => {
    const w = window as unknown as { __seek?: (sec: number) => void };
    w.__seek?.(t);
  }, target.tSec);
  const productMetrics = await measureProductImagesOnPage(page, width, height);
  const partPath = `${target.outPath}.part.png`;
  activePartPath = partPath;
  await page.screenshot({ path: partPath, type: 'png', animations: 'allow' });
  renameSync(partPath, target.outPath);
  activePartPath = null;
  return productMetrics;
}

async function handleStill(req: Extract<WorkerRequest, { type: 'still' }>): Promise<void> {
  const { pages, readiness } = await launchIsolatedPages(
    req.chromiumPath,
    req.indexHtmlPath,
    req.width,
    req.height,
    1,
  );
  try {
    const productMetrics = await captureStillOnPage(
      pages[0]!,
      { tSec: req.tSec, outPath: req.outPath },
      req.width,
      req.height,
    );
    await sendMsg({
      type: 'still-done',
      path: req.outPath,
      fontsLoaded: readiness.fontsLoaded,
      productAreaRatio: productMetrics.productAreaRatio,
      productImages: productMetrics.productImages,
    });
  } finally {
    await cleanupActive();
  }
}

async function handleStillsBatch(
  req: Extract<WorkerRequest, { type: 'stills-batch' }>,
): Promise<void> {
  if (req.targets.length === 0) {
    await sendMsg({ type: 'stills-batch-done', stills: [] });
    return;
  }

  const { pages } = await launchIsolatedPages(
    req.chromiumPath,
    req.indexHtmlPath,
    req.width,
    req.height,
    1,
  );
  try {
    const page = pages[0]!;
    const stills: CapturedStillResult[] = [];
    for (const target of req.targets) {
      if (cancelled) {
        throw new Error('RENDER_CANCELLED');
      }
      const metrics = await captureStillOnPage(page, target, req.width, req.height);
      stills.push({
        sceneId: target.sceneId,
        path: target.outPath,
        productAreaRatio: metrics.productAreaRatio,
        productImages: metrics.productImages,
      });
    }
    await sendMsg({
      type: 'stills-batch-done',
      stills,
    });
  } finally {
    await cleanupActive();
  }
}

async function encodeFramesWithEncoder(
  req: Extract<WorkerRequest, { type: 'render' }>,
  cdpSessions: CDPSession[],
  totalFrames: number,
  partPath: string,
  encoder: SelectedH264Encoder,
): Promise<void> {
  activePartPath = partPath;
  removeIfExists(partPath);

  const ffmpegArgs = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'image2pipe',
    '-vcodec',
    'mjpeg',
    '-framerate',
    String(req.fps),
    '-i',
    '-',
    '-i',
    req.audioPath,
    ...encoder.args,
    '-vf',
    'scale=in_range=pc:out_range=tv:flags=bicubic,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(req.fps),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-t',
    req.durationSec.toFixed(3),
    '-movflags',
    '+faststart',
    partPath,
  ];

  const ffmpeg = spawn(req.ffmpegPath, ffmpegArgs, {
    cwd: path.dirname(req.ffmpegPath),
    stdio: ['pipe', 'ignore', 'pipe'],
    windowsHide: true,
  });
  activeFfmpeg = ffmpeg;

  let ffmpegStderr = '';
  ffmpeg.stderr?.on('data', (chunk: Buffer) => {
    ffmpegStderr += chunk.toString('utf8');
  });

  const ffmpegExitPromise = new Promise<number>((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) => resolve(code ?? 1));
  });

  const pageCount = cdpSessions.length;
  const maxInFlight = pageCount * 2;
  const jpegQuality = req.quality === 'draft' ? 82 : 90;

  let nextFrameToCapture = 0;
  let nextFrameToWrite = 0;
  const readyFrames = new Map<number, Buffer>();
  let workerError: unknown = null;
  let flushing = false;
  let captureWaiters: Array<() => void> = [];
  let flushDoneWaiters: Array<() => void> = [];

  const wakeCaptureWaiters = () => {
    const waiters = captureWaiters;
    captureWaiters = [];
    for (const wake of waiters) wake();
  };

  const wakeFlushDoneWaiters = () => {
    const waiters = flushDoneWaiters;
    flushDoneWaiters = [];
    for (const wake of waiters) wake();
  };

  const failAll = (err: unknown) => {
    if (!workerError) {
      workerError = err;
    }
    wakeCaptureWaiters();
    wakeFlushDoneWaiters();
  };

  ffmpeg.stdin.on('error', (err) => {
    if (!cancelled) {
      failAll(err);
    }
  });

  ffmpeg.on('close', (code) => {
    if (!cancelled && nextFrameToWrite < totalFrames && code !== 0) {
      failAll(new Error(`FFmpeg exited early with code ${code}: ${ffmpegStderr}`));
    }
  });

  const writeBufferToFfmpeg = async (jpgBuf: Buffer): Promise<void> => {
    if (cancelled) throw new Error('RENDER_CANCELLED');
    if (workerError) throw workerError;
    if (!ffmpeg.stdin.write(jpgBuf)) {
      await new Promise<void>((resolve, reject) => {
        const onDrain = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          if (cancelled) {
            reject(new Error('RENDER_CANCELLED'));
          } else {
            reject(workerError ?? new Error(`FFmpeg stdin closed early: ${ffmpegStderr}`));
          }
        };
        const onErr = (err: Error) => {
          cleanup();
          reject(err);
        };
        const cleanup = () => {
          ffmpeg.stdin.off('drain', onDrain);
          ffmpeg.stdin.off('close', onClose);
          ffmpeg.stdin.off('error', onErr);
        };
        ffmpeg.stdin.once('drain', onDrain);
        ffmpeg.stdin.once('close', onClose);
        ffmpeg.stdin.once('error', onErr);
      });
    }
  };

  const flushReadyFrames = async (): Promise<void> => {
    if (flushing) return;
    flushing = true;
    try {
      while (!cancelled && !workerError && readyFrames.has(nextFrameToWrite)) {
        const frameIdx = nextFrameToWrite;
        const jpgBuf = readyFrames.get(frameIdx)!;
        readyFrames.delete(frameIdx);
        nextFrameToWrite++;
        wakeCaptureWaiters();

        await writeBufferToFfmpeg(jpgBuf);

        if (frameIdx % 15 === 0 || frameIdx === totalFrames - 1) {
          sendMsg({ type: 'progress', progress: (frameIdx + 1) / totalFrames });
        }
      }
    } catch (err) {
      failAll(err);
    } finally {
      flushing = false;
      if (!cancelled && !workerError && readyFrames.has(nextFrameToWrite)) {
        void flushReadyFrames();
      } else {
        wakeFlushDoneWaiters();
      }
    }
  };

  const runPageWorker = async (cdp: CDPSession): Promise<void> => {
    while (!cancelled && !workerError) {
      while (!cancelled && !workerError && nextFrameToCapture - nextFrameToWrite >= maxInFlight) {
        await new Promise<void>((resolve) => {
          captureWaiters.push(resolve);
        });
      }
      if (cancelled || workerError || nextFrameToCapture >= totalFrames) {
        break;
      }

      const frame = nextFrameToCapture++;
      const tSec = frame / req.fps;

      try {
        await cdp.send('Runtime.evaluate', {
          expression: `window.__seek && window.__seek(${tSec})`,
          awaitPromise: false,
        });

        const { data } = await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: jpegQuality,
          optimizeForSpeed: true,
        });

        if (cancelled || workerError) break;

        readyFrames.set(frame, Buffer.from(data, 'base64'));
        void flushReadyFrames();
      } catch (err) {
        failAll(err);
        break;
      }
    }
  };

  try {
    await Promise.all(cdpSessions.map((cdp) => runPageWorker(cdp)));

    // Drain any remaining ready frames
    while (flushing || (!cancelled && !workerError && readyFrames.has(nextFrameToWrite))) {
      if (!flushing) {
        void flushReadyFrames();
      }
      await new Promise<void>((resolve) => {
        flushDoneWaiters.push(resolve);
      });
    }

    if (cancelled) {
      throw new Error('RENDER_CANCELLED');
    }
    if (workerError) {
      throw workerError;
    }

    ffmpeg.stdin.end();
    const exitCode = await ffmpegExitPromise;
    activeFfmpeg = null;

    if (cancelled) {
      throw new Error('RENDER_CANCELLED');
    }
    if (exitCode !== 0) {
      throw new Error(`FFmpeg (${encoder.encoder}) exited with code ${exitCode}: ${ffmpegStderr}`);
    }
  } catch (err) {
    forceKillPidTree(activeFfmpeg?.pid);
    activeFfmpeg = null;
    removeIfExists(partPath);
    throw err;
  }
}

async function handleRender(req: Extract<WorkerRequest, { type: 'render' }>): Promise<void> {
  mkdirSync(path.dirname(req.outPath), { recursive: true });
  const partPath = `${req.outPath}.part.mp4`;
  activePartPath = partPath;
  removeIfExists(partPath);

  const totalFrames = Math.ceil(req.durationSec * req.fps);
  const pageCount = computePageCount(totalFrames);

  const { context, pages, blockedRequests } = await launchIsolatedPages(
    req.chromiumPath,
    req.indexHtmlPath,
    req.width,
    req.height,
    pageCount,
  );

  try {
    let capturedStills: CapturedStillResult[] | undefined;
    if (req.stillTargets && req.stillTargets.length > 0) {
      capturedStills = [];
      for (const target of req.stillTargets) {
        if (cancelled) {
          throw new Error('RENDER_CANCELLED');
        }
        const metrics = await captureStillOnPage(pages[0]!, target, req.width, req.height);
        capturedStills.push({
          sceneId: target.sceneId,
          path: target.outPath,
          productAreaRatio: metrics.productAreaRatio,
          productImages: metrics.productImages,
        });
      }
    }

    const cdpSessions = await Promise.all(pages.map((page) => context.newCDPSession(page)));

    let selectedEncoder = selectBestH264Encoder(req.ffmpegPath);
    try {
      await encodeFramesWithEncoder(req, cdpSessions, totalFrames, partPath, selectedEncoder);
    } catch (err) {
      if (!cancelled && selectedEncoder.encoder !== 'libopenh264') {
        selectedEncoder = getSoftwareH264Encoder();
        await encodeFramesWithEncoder(req, cdpSessions, totalFrames, partPath, selectedEncoder);
      } else {
        throw err;
      }
    }

    renameSync(partPath, req.outPath);
    activePartPath = null;
    const stats = statSync(req.outPath);

    await sendMsg({
      type: 'done',
      path: req.outPath,
      durationMs: Math.round(req.durationSec * 1000),
      sizeBytes: stats.size,
      blockedRequests,
      encoder: selectedEncoder.encoder,
      ...(capturedStills ? { capturedStills } : {}),
    });
  } catch (err) {
    await cleanupActive();
    await sendError(err, cancelled);
  } finally {
    await cleanupActive();
  }
}

process.on('message', (msg: WorkerRequest) => {
  if (msg.type === 'cancel') {
    cancelled = true;
    void cleanupActive()
      .then(() => sendMsg({ type: 'error', message: 'RENDER_CANCELLED', cancelled: true }))
      .finally(() => {
        process.exit(0);
      });
    return;
  }

  if (msg.type === 'still') {
    void handleStill(msg)
      .then(() => process.exit(0))
      .catch(async (err) => {
        await sendError(err);
        process.exit(1);
      });
    return;
  }

  if (msg.type === 'stills-batch') {
    void handleStillsBatch(msg)
      .then(() => process.exit(0))
      .catch(async (err) => {
        await sendError(err, cancelled);
        process.exit(1);
      });
    return;
  }

  if (msg.type === 'render') {
    void handleRender(msg)
      .then(() => process.exit(0))
      .catch(async (err) => {
        await sendError(err, cancelled);
        process.exit(1);
      });
  }
});

process.on('SIGTERM', () => {
  cancelled = true;
  void cleanupActive().finally(() => process.exit(0));
});

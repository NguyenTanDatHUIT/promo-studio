import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { AppError, type ErrorCode, type ErrorParams } from '../../shared/errors';
import { assertPageAssetsLoaded } from './assetVerification';
import { startComposeStaticServer, type LocalStaticServer } from './localStaticServer';
import { measureProductImagesOnPage } from './productMetrics';
import type { ProductImageMetric } from './RenderEngine';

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
    }
  | {
      type: 'still-done';
      path: string;
      fontsLoaded: boolean;
      productAreaRatio: number;
      productImages: ProductImageMetric[];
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

function sendMsg(msg: WorkerResponse): void {
  if (process.send) {
    process.send(msg);
  }
}

function sendError(err: unknown, isCancelled?: boolean): void {
  if (err instanceof AppError) {
    sendMsg({
      type: 'error',
      message: `${err.code}${err.params ? ` ${JSON.stringify(err.params)}` : ''}`,
      code: err.code,
      params: err.params,
      ...(isCancelled !== undefined ? { cancelled: isCancelled } : {}),
    });
    return;
  }
  sendMsg({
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

async function launchIsolatedPage(
  chromiumPath: string,
  indexHtmlPath: string,
  width: number,
  height: number,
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
  const page = await context.newPage();

  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (isAllowedUrl(url, server.origin)) {
      return route.continue();
    }
    blockedRequests.push(url);
    return route.abort();
  });

  await page.goto(server.baseUrl, { waitUntil: 'load' });
  const readiness = await page.evaluate(async () => {
    const w = window as unknown as {
      __waitReady?: () => Promise<{ fontsLoaded: boolean; wordCount: number }>;
    };
    if (w.__waitReady) {
      return await w.__waitReady();
    }
    await document.fonts.ready;
    return { fontsLoaded: true, wordCount: 0 };
  });

  await assertPageAssetsLoaded(page);

  return { browser, page, readiness, blockedRequests };
}

async function handleStill(req: Extract<WorkerRequest, { type: 'still' }>): Promise<void> {
  mkdirSync(path.dirname(req.outPath), { recursive: true });
  const { page, readiness } = await launchIsolatedPage(
    req.chromiumPath,
    req.indexHtmlPath,
    req.width,
    req.height,
  );
  try {
    await page.evaluate((t) => {
      const w = window as unknown as { __seek?: (sec: number) => void };
      w.__seek?.(t);
    }, req.tSec);
    const productMetrics = await measureProductImagesOnPage(page, req.width, req.height);
    const partPath = `${req.outPath}.part.png`;
    activePartPath = partPath;
    await page.screenshot({ path: partPath, type: 'png', animations: 'allow' });
    renameSync(partPath, req.outPath);
    activePartPath = null;
    sendMsg({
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

async function handleRender(req: Extract<WorkerRequest, { type: 'render' }>): Promise<void> {
  mkdirSync(path.dirname(req.outPath), { recursive: true });
  const partPath = `${req.outPath}.part.mp4`;
  activePartPath = partPath;
  removeIfExists(partPath);

  const totalFrames = Math.ceil(req.durationSec * req.fps);
  const { page, blockedRequests } = await launchIsolatedPage(
    req.chromiumPath,
    req.indexHtmlPath,
    req.width,
    req.height,
  );

  const cdp = await page.context().newCDPSession(page);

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
    '-c:v',
    'libopenh264',
    '-b:v',
    '8M',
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

  try {
    for (let frame = 0; frame < totalFrames; frame++) {
      if (cancelled) {
        throw new Error('RENDER_CANCELLED');
      }
      const tSec = frame / req.fps;
      await page.evaluate((t) => {
        const w = window as unknown as { __seek?: (sec: number) => void };
        w.__seek?.(t);
      }, tSec);

      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 92,
        optimizeForSpeed: true,
      });

      if (cancelled) {
        throw new Error('RENDER_CANCELLED');
      }

      const jpgBuf = Buffer.from(data, 'base64');
      if (!ffmpeg.stdin.write(jpgBuf)) {
        await new Promise<void>((resolve) => {
          ffmpeg.stdin.once('drain', resolve);
        });
      }

      if (frame % 15 === 0 || frame === totalFrames - 1) {
        sendMsg({ type: 'progress', progress: (frame + 1) / totalFrames });
      }
    }

    ffmpeg.stdin.end();
    const exitCode = await ffmpegExitPromise;
    if (cancelled) {
      throw new Error('RENDER_CANCELLED');
    }
    if (exitCode !== 0) {
      throw new Error(`FFmpeg exited with code ${exitCode}: ${ffmpegStderr}`);
    }

    renameSync(partPath, req.outPath);
    activePartPath = null;
    const stats = statSync(req.outPath);

    sendMsg({
      type: 'done',
      path: req.outPath,
      durationMs: Math.round(req.durationSec * 1000),
      sizeBytes: stats.size,
      blockedRequests,
    });
  } catch (err) {
    await cleanupActive();
    sendError(err, cancelled);
  } finally {
    await cleanupActive();
  }
}

process.on('message', (msg: WorkerRequest) => {
  if (msg.type === 'cancel') {
    cancelled = true;
    void cleanupActive().finally(() => {
      sendMsg({ type: 'error', message: 'RENDER_CANCELLED', cancelled: true });
      process.exit(0);
    });
    return;
  }

  if (msg.type === 'still') {
    void handleStill(msg)
      .then(() => process.exit(0))
      .catch((err) => {
        sendError(err);
        process.exit(1);
      });
    return;
  }

  if (msg.type === 'render') {
    void handleRender(msg)
      .then(() => process.exit(0))
      .catch((err) => {
        sendError(err, cancelled);
        process.exit(1);
      });
  }
});

process.on('SIGTERM', () => {
  cancelled = true;
  void cleanupActive().finally(() => process.exit(0));
});

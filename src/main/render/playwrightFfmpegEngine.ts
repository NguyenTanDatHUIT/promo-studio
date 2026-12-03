import { fork, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import type { AspectRatio } from '@shared/schemas';
import { AppError } from '../../shared/errors';
import {
  getChromiumHeadlessPath,
  getFfmpegPath,
  getFfprobePath,
  getFontsDir,
  getRenderWorkerPath,
} from '../util/paths';
import { composeProjectHtml } from './composeHtml';
import type {
  CapturedStillResult,
  ComposeRequest,
  ComposedProject,
  EngineStatus,
  RenderEngine,
  RenderResult,
  RenderStillTarget,
  StillCaptureMetadata,
} from './RenderEngine';
import type { WorkerRequest, WorkerResponse } from './renderWorker';

function killWorkerTree(child: ChildProcess | null): void {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], {
      windowsHide: true,
      stdio: 'ignore',
    });
  } else {
    try {
      child.kill('SIGKILL');
    } catch {
      // Ignore already exited
    }
  }
}

export class PlaywrightFfmpegEngine implements RenderEngine {
  readonly id = 'playwright-ffmpeg' as const;

  async prepare(): Promise<EngineStatus> {
    const ffmpegPath = getFfmpegPath();
    const ffprobePath = getFfprobePath();
    const chromiumPath = getChromiumHeadlessPath();
    const fontsReady = existsSync(path.join(getFontsDir(), 'be-vietnam-pro', 'BeVietnamPro-Bold.ttf'));

    const ready =
      existsSync(ffmpegPath) &&
      existsSync(ffprobePath) &&
      existsSync(chromiumPath) &&
      fontsReady;

    if (!ready) {
      throw new Error(
        `Render engine binaries incomplete: ffmpeg=${existsSync(ffmpegPath)}, ffprobe=${existsSync(ffprobePath)}, chromium=${existsSync(chromiumPath)}, fonts=${fontsReady}`,
      );
    }

    return {
      ready,
      engineId: this.id,
      ffmpegPath,
      ffprobePath,
      chromiumPath,
      fontsReady,
    };
  }

  async compose(req: ComposeRequest): Promise<ComposedProject> {
    return composeProjectHtml(req);
  }

  async still(
    c: ComposedProject,
    at: { sceneId: string; tSec: number; format: AspectRatio },
    out: string,
  ): Promise<StillCaptureMetadata> {
    const status = await this.prepare();
    const req: WorkerRequest = {
      type: 'still',
      indexHtmlPath: c.indexHtmlPath,
      width: c.width,
      height: c.height,
      tSec: at.tSec,
      outPath: out,
      chromiumPath: status.chromiumPath,
    };
    const res = await this.runWorker(req);
    if (res.type === 'still-done') {
      return {
        productAreaRatio: res.productAreaRatio,
        productImages: res.productImages,
      };
    }
    return { productAreaRatio: 0, productImages: [] };
  }

  async stillsBatch(
    c: ComposedProject,
    targets: RenderStillTarget[],
    _format: AspectRatio,
  ): Promise<CapturedStillResult[]> {
    if (targets.length === 0) {
      return [];
    }
    const status = await this.prepare();
    const req: WorkerRequest = {
      type: 'stills-batch',
      indexHtmlPath: c.indexHtmlPath,
      width: c.width,
      height: c.height,
      targets,
      chromiumPath: status.chromiumPath,
    };
    const res = await this.runWorker(req);
    if (res.type === 'stills-batch-done') {
      return res.stills;
    }
    return [];
  }

  async render(
    c: ComposedProject,
    opts: {
      format: AspectRatio;
      fps: 30 | 60;
      out: string;
      onProgress(p: number): void;
      quality?: 'draft' | 'full';
      stillTargets?: RenderStillTarget[];
    },
    signal: AbortSignal,
  ): Promise<RenderResult> {
    if (signal.aborted) {
      throw new Error('RENDER_CANCELLED');
    }

    const status = await this.prepare();
    const startedAt = Date.now();
    const effectiveQuality = opts.quality ?? c.quality;
    const req: WorkerRequest = {
      type: 'render',
      indexHtmlPath: c.indexHtmlPath,
      audioPath: c.audioPath,
      width: c.width,
      height: c.height,
      durationSec: c.durationSec,
      fps: opts.fps,
      outPath: opts.out,
      ffmpegPath: status.ffmpegPath,
      chromiumPath: status.chromiumPath,
      ...(effectiveQuality ? { quality: effectiveQuality } : {}),
      ...(opts.stillTargets?.length ? { stillTargets: opts.stillTargets } : {}),
    };

    const res = await this.runWorker(req, opts.onProgress, signal);
    if (res.type !== 'done') {
      throw new Error('Unexpected worker response for render');
    }

    return {
      path: res.path,
      durationMs: res.durationMs,
      sizeBytes: res.sizeBytes,
      elapsedMs: Date.now() - startedAt,
      ...(res.capturedStills ? { capturedStills: res.capturedStills } : {}),
    };
  }

  private runWorker(
    request: WorkerRequest,
    onProgress?: (p: number) => void,
    signal?: AbortSignal,
  ): Promise<WorkerResponse> {
    return new Promise((resolve, reject) => {
      const workerPath = getRenderWorkerPath(__dirname);
      const isTsWorker = workerPath.endsWith('.ts');

      const child = fork(workerPath, [], {
        execArgv: isTsWorker ? ['--import', 'tsx'] : [],
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        env: {
          ...process.env,
          ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        },
        windowsHide: true,
      });

      let settled = false;
      let stderr = '';
      let killTimer: NodeJS.Timeout | null = null;

      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      const cleanupCancel = () => {
        if (killTimer) clearTimeout(killTimer);
        signal?.removeEventListener('abort', onAbort);
      };

      const removePartials = () => {
        if (request.type === 'render') {
          const partPath = `${request.outPath}.part.mp4`;
          if (existsSync(partPath)) {
            try {
              unlinkSync(partPath);
            } catch {
              // ignore
            }
          }
        }
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        try {
          child.send({ type: 'cancel' });
        } catch {
          // ignore
        }
        killTimer = setTimeout(() => {
          killWorkerTree(child);
          removePartials();
          cleanupCancel();
          reject(new Error('RENDER_CANCELLED'));
        }, 1200);
        // If worker exits gracefully within 1.2s, clear timer and reject
        child.once('exit', () => {
          if (killTimer) clearTimeout(killTimer);
          removePartials();
          cleanupCancel();
          reject(new Error('RENDER_CANCELLED'));
        });
      };

      if (signal) {
        if (signal.aborted) {
          killWorkerTree(child);
          removePartials();
          reject(new Error('RENDER_CANCELLED'));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      child.on('message', (msg: WorkerResponse) => {
        if (msg.type === 'progress') {
          onProgress?.(msg.progress);
          return;
        }
        if (settled) return;
        settled = true;
        cleanupCancel();
        if (msg.type === 'error') {
          if (msg.code) {
            reject(new AppError(msg.code, msg.params));
            return;
          }
          reject(new Error(msg.message));
          return;
        }
        resolve(msg);
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        cleanupCancel();
        removePartials();
        reject(new Error(`Render worker exited unexpectedly (code=${code}): ${stderr}`));
      });

      child.send(request);
    });
  }
}

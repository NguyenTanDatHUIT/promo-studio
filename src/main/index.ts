import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import { z } from 'zod';
import { PlaywrightFfmpegEngine } from './render/playwrightFfmpegEngine';
import { buildPhase0SpikeRequest } from './render/spikeFixture';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

const RenderRequestSchema = z.object({
  outPath: z.string().min(1).optional(),
});

const engine = new PlaywrightFfmpegEngine();
let activeController: AbortController | null = null;
let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  if (typeof MAIN_WINDOW_VITE_DEV_SERVER_URL !== 'undefined' && MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }
}

function registerIpc(): void {
  ipcMain.handle('phase0:render', async (_event, rawOpts: unknown) => {
    const parsed = RenderRequestSchema.safeParse(rawOpts ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'INVALID_PARAMS' };
    }

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    try {
      const workDir = path.join(app.getPath('userData'), 'phase0-spike');
      mkdirSync(workDir, { recursive: true });
      const outPath = parsed.data.outPath ?? path.join(workDir, 'hook-title-9x16.mp4');

      await engine.prepare();
      const composed = await engine.compose(buildPhase0SpikeRequest(workDir));
      const result = await engine.render(
        composed,
        {
          format: '9:16',
          fps: 30,
          out: outPath,
          onProgress: (p) => {
            mainWindow?.webContents.send('phase0:progress', p);
          },
        },
        controller.signal,
      );
      return { ok: true, ...result };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
    }
  });

  ipcMain.handle('phase0:cancel', async () => {
    if (!activeController) return false;
    activeController.abort();
    activeController = null;
    return true;
  });
}

async function runHeadlessSelfTest(outDir: string): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  const status = await engine.prepare();
  const composed = await engine.compose(buildPhase0SpikeRequest(outDir));
  const stillPath = path.join(outDir, 'still-5s.png');
  const videoPath = path.join(outDir, 'hook-title-9x16.mp4');

  await engine.still(composed, { sceneId: 'scene-hook-1', tSec: 5.0, format: '9:16' }, stillPath);

  const controller = new AbortController();
  const result = await engine.render(
    composed,
    {
      format: '9:16',
      fps: 30,
      out: videoPath,
      onProgress: () => {},
    },
    controller.signal,
  );

  const report = {
    ok: true,
    engineId: engine.id,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    status,
    stillPath,
    result,
  };
  writeFileSync(path.join(outDir, 'packaged-render-report.json'), JSON.stringify(report, null, 2));
}

function getFlagValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

void app.whenReady().then(async () => {
  const testOutDir = getFlagValue('--phase0-render-test');
  if (testOutDir) {
    try {
      await runHeadlessSelfTest(testOutDir);
      app.exit(0);
    } catch (err) {
      const message = err instanceof Error ? err.stack ?? err.message : String(err);
      mkdirSync(testOutDir, { recursive: true });
      writeFileSync(
        path.join(testOutDir, 'packaged-render-report.json'),
        JSON.stringify({ ok: false, error: message }, null, 2),
      );
      app.exit(1);
    }
    return;
  }

  registerIpc();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

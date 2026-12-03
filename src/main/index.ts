import { IPC_CHANNELS } from '../shared/ipc-channels';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow } from 'electron';
import { openAppDatabase, recoverInterruptedRuns } from './db/client';
import { IngestRepo } from './db/repos/ingestRepo';
import { ProjectsRepo } from './db/repos/projectsRepo';
import { SettingsRepo } from './db/repos/settingsRepo';
import { registerPhase1Ipc } from './ipc/phase1Handlers';
import { registerPhase2Ipc } from './ipc/phase2Handlers';
import { registerPhase4Ipc } from './ipc/phase4Handlers';
import { registerPhase5Ipc } from './ipc/phase5Handlers';
import { registerPhase6Ipc } from './ipc/phase6Handlers';
import { PipelineOrchestrator } from './pipeline/orchestrator';
import { PlaywrightFfmpegEngine } from './render/playwrightFfmpegEngine';
import { buildPhase0SpikeRequest } from './render/spikeFixture';
import { createAppLogger } from './util/log';
import { SecretStore } from './util/safeStorage';
import { createMainWindow } from './window';

function getFlagValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function runPhase0HeadlessSelfTest(outDir: string): Promise<void> {
  const engine = new PlaywrightFfmpegEngine();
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

  writeFileSync(
    path.join(outDir, 'packaged-render-report.json'),
    JSON.stringify(
      {
        ok: true,
        engineId: engine.id,
        electronVersion: process.versions.electron,
        nodeVersion: process.versions.node,
        status,
        stillPath,
        result,
      },
      null,
      2,
    ),
  );
}

async function runPhase1SmokeTest(outDir: string): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  const { logger } = createAppLogger(path.join(outDir, 'logs'), 'info');
  const db = openAppDatabase(path.join(outDir, 'app.db'));
  try {
    const recovered = recoverInterruptedRuns(db);
    const settingsRepo = new SettingsRepo(db, app.getLocale());
    const settings = settingsRepo.set({ projectsDir: path.join(outDir, 'Projects') });
    const projectsRepo = new ProjectsRepo(db);
    const proj = projectsRepo.create(
      {
        name: 'Kiểm thử đóng gói Phase 1',
        language: 'vi',
        formats: ['9:16'],
        durationSec: 15,
        tone: 'friendly',
        themeId: 'clean-blue',
      },
      settings.projectsDir,
    );
    logger.info({ scope: 'main', projectId: proj.id, msg: 'Phase 1 packaged smoke test OK' });
    writeFileSync(
      path.join(outDir, 'phase1-smoke-report.json'),
      JSON.stringify(
        {
          ok: true,
          electronVersion: process.versions.electron,
          nodeVersion: process.versions.node,
          recovered,
          projectId: proj.id,
          projectSlug: proj.slug,
        },
        null,
        2,
      ),
    );
  } finally {
    db.close();
  }
}

let mainWindow: BrowserWindow | null = null;
let activeOrchestrator: PipelineOrchestrator | null = null;

void app.whenReady().then(async () => {
  const phase1OutDir = getFlagValue('--phase1-smoke-test');
  if (phase1OutDir) {
    try {
      await runPhase1SmokeTest(phase1OutDir);
      app.exit(0);
    } catch (err) {
      const message = err instanceof Error ? err.stack ?? err.message : String(err);
      mkdirSync(phase1OutDir, { recursive: true });
      writeFileSync(
        path.join(phase1OutDir, 'phase1-smoke-report.json'),
        JSON.stringify({ ok: false, error: message }, null, 2),
      );
      app.exit(1);
    }
    return;
  }

  const testOutDir = getFlagValue('--phase0-render-test');
  if (testOutDir) {
    try {
      await runPhase0HeadlessSelfTest(testOutDir);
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

  const appDataRoot =
    process.env.PROMO_STUDIO_DATA_DIR?.trim() || path.join(app.getPath('appData'), 'PromoStudio');
  mkdirSync(appDataRoot, { recursive: true });

  const { logger, setLevel } = createAppLogger(path.join(appDataRoot, 'logs'), 'info');
  const db = openAppDatabase(path.join(appDataRoot, 'app.db'));
  const recovered = recoverInterruptedRuns(db);
  if (recovered.interruptedRuns > 0 || recovered.interruptedProjects > 0) {
    logger.warn({
      scope: 'main',
      ...recovered,
      msg: 'Recovered interrupted runs from previous session',
    });
  }

  const settingsRepo = new SettingsRepo(db, app.getLocale());
  const currentSettings = settingsRepo.get();
  setLevel(currentSettings.logLevel);
  const projectsRepo = new ProjectsRepo(db);
  const ingestRepo = new IngestRepo(db);
  const secretStore = new SecretStore(appDataRoot);

  registerPhase1Ipc({
    db,
    settingsRepo,
    projectsRepo,
    secretStore,
    logger,
    setLogLevel: setLevel,
    getWindow: () => mainWindow,
  });

  registerPhase2Ipc({
    projectsRepo,
    ingestRepo,
    modelsDir: path.join(appDataRoot, 'models'),
    logger,
    getWindow: () => mainWindow,
  });

  const orchestrator = new PipelineOrchestrator({
    db,
    getElevenLabsKey: () => secretStore.getSecret('elevenlabs'),
    emitEvent: (event) => {
      mainWindow?.webContents.send(IPC_CHANNELS.WORKFLOW_EVENT, event);
    },
  });
  activeOrchestrator = orchestrator;

  registerPhase4Ipc({
    db,
    orchestrator,
    secretStore,
    logger,
    getWindow: () => mainWindow,
  });

  registerPhase5Ipc({
    db,
    logger,
    getWindow: () => mainWindow,
  });

  registerPhase6Ipc({
    db,
    logsDir: path.join(appDataRoot, 'logs'),
    diagnosticsOutDir: path.join(appDataRoot, 'diagnostics'),
    appVersion: app.getVersion(),
    logger,
    getWindow: () => mainWindow,
  });

  mainWindow = createMainWindow();
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  logger.info({ scope: 'main', msg: 'Promo Studio started' });
});

app.on('before-quit', () => {
  activeOrchestrator?.cancelAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

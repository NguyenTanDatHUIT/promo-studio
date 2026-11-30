import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '@shared/schemas';
import { openAppDatabase } from '../../../src/main/db/client';
import { ApprovalsRepo } from '../../../src/main/db/repos/approvalsRepo';
import { ArtifactsRepo } from '../../../src/main/db/repos/artifactsRepo';
import { EventsRepo } from '../../../src/main/db/repos/eventsRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { PronunciationRepo } from '../../../src/main/db/repos/pronunciationRepo';
import { RendersRepo } from '../../../src/main/db/repos/rendersRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { createPhase1Handlers } from '../../../src/main/ipc/phase1Handlers';
import { createPhase5Handlers } from '../../../src/main/ipc/phase5Handlers';
import { IPC_CHANNELS } from '../../../src/shared/ipc-contract';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-phase5-ipc');

describe('Phase 5 IPC Handlers (hydration, duplicate, export, render & E2E gate)', () => {
  afterEach(() => {
    delete process.env.PROMO_STUDIO_E2E;
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('hydrates full workflow state on project:open, duplicates/exports projects, and guards e2eSimulateWorkflow', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(path.join(TMP_ROOT, 'app.db'));
    const settingsRepo = new SettingsRepo(db, 'vi');
    settingsRepo.set({ projectsDir: path.join(TMP_ROOT, 'Projects') });
    const projectsRepo = new ProjectsRepo(db);
    const project = projectsRepo.create(
      {
        name: 'Phase 5 Hydration Test',
        language: 'vi',
        formats: ['9:16'],
        durationSec: 15,
        tone: 'friendly',
        themeId: 'clean-blue',
      },
      settingsRepo.get().projectsDir,
    );

    new PronunciationRepo(db).upsert({
      scope: 'project',
      projectId: project.id,
      term: 'Aqua',
      spoken: 'a-qua',
    });
    new ArtifactsRepo(db).saveNext({
      projectId: project.id,
      kind: 'brief',
      data: { schemaVersion: SCHEMA_VERSION, mainMessage: 'Nước sạch tại vòi' },
      inputHash: 'b-h',
    });
    new ApprovalsRepo(db).record({
      projectId: project.id,
      gate: 'script_approval',
      version: 1,
      decision: 'approved',
    });
    const runId = new EventsRepo(db).startNodeRun({ projectId: project.id, node: 'ingest', attempt: 1 });
    new EventsRepo(db).finishNodeRun({ id: runId, state: 'done' });
    new EventsRepo(db).appendEvent(project.id, {
      type: 'node',
      projectId: project.id,
      node: 'ingest',
      state: 'done',
      at: Date.now(),
    });
    const mp4Path = path.join(project.folder, 'renders', 'test-9x16-v1.mp4');
    writeFileSync(mp4Path, Buffer.from('mp4-stub'));
    new RendersRepo(db).save({
      projectId: project.id,
      format: '9:16',
      scriptVersion: 1,
      storyboardVersion: 1,
      relPath: 'renders/test-9x16-v1.mp4',
      durationMs: 15000,
      sizeBytes: 8,
      engine: 'playwright-ffmpeg',
    });

    const logger = pino({ enabled: false });
    const p1 = createPhase1Handlers({
      db,
      settingsRepo,
      projectsRepo,
      logger,
      setLogLevel: () => {},
      getWindow: () => null,
    });
    let openedFolder = '';
    const p5 = createPhase5Handlers({
      db,
      logger,
      getWindow: () => null,
      openPathFn: async (target) => {
        openedFolder = target;
        return true;
      },
    });

    try {
      // 1. project:open hydrates DB state
      const openRes = (await p1[IPC_CHANNELS.PROJECT_OPEN]!({ projectId: project.id })) as {
        ok: boolean;
        data?: {
          events: unknown[];
          nodeRuns: unknown[];
          approvals: unknown[];
          renders: Array<{ filePath: string }>;
          artifacts: unknown[];
        };
      };
      expect(openRes.ok).toBe(true);
      expect(openRes.data?.events).toHaveLength(1);
      expect(openRes.data?.nodeRuns).toHaveLength(1);
      expect(openRes.data?.approvals).toHaveLength(1);
      expect(openRes.data?.renders).toHaveLength(1);
      expect(openRes.data?.renders[0]?.filePath).toBe(mp4Path);
      expect(openRes.data?.artifacts).toHaveLength(1);

      // 2. render:list & render:openFolder
      const listRes = await p5.renderList({ projectId: project.id });
      expect(listRes.ok).toBe(true);
      const folderRes = await p5.renderOpenFolder({ projectId: project.id });
      expect(folderRes.ok).toBe(true);
      expect(openedFolder).toBe(path.join(project.folder, 'renders'));

      // 3. project:duplicate copies settings & project overrides
      const dupRes = await p5.projectDuplicate({ projectId: project.id });
      expect(dupRes.ok).toBe(true);
      if (dupRes.ok) {
        expect(dupRes.data.project.id).not.toBe(project.id);
        expect(new PronunciationRepo(db).list(dupRes.data.project.id).some((p) => p.term === 'Aqua')).toBe(true);
      }

      // 4. project:export writes valid PKZIP .promostudio.zip
      const expRes = await p5.projectExport({ projectId: project.id });
      expect(expRes.ok).toBe(true);
      if (expRes.ok) {
        expect(existsSync(expRes.data.zipPath)).toBe(true);
        const bytes = readFileSync(expRes.data.zipPath);
        expect(bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
      }

      // 5. e2eSimulateWorkflow rejects when PROMO_STUDIO_E2E !== '1' and works when '1'
      const blocked = await p5.e2eSimulateWorkflow({
        projectId: project.id,
        events: [{ type: 'node', projectId: project.id, node: 'script', state: 'running', at: Date.now() }],
      });
      expect(blocked.ok).toBe(false);

      process.env.PROMO_STUDIO_E2E = '1';
      const allowed = await p5.e2eSimulateWorkflow({
        projectId: project.id,
        projectStatus: 'waiting',
        currentNode: 'script_approval',
        events: [
          { type: 'node', projectId: project.id, node: 'script_approval', state: 'waiting', at: Date.now() },
        ],
      });
      expect(allowed.ok).toBe(true);
      expect(projectsRepo.getById(project.id)?.status).toBe('waiting');
    } finally {
      db.close();
    }
  });
});

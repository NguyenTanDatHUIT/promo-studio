import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { openAppDatabase } from '../../../src/main/db/client';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { createPhase1Handlers } from '../../../src/main/ipc/phase1Handlers';
import { LlmCliError } from '../../../src/main/llm';
import { IPC_CHANNELS } from '../../../src/shared/ipc-contract';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-ipc');

describe('Phase 1 IPC Handlers', () => {
  afterEach(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  function setup() {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(':memory:');
    const settingsRepo = new SettingsRepo(db, 'vi-VN');
    settingsRepo.set({ projectsDir: TMP_ROOT });
    const projectsRepo = new ProjectsRepo(db);
    const logger = pino({ enabled: false });

    const handlers = createPhase1Handlers({
      settingsRepo,
      projectsRepo,
      logger,
      setLogLevel: () => {},
      getWindow: () => null,
      getAppInfoFn: () => ({
        version: '0.1.0',
        electronVersion: '45.5.0',
        nodeVersion: '24.22.3',
        systemLocale: 'vi-VN',
        systemReducedMotion: false,
      }),
      detectClisFn: async () => [
        { id: 'claude', found: true, path: 'claude.exe', version: '2.1.332', loggedIn: true, supportsImages: true },
        { id: 'codex', found: false, supportsImages: true },
        { id: 'agy', found: false, supportsImages: false },
      ],
      testCliConnectionFn: async ({ cliId }) => {
        if (cliId === 'codex') {
          throw new LlmCliError('CLI_NOT_LOGGED_IN', 'not logged in', { cli: 'codex' });
        }
        return { cliId, latencyMs: 42, parsedOk: true, version: '2.1.332' };
      },
      runEnvCheckFn: async () => ({
        checkedAt: 12345,
        items: [{ id: 'cli', status: 'pass', detail: 'claude', action: 'none' }],
      }),
    });

    return { db, handlers };
  }

  it('validates payloads with zod and maps LlmCliError to structured IpcFailure', async () => {
    const { db, handlers } = setup();
    try {
      const badSettings = await handlers[IPC_CHANNELS.SETTINGS_SET]!({ cliTimeoutSec: 5 });
      expect(badSettings).toEqual({ ok: false, code: 'INTERNAL' });

      const cliFail = await handlers[IPC_CHANNELS.CLI_TEST]!({ cliId: 'codex' });
      expect(cliFail).toEqual({ ok: false, code: 'CLI_NOT_LOGGED_IN', params: { cli: 'codex' } });

      const cliOk = await handlers[IPC_CHANNELS.CLI_TEST]!({ cliId: 'claude' });
      expect(cliOk).toEqual({
        ok: true,
        data: { cliId: 'claude', latencyMs: 42, parsedOk: true, version: '2.1.332' },
      });

      const missingProj = await handlers[IPC_CHANNELS.PROJECT_OPEN]!({ projectId: 'does-not-exist' });
      expect(missingProj).toEqual({
        ok: false,
        code: 'INPUT_EMPTY',
        params: { projectId: 'does-not-exist' },
      });

      const lic = (await handlers[IPC_CHANNELS.LICENSE_LIST]!({})) as {
        ok: boolean;
        data?: { text: string; attribution: string };
      };
      expect(lic.ok).toBe(true);
      expect(lic.data?.attribution).toContain('Be Vietnam Pro');
    } finally {
      db.close();
    }
  });
});

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { openAppDatabase } from '../../../src/main/db/client';
import { EventsRepo } from '../../../src/main/db/repos/eventsRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { createPhase6Handlers } from '../../../src/main/ipc/phase6Handlers';
import { exportDiagnosticsBundle, previewDiagnostics } from '../../../src/main/util/diagnostics';
import { getLicenseHooksInfo } from '../../../src/main/util/licenseHooks';
import { createAppLogger } from '../../../src/main/util/log';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-phase6-diag');

/**
 * Parses PKZIP local file headers created by `createZipArchive` into a name -> UTF-8 content map.
 */
function readZipEntries(zipPath: string): Map<string, string> {
  const buf = readFileSync(zipPath);
  const out = new Map<string, string>();
  let offset = 0;

  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const method = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = buf.subarray(nameStart, nameStart + nameLen).toString('utf8');
    const dataStart = nameStart + nameLen + extraLen;
    const rawData = buf.subarray(dataStart, dataStart + compressedSize);
    const content = method === 8 ? inflateRawSync(rawData).toString('utf8') : rawData.toString('utf8');
    out.set(name, content);
    offset = dataStart + compressedSize;
  }

  return out;
}

describe('Phase 6 Diagnostics Bundle, Log Redaction & License Hooks', () => {
  afterEach(() => {
    delete process.env.PROMO_STUDIO_LICENSE_KEY;
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('redacts sk-TEST-123, Bearer tokens, SECRET-CONTENT keys, and home paths from logs (17-ERRORS-LOGGING.md §7)', () => {
    const logsDir = path.join(TMP_ROOT, 'logs');
    const { logger } = createAppLogger(logsDir, 'debug');
    const home = os.homedir();

    logger.info({
      scope: 'llm',
      msg: `Calling CLI with sk-TEST-123 and Bearer super-secret-jwt inside ${path.join(home, 'secret-file.txt')}`,
      apiKey: 'SECRET-CONTENT',
      token: 'SECRET-CONTENT',
      authorization: 'SECRET-CONTENT',
      cookie: 'SECRET-CONTENT',
      secret: 'SECRET-CONTENT',
    });

    const files = readdirSync(logsDir).filter((f) => f.endsWith('.log'));
    expect(files.length).toBeGreaterThan(0);

    const combined = files.map((f) => readFileSync(path.join(logsDir, f), 'utf8')).join('\n');
    expect(combined).not.toContain('sk-TEST-123');
    expect(combined).not.toContain('SECRET-CONTENT');
    expect(combined).not.toContain('super-secret-jwt');
    if (home.length > 2) {
      expect(combined).not.toContain(home);
      expect(combined).toContain('~');
    }
    expect(combined).toContain('[REDACTED_KEY]');
    expect(combined).toContain('Bearer [REDACTED]');
  });

  it('previews diagnostics, excludes videos/images/docs/keys and stale >3d logs, and honors item deselections', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const logsDir = path.join(TMP_ROOT, 'logs');
    mkdirSync(logsDir, { recursive: true });
    const db = openAppDatabase(path.join(TMP_ROOT, 'app.db'));

    try {
      const settingsRepo = new SettingsRepo(db, 'en');
      const settings = settingsRepo.set({ projectsDir: path.join(TMP_ROOT, 'Projects') });
      const project = new ProjectsRepo(db).create(
        {
          name: 'Diag Bundle Project',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settings.projectsDir,
      );

      // Put user input, asset image, and rendered mp4 on disk with sensitive payloads that must NOT leak
      mkdirSync(path.join(project.folder, 'input'), { recursive: true });
      mkdirSync(path.join(project.folder, 'assets'), { recursive: true });
      mkdirSync(path.join(project.folder, 'renders'), { recursive: true });
      writeFileSync(path.join(project.folder, 'input', 'brief.txt'), 'USER-DOC-SECRET-BODY');
      writeFileSync(path.join(project.folder, 'assets', 'product.png'), 'USER-IMAGE-BYTES');
      writeFileSync(path.join(project.folder, 'renders', 'out.mp4'), 'FAKE-VIDEO-BYTES');

      new EventsRepo(db).appendEvent(project.id, {
        type: 'log',
        projectId: project.id,
        node: 'ingest',
        level: 'info',
        text: 'Ingested 1 brief',
        at: Date.now(),
      });

      const recentLog = path.join(logsDir, 'app-recent.log');
      const oldLog = path.join(logsDir, 'app-old.log');
      writeFileSync(recentLog, 'recent line with sk-TEST-123 leaked token\n', 'utf8');
      writeFileSync(oldLog, 'stale log >3 days ago\n', 'utf8');
      const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
      utimesSync(oldLog, sixDaysAgo, sixDaysAgo);

      const preview = await previewDiagnostics({
        db,
        logsDir,
        projectId: project.id,
        settings,
        appVersion: '0.1.0',
      });
      expect(preview.map((item) => item.id)).toEqual([
        'logs',
        'system',
        'settings',
        'events',
        'fileTree',
      ]);
      expect(preview.every((item) => item.includedByDefault)).toBe(true);

      // Export bundle EXCLUDING 'events'
      const exported = await exportDiagnosticsBundle({
        db,
        logsDir,
        outDir: path.join(TMP_ROOT, 'diag-out'),
        projectId: project.id,
        includeItems: ['logs', 'system', 'settings', 'fileTree'],
        settings,
        appVersion: '0.1.0',
      });

      expect(existsSync(exported.zipPath)).toBe(true);
      expect(exported.includedItems).toEqual(['logs', 'system', 'settings', 'fileTree']);

      const entries = readZipEntries(exported.zipPath);
      expect(entries.has('events.json')).toBe(false);
      expect(entries.has('logs/app-old.log')).toBe(false);
      expect(entries.has('logs/app-recent.log')).toBe(true);
      expect(entries.has('system.json')).toBe(true);
      expect(entries.has('settings.redacted.json')).toBe(true);
      expect(entries.has('file-tree.json')).toBe(true);

      const allZipText = [...entries.values()].join('\n');
      expect(allZipText).not.toContain('sk-TEST-123');
      expect(allZipText).not.toContain('USER-DOC-SECRET-BODY');
      expect(allZipText).not.toContain('USER-IMAGE-BYTES');
      expect(allZipText).not.toContain('FAKE-VIDEO-BYTES');

      const treeText = entries.get('file-tree.json') ?? '';
      expect(treeText).toContain('input/brief.txt');
      expect(treeText).toContain('renders/out.mp4');
    } finally {
      db.close();
    }
  });

  it('exposes license/update placeholder hooks without exposing raw keys and serves Phase 6 IPC handlers', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(path.join(TMP_ROOT, 'app.db'));
    const { logger } = createAppLogger(path.join(TMP_ROOT, 'logs'), 'info');

    try {
      const defaultInfo = getLicenseHooksInfo('0.1.0');
      expect(defaultInfo.licenseState).toBe('placeholder_ready');
      expect(defaultInfo.updateChannel).toBe('external_installer');
      expect(defaultInfo.updateCheckSupported).toBe(false);

      process.env.PROMO_STUDIO_LICENSE_KEY = 'TESTKEY-987654321';
      const activeInfo = getLicenseHooksInfo('0.1.0');
      expect(activeInfo.licenseState).toBe('active');
      expect(activeInfo.licenseKeyMask).toBe('TEST****4321');
      expect(JSON.stringify(activeInfo)).not.toContain('987654');

      const handlers = createPhase6Handlers({
        db,
        logsDir: path.join(TMP_ROOT, 'logs'),
        diagnosticsOutDir: path.join(TMP_ROOT, 'diag'),
        appVersion: '0.1.0',
        logger,
        getWindow: () => null,
      });

      const ipcHooks = await handlers.licenseHooksInfo({});
      expect(ipcHooks.ok).toBe(true);
      const ipcPreview = await handlers.diagnosticsPreview({});
      expect(ipcPreview.ok).toBe(true);
    } finally {
      db.close();
    }
  });
});

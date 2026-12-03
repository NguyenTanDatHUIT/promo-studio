import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openAppDatabase, recoverInterruptedRuns, runMigrations, withTransaction } from '../../../src/main/db/client';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-db');

describe('Phase 1 SQLite DB, Migrations & Repos', () => {
  afterEach(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('initializes WAL, foreign keys, idempotent migrations, and rollback transactions', () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const dbPath = path.join(TMP_ROOT, 'app.db');
    const db = openAppDatabase(dbPath);

    try {
      const wal = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
      const fk = db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number };
      expect(wal.journal_mode.toLowerCase()).toBe('wal');
      expect(fk.foreign_keys).toBe(1);

      // Idempotent re-run
      runMigrations(db);
      const migs = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
      expect(migs.map((m) => m.version)).toEqual([1, 2]);

      // CHECK & FOREIGN KEY constraints
      expect(() =>
        db
          .prepare(
            `INSERT INTO projects (id, name, slug, language, status, folder, theme_id, formats_json, duration_sec, tone, settings_json, created_at, updated_at)
             VALUES ('p1', 'Test', 'test', 'fr', 'draft', '/tmp/p1', 't1', '["9:16"]', 15, 'friendly', '{}', 1, 1)`,
          )
          .run(),
      ).toThrow();

      // Transaction rollback
      expect(() =>
        withTransaction(db, () => {
          db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('tx_test', '{}', 1)").run();
          throw new Error('force rollback');
        }),
      ).toThrow('force rollback');

      const txRow = db.prepare("SELECT * FROM settings WHERE key = 'tx_test'").get();
      expect(txRow).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('recovers interrupted running jobs and projects to error(INTERRUPTED)', () => {
    const db = openAppDatabase(':memory:');
    try {
      db.prepare(
        `INSERT INTO projects (id, name, slug, language, status, current_node, folder, theme_id, formats_json, duration_sec, tone, settings_json, created_at, updated_at)
         VALUES ('p1', 'Proj', 'proj', 'vi', 'running', 'script', '/tmp/p1', 't1', '["9:16"]', 30, 'friendly', '{}', 100, 100)`,
      ).run();
      db.prepare(
        `INSERT INTO node_runs (id, project_id, node, attempt, state, started_at)
         VALUES ('r1', 'p1', 'script', 1, 'running', 100)`,
      ).run();

      const res = recoverInterruptedRuns(db);
      expect(res.interruptedProjects).toBe(1);
      expect(res.interruptedRuns).toBe(1);

      const proj = db.prepare("SELECT status FROM projects WHERE id = 'p1'").get() as { status: string };
      const run = db.prepare("SELECT state, error_code FROM node_runs WHERE id = 'r1'").get() as {
        state: string;
        error_code: string;
      };
      expect(proj.status).toBe('error');
      expect(run.state).toBe('error');
      expect(run.error_code).toBe('INTERRUPTED');
    } finally {
      db.close();
    }
  });

  it('persists SettingsRepo and ProjectsRepo with Vietnamese display name & ASCII folder', () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(':memory:');
    try {
      const settingsRepo = new SettingsRepo(db, 'en-US');
      const initial = settingsRepo.get();
      expect(initial.uiLanguage).toBe('en');
      expect(initial.reviewStoryboard).toBe(true);

      const updated = settingsRepo.set({
        uiLanguage: 'vi',
        theme: 'dark',
        defaultCli: 'claude',
        agentAssignments: { strategist: { cli: 'claude', model: 'sonnet', effort: 'high' } },
        cliCustomPaths: { claude: 'C:\\tools\\claude.exe' },
      });
      expect(updated.uiLanguage).toBe('vi');
      expect(updated.theme).toBe('dark');
      expect(updated.agentAssignments.strategist.cli).toBe('claude');
      expect(updated.agentAssignments.strategist.model).toBe('sonnet');
      expect(updated.agentAssignments.visual_qa.cli).toBeNull();
      expect(updated.cliCustomPaths.claude).toBe('C:\\tools\\claude.exe');

      // Clearing cliCustomPaths and model via '' or null
      const cleared = settingsRepo.set({
        cliCustomPaths: { claude: '' },
        agentAssignments: { strategist: { model: null } },
      });
      expect(cleared.cliCustomPaths.claude).toBeUndefined();
      expect(cleared.agentAssignments.strategist.model).toBeUndefined();
      expect(cleared.agentAssignments.strategist.cli).toBe('claude');

      const projectsRepo = new ProjectsRepo(db);
      const proj = projectsRepo.create(
        {
          name: 'Chiến dịch Mùa Hè 2026',
          language: 'vi',
          formats: ['9:16', '16:9'],
          durationSec: 30,
          tone: 'energetic',
          themeId: 'midnight-indigo',
        },
        TMP_ROOT,
      );
      expect(proj.slug).toBe('chien-dich-mua-he-2026');
      expect(existsSync(path.join(proj.folder, 'project.json'))).toBe(true);
      expect(projectsRepo.list()).toHaveLength(1);

      projectsRepo.delete(proj.id, false);
      expect(projectsRepo.list()).toHaveLength(0);
      expect(projectsRepo.list(true)).toHaveLength(1);

      projectsRepo.delete(proj.id, true);
      expect(existsSync(proj.folder)).toBe(false);
    } finally {
      db.close();
    }
  });
});

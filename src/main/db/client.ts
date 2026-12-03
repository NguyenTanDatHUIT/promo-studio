import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import initMigrationSql from './migrations/001_init.sql?raw';

export interface MigrationDef {
  version: number;
  sql: string;
}

const MIGRATIONS: readonly MigrationDef[] = [
  { version: 1, sql: initMigrationSql },
  {
    // Nhãn "Mới" cho video: seen_at = NULL nghĩa là chưa xem. Video cũ coi như đã xem.
    version: 2,
    sql: `ALTER TABLE renders ADD COLUMN seen_at INTEGER;
          UPDATE renders SET seen_at = created_at WHERE seen_at IS NULL;`,
  },
];

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations')
    .all() as Array<{ version: number }>;
  const appliedSet = new Set(appliedRows.map((r) => r.version));

  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
  );

  for (const mig of MIGRATIONS) {
    if (appliedSet.has(mig.version)) continue;
    withTransaction(db, () => {
      db.exec(mig.sql);
      insertMigration.run(mig.version, Date.now());
    });
  }
}

export function recoverInterruptedRuns(db: DatabaseSync): {
  interruptedRuns: number;
  interruptedProjects: number;
} {
  return withTransaction(db, () => {
    const now = Date.now();
    const runRes = db
      .prepare(
        `UPDATE node_runs
         SET state = 'error', error_code = 'INTERRUPTED', ended_at = ?
         WHERE state = 'running'`,
      )
      .run(now);
    const projRes = db
      .prepare(
        `UPDATE projects
         SET status = 'error', updated_at = ?
         WHERE status = 'running' AND deleted_at IS NULL`,
      )
      .run(now);
    return {
      interruptedRuns: Number(runRes.changes),
      interruptedProjects: Number(projRes.changes),
    };
  });
}

export function openAppDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  runMigrations(db);
  return db;
}

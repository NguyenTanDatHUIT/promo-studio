import type { DatabaseSync } from 'node:sqlite';
import type { PronunciationOverrideEntry, PronUpsertInput } from '../../../shared/ipc-contract';
import { withTransaction } from '../client';
import { generateUlid } from './projectsRepo';

interface PronRow {
  id: string;
  scope: 'global' | 'project';
  project_id: string | null;
  term: string;
  spoken: string;
  case_sensitive: number;
  notes: string | null;
  updated_at: number;
}

function rowToEntry(row: PronRow): PronunciationOverrideEntry {
  return {
    id: row.id,
    scope: row.scope,
    projectId: row.project_id,
    term: row.term,
    spoken: row.spoken,
    caseSensitive: row.case_sensitive === 1,
    notes: row.notes,
    updatedAt: row.updated_at,
  };
}

export class PronunciationRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(projectId?: string): PronunciationOverrideEntry[] {
    const rows = projectId
      ? (this.db
          .prepare(
            `SELECT * FROM pronunciation_overrides
             WHERE scope = 'global' OR (scope = 'project' AND project_id = ?)
             ORDER BY scope ASC, term ASC`,
          )
          .all(projectId) as unknown as PronRow[])
      : (this.db
          .prepare(
            `SELECT * FROM pronunciation_overrides
             WHERE scope = 'global'
             ORDER BY term ASC`,
          )
          .all() as unknown as PronRow[]);
    return rows.map(rowToEntry);
  }

  upsert(input: PronUpsertInput): PronunciationOverrideEntry {
    const now = Date.now();
    const projectId = input.scope === 'project' ? (input.projectId ?? null) : null;
    if (input.scope === 'project' && !projectId) {
      throw new Error('projectId is required for project-scoped pronunciation override');
    }

    return withTransaction(this.db, () => {
      const existing =
        input.scope === 'global'
          ? (this.db
              .prepare(
                "SELECT * FROM pronunciation_overrides WHERE scope = 'global' AND project_id IS NULL AND term = ?",
              )
              .get(input.term) as unknown as PronRow | undefined)
          : (this.db
              .prepare(
                "SELECT * FROM pronunciation_overrides WHERE scope = 'project' AND project_id = ? AND term = ?",
              )
              .get(projectId, input.term) as unknown as PronRow | undefined);

      if (existing) {
        this.db
          .prepare(
            `UPDATE pronunciation_overrides
             SET spoken = ?, case_sensitive = ?, notes = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            input.spoken,
            input.caseSensitive ? 1 : 0,
            input.notes ?? null,
            now,
            existing.id,
          );
        return {
          id: existing.id,
          scope: existing.scope,
          projectId: existing.project_id,
          term: existing.term,
          spoken: input.spoken,
          caseSensitive: Boolean(input.caseSensitive),
          notes: input.notes ?? null,
          updatedAt: now,
        };
      }

      const id = generateUlid(now);
      this.db
        .prepare(
          `INSERT INTO pronunciation_overrides
           (id, scope, project_id, term, spoken, case_sensitive, notes, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.scope,
          projectId,
          input.term,
          input.spoken,
          input.caseSensitive ? 1 : 0,
          input.notes ?? null,
          now,
        );

      return {
        id,
        scope: input.scope,
        projectId,
        term: input.term,
        spoken: input.spoken,
        caseSensitive: Boolean(input.caseSensitive),
        notes: input.notes ?? null,
        updatedAt: now,
      };
    });
  }

  remove(id: string): boolean {
    const res = withTransaction(this.db, () =>
      this.db.prepare('DELETE FROM pronunciation_overrides WHERE id = ?').run(id),
    );
    return res.changes > 0;
  }

  getById(id: string): PronunciationOverrideEntry | null {
    const row = this.db
      .prepare('SELECT * FROM pronunciation_overrides WHERE id = ?')
      .get(id) as unknown as PronRow | undefined;
    return row ? rowToEntry(row) : null;
  }
}

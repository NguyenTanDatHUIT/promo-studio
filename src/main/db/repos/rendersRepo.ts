import type { DatabaseSync } from 'node:sqlite';
import type { AspectRatio } from '../../../shared/schemas/common';
import { withTransaction } from '../client';
import { generateUlid } from './projectsRepo';

export interface StoredRenderRecord {
  id: string;
  projectId: string;
  format: AspectRatio;
  scriptVersion: number;
  storyboardVersion: number;
  relPath: string;
  durationMs: number | null;
  sizeBytes: number | null;
  engine: string;
  qaReportJson: string | null;
  createdAt: number;
  seenAt: number | null;
}

interface RenderRow {
  id: string;
  project_id: string;
  format: AspectRatio;
  script_version: number;
  storyboard_version: number;
  rel_path: string;
  duration_ms: number | null;
  size_bytes: number | null;
  engine: string;
  qa_report_json: string | null;
  created_at: number;
  seen_at?: number | null;
}

function rowToRender(row: RenderRow): StoredRenderRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    format: row.format,
    scriptVersion: row.script_version,
    storyboardVersion: row.storyboard_version,
    relPath: row.rel_path,
    durationMs: row.duration_ms,
    sizeBytes: row.size_bytes,
    engine: row.engine,
    qaReportJson: row.qa_report_json,
    createdAt: row.created_at,
    seenAt: row.seen_at ?? null,
  };
}

export class RendersRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  save(params: {
    projectId: string;
    format: AspectRatio;
    scriptVersion: number;
    storyboardVersion: number;
    relPath: string;
    durationMs?: number;
    sizeBytes?: number;
    engine: string;
    qaReportJson?: string | null;
  }): StoredRenderRecord {
    const id = generateUlid();
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO renders (
            id, project_id, format, script_version, storyboard_version,
            rel_path, duration_ms, size_bytes, engine, qa_report_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          params.projectId,
          params.format,
          params.scriptVersion,
          params.storyboardVersion,
          params.relPath,
          params.durationMs ?? null,
          params.sizeBytes ?? null,
          params.engine,
          params.qaReportJson ?? null,
          now,
        );
    });
    return {
      id,
      projectId: params.projectId,
      format: params.format,
      scriptVersion: params.scriptVersion,
      storyboardVersion: params.storyboardVersion,
      relPath: params.relPath,
      durationMs: params.durationMs ?? null,
      sizeBytes: params.sizeBytes ?? null,
      engine: params.engine,
      qaReportJson: params.qaReportJson ?? null,
      createdAt: now,
      seenAt: null,
    };
  }

  getById(id: string): StoredRenderRecord | null {
    const row = this.db.prepare('SELECT * FROM renders WHERE id = ?').get(id) as
      | RenderRow
      | undefined;
    return row ? rowToRender(row) : null;
  }

  markSeen(id: string): void {
    this.db
      .prepare('UPDATE renders SET seen_at = ? WHERE id = ? AND seen_at IS NULL')
      .run(Date.now(), id);
  }

  deleteById(id: string): void {
    this.db.prepare('DELETE FROM renders WHERE id = ?').run(id);
  }

  listForProject(projectId: string): StoredRenderRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM renders WHERE project_id = ? ORDER BY created_at DESC, rowid DESC')
      .all(projectId) as unknown as RenderRow[];
    return rows.map(rowToRender);
  }

  nextRenderIndex(projectId: string, format: AspectRatio): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM renders WHERE project_id = ? AND format = ?')
      .get(projectId, format) as { cnt: number };
    return Number(row.cnt) + 1;
  }

  updateQaReport(id: string, qaReportJson: string): void {
    withTransaction(this.db, () => {
      this.db
        .prepare('UPDATE renders SET qa_report_json = ? WHERE id = ?')
        .run(qaReportJson, id);
    });
  }
}

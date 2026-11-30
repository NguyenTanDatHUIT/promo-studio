import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../client';
import { generateUlid } from './projectsRepo';

export type ArtifactKind = 'project_input' | 'brief' | 'script' | 'storyboard' | 'review';

export interface StoredArtifact<T = unknown> {
  id: string;
  projectId: string;
  kind: ArtifactKind;
  version: number;
  status: string | null;
  data: T;
  inputHash: string;
  producedBy: string | null;
  createdAt: number;
}

interface ArtifactRow {
  id: string;
  project_id: string;
  kind: ArtifactKind;
  version: number;
  status: string | null;
  json: string;
  input_hash: string;
  produced_by: string | null;
  created_at: number;
}

function rowToArtifact<T>(row: ArtifactRow): StoredArtifact<T> {
  return {
    id: row.id,
    projectId: row.project_id,
    kind: row.kind,
    version: row.version,
    status: row.status,
    data: JSON.parse(row.json) as T,
    inputHash: row.input_hash,
    producedBy: row.produced_by,
    createdAt: row.created_at,
  };
}

export class ArtifactsRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  saveNext<T>(params: {
    projectId: string;
    kind: ArtifactKind;
    data: T;
    status?: string | null;
    inputHash: string;
    producedBy?: string | null;
  }): StoredArtifact<T> {
    const id = generateUlid();
    const now = Date.now();

    return withTransaction(this.db, () => {
      const row = this.db
        .prepare('SELECT COALESCE(MAX(version), 0) AS maxVer FROM artifacts WHERE project_id = ? AND kind = ?')
        .get(params.projectId, params.kind) as { maxVer: number };
      const version = Number(row.maxVer) + 1;

      let jsonPayload: unknown = params.data;
      if (
        (params.kind === 'script' || params.kind === 'storyboard') &&
        jsonPayload &&
        typeof jsonPayload === 'object' &&
        'version' in (jsonPayload as Record<string, unknown>) &&
        params.kind === 'script'
      ) {
        jsonPayload = { ...(jsonPayload as Record<string, unknown>), version };
      }

      this.db
        .prepare(
          `INSERT INTO artifacts (id, project_id, kind, version, status, json, input_hash, produced_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          params.projectId,
          params.kind,
          version,
          params.status ?? null,
          JSON.stringify(jsonPayload),
          params.inputHash,
          params.producedBy ?? null,
          now,
        );

      return {
        id,
        projectId: params.projectId,
        kind: params.kind,
        version,
        status: params.status ?? null,
        data: jsonPayload as T,
        inputHash: params.inputHash,
        producedBy: params.producedBy ?? null,
        createdAt: now,
      };
    });
  }

  updateStatus<T>(params: {
    projectId: string;
    kind: ArtifactKind;
    version: number;
    status: string;
    data?: T;
  }): void {
    withTransaction(this.db, () => {
      if (params.data !== undefined) {
        this.db
          .prepare(
            'UPDATE artifacts SET status = ?, json = ? WHERE project_id = ? AND kind = ? AND version = ?',
          )
          .run(params.status, JSON.stringify(params.data), params.projectId, params.kind, params.version);
      } else {
        this.db
          .prepare('UPDATE artifacts SET status = ? WHERE project_id = ? AND kind = ? AND version = ?')
          .run(params.status, params.projectId, params.kind, params.version);
      }
    });
  }

  getLatest<T>(projectId: string, kind: ArtifactKind): StoredArtifact<T> | null {
    const row = this.db
      .prepare(
        'SELECT * FROM artifacts WHERE project_id = ? AND kind = ? ORDER BY version DESC LIMIT 1',
      )
      .get(projectId, kind) as unknown as ArtifactRow | undefined;
    return row ? rowToArtifact<T>(row) : null;
  }

  getByVersion<T>(projectId: string, kind: ArtifactKind, version: number): StoredArtifact<T> | null {
    const row = this.db
      .prepare('SELECT * FROM artifacts WHERE project_id = ? AND kind = ? AND version = ?')
      .get(projectId, kind, version) as unknown as ArtifactRow | undefined;
    return row ? rowToArtifact<T>(row) : null;
  }

  getLatestByInputHash<T>(
    projectId: string,
    kind: ArtifactKind,
    inputHash: string,
  ): StoredArtifact<T> | null {
    const row = this.db
      .prepare(
        'SELECT * FROM artifacts WHERE project_id = ? AND kind = ? AND input_hash = ? ORDER BY version DESC LIMIT 1',
      )
      .get(projectId, kind, inputHash) as unknown as ArtifactRow | undefined;
    return row ? rowToArtifact<T>(row) : null;
  }

  getLatestReview(
    projectId: string,
    target: 'script' | 'storyboard' | 'visual',
    targetVersion?: number,
  ): StoredArtifact<{ target: string; targetVersion: number; [k: string]: unknown }> | null {
    const rows = this.db
      .prepare('SELECT * FROM artifacts WHERE project_id = ? AND kind = ? ORDER BY version DESC')
      .all(projectId, 'review') as unknown as ArtifactRow[];
    for (const row of rows) {
      const artifact = rowToArtifact<{ target: string; targetVersion: number }>(row);
      if (artifact.data.target !== target) continue;
      if (targetVersion !== undefined && artifact.data.targetVersion !== targetVersion) continue;
      return artifact;
    }
    return null;
  }

  listAllForProject(projectId: string): Array<StoredArtifact<unknown>> {
    const rows = this.db
      .prepare('SELECT * FROM artifacts WHERE project_id = ? ORDER BY created_at ASC, rowid ASC')
      .all(projectId) as unknown as ArtifactRow[];
    return rows.map((row) => rowToArtifact<unknown>(row));
  }
}

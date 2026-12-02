import type { DatabaseSync } from 'node:sqlite';
import type { AssetRef } from '../../../shared/schemas/common';
import type { ProjectInput } from '../../../shared/schemas/input-brief';
import { withTransaction } from '../client';

export interface StoredInputRow {
  id: string;
  project_id: string;
  kind: 'brief' | 'url' | 'document' | 'image';
  ref: string | null;
  extracted_text: string | null;
  meta_json: string | null;
  created_at: number;
}

export interface StoredAssetRow {
  id: string;
  project_id: string;
  kind: AssetRef['kind'];
  rel_path: string;
  width: number | null;
  height: number | null;
  has_alpha: number | null;
  source: string | null;
  license: string | null;
  sha256: string;
  created_at: number;
}

export class IngestRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  upsertBriefInput(params: {
    id: string;
    projectId: string;
    extractedText: string;
    meta: unknown;
  }): void {
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare("DELETE FROM inputs WHERE project_id = ? AND kind = 'brief'")
        .run(params.projectId);
      this.db
        .prepare(
          `INSERT INTO inputs (id, project_id, kind, ref, extracted_text, meta_json, created_at)
           VALUES (?, ?, 'brief', 'user-brief', ?, ?, ?)`,
        )
        .run(params.id, params.projectId, params.extractedText, JSON.stringify(params.meta), now);
    });
  }

  addInput(params: {
    id: string;
    projectId: string;
    kind: 'url' | 'document' | 'image';
    ref: string;
    extractedText: string;
    meta: unknown;
  }): void {
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO inputs (id, project_id, kind, ref, extracted_text, meta_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          params.id,
          params.projectId,
          params.kind,
          params.ref,
          params.extractedText,
          JSON.stringify(params.meta),
          now,
        );
    });
  }

  listInputs(projectId: string): StoredInputRow[] {
    return this.db
      .prepare('SELECT * FROM inputs WHERE project_id = ? ORDER BY created_at ASC')
      .all(projectId) as unknown as StoredInputRow[];
  }

  deleteInput(projectId: string, inputId: string): boolean {
    return withTransaction(this.db, () => {
      const res = this.db
        .prepare('DELETE FROM inputs WHERE project_id = ? AND id = ?')
        .run(projectId, inputId);
      return Number(res.changes) > 0;
    });
  }

  /** Xoá asset khỏi DB, trả về đường dẫn tương đối để caller xoá file. */
  deleteAsset(projectId: string, assetId: string): string | null {
    return withTransaction(this.db, () => {
      const row = this.db
        .prepare('SELECT rel_path FROM assets WHERE project_id = ? AND id = ?')
        .get(projectId, assetId) as { rel_path: string } | undefined;
      if (!row) return null;
      this.db.prepare('DELETE FROM assets WHERE project_id = ? AND id = ?').run(projectId, assetId);
      return row.rel_path;
    });
  }

  getLatestProjectInput(projectId: string): unknown | null {
    const row = this.db
      .prepare(
        "SELECT json FROM artifacts WHERE project_id = ? AND kind = 'project_input' ORDER BY version DESC LIMIT 1",
      )
      .get(projectId) as { json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.json) as unknown;
    } catch {
      return null;
    }
  }

  findAssetBySha256(projectId: string, sha256: string): AssetRef | null {
    const row = this.db
      .prepare('SELECT * FROM assets WHERE project_id = ? AND sha256 = ?')
      .get(projectId, sha256) as unknown as StoredAssetRow | undefined;
    return row ? this.rowToAsset(row) : null;
  }

  getAssetById(projectId: string, assetId: string): AssetRef | null {
    const row = this.db
      .prepare('SELECT * FROM assets WHERE project_id = ? AND id = ?')
      .get(projectId, assetId) as unknown as StoredAssetRow | undefined;
    return row ? this.rowToAsset(row) : null;
  }

  saveAsset(params: { projectId: string; asset: AssetRef; sha256: string }): AssetRef {
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO assets (id, project_id, kind, rel_path, width, height, has_alpha, source, license, sha256, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             kind = excluded.kind,
             rel_path = excluded.rel_path,
             width = excluded.width,
             height = excluded.height,
             has_alpha = excluded.has_alpha`,
        )
        .run(
          params.asset.id,
          params.projectId,
          params.asset.kind,
          params.asset.path,
          params.asset.width ?? null,
          params.asset.height ?? null,
          params.asset.hasAlpha === undefined ? null : params.asset.hasAlpha ? 1 : 0,
          params.asset.source ?? null,
          params.asset.license ?? null,
          params.sha256,
          now,
        );
    });
    return params.asset;
  }

  listAssets(projectId: string): AssetRef[] {
    const rows = this.db
      .prepare('SELECT * FROM assets WHERE project_id = ? ORDER BY created_at ASC')
      .all(projectId) as unknown as StoredAssetRow[];
    return rows.map((r) => this.rowToAsset(r));
  }

  saveProjectInputArtifact(params: {
    artifactId: string;
    projectId: string;
    projectInput: ProjectInput;
    inputHash: string;
  }): number {
    const now = Date.now();
    return withTransaction(this.db, () => {
      const row = this.db
        .prepare(
          "SELECT COALESCE(MAX(version), 0) AS maxVer FROM artifacts WHERE project_id = ? AND kind = 'project_input'",
        )
        .get(params.projectId) as { maxVer: number };
      const nextVersion = Number(row.maxVer) + 1;
      this.db
        .prepare(
          `INSERT INTO artifacts (id, project_id, kind, version, status, json, input_hash, produced_by, created_at)
           VALUES (?, ?, 'project_input', ?, 'ready', ?, ?, 'ingest', ?)`,
        )
        .run(
          params.artifactId,
          params.projectId,
          nextVersion,
          JSON.stringify(params.projectInput),
          params.inputHash,
          now,
        );
      return nextVersion;
    });
  }

  private rowToAsset(row: StoredAssetRow): AssetRef {
    return {
      id: row.id,
      kind: row.kind,
      path: row.rel_path,
      ...(row.width !== null ? { width: row.width } : {}),
      ...(row.height !== null ? { height: row.height } : {}),
      ...(row.has_alpha !== null ? { hasAlpha: row.has_alpha === 1 } : {}),
      ...(row.source !== null ? { source: row.source } : {}),
      ...(row.license !== null ? { license: row.license } : {}),
    };
  }
}

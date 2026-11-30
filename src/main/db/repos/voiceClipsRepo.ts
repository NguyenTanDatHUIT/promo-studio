import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../client';
import { generateUlid } from './projectsRepo';

export interface StoredVoiceClip {
  id: string;
  projectId: string;
  scriptVersion: number;
  lineId: string;
  provider: string;
  voice: string;
  spokenText: string;
  textHash: string;
  relPath: string;
  durationMs: number;
  wordsJson: string | null;
  createdAt: number;
}

interface VoiceClipRow {
  id: string;
  project_id: string;
  script_version: number;
  line_id: string;
  provider: string;
  voice: string;
  spoken_text: string;
  text_hash: string;
  rel_path: string;
  duration_ms: number;
  words_json: string | null;
  created_at: number;
}

function rowToClip(row: VoiceClipRow): StoredVoiceClip {
  return {
    id: row.id,
    projectId: row.project_id,
    scriptVersion: row.script_version,
    lineId: row.line_id,
    provider: row.provider,
    voice: row.voice,
    spokenText: row.spoken_text,
    textHash: row.text_hash,
    relPath: row.rel_path,
    durationMs: row.duration_ms,
    wordsJson: row.words_json,
    createdAt: row.created_at,
  };
}

export class VoiceClipsRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  findCached(params: {
    projectId: string;
    scriptVersion: number;
    lineId: string;
    textHash: string;
    provider: string;
    voice: string;
  }): StoredVoiceClip | null {
    const row = this.db
      .prepare(
        `SELECT * FROM voice_clips
         WHERE project_id = ? AND script_version = ? AND line_id = ?
           AND text_hash = ? AND provider = ? AND voice = ?`,
      )
      .get(
        params.projectId,
        params.scriptVersion,
        params.lineId,
        params.textHash,
        params.provider,
        params.voice,
      ) as unknown as VoiceClipRow | undefined;
    return row ? rowToClip(row) : null;
  }

  upsertClip(params: Omit<StoredVoiceClip, 'id' | 'createdAt'>): StoredVoiceClip {
    const id = generateUlid();
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO voice_clips (
            id, project_id, script_version, line_id, provider, voice,
            spoken_text, text_hash, rel_path, duration_ms, words_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(project_id, script_version, line_id, text_hash, provider, voice)
          DO UPDATE SET
            spoken_text = excluded.spoken_text,
            rel_path = excluded.rel_path,
            duration_ms = excluded.duration_ms,
            words_json = excluded.words_json,
            created_at = excluded.created_at`,
        )
        .run(
          id,
          params.projectId,
          params.scriptVersion,
          params.lineId,
          params.provider,
          params.voice,
          params.spokenText,
          params.textHash,
          params.relPath,
          params.durationMs,
          params.wordsJson,
          now,
        );
    });
    return {
      id,
      ...params,
      createdAt: now,
    };
  }

  listForScriptVersion(projectId: string, scriptVersion: number): StoredVoiceClip[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM voice_clips WHERE project_id = ? AND script_version = ? ORDER BY line_id ASC',
      )
      .all(projectId, scriptVersion) as unknown as VoiceClipRow[];
    return rows.map(rowToClip);
  }

  invalidateMatchingLines(params: { projectId?: string | null; lineIds?: string[] }): number {
    return withTransaction(this.db, () => {
      if (params.projectId && params.lineIds && params.lineIds.length > 0) {
        const placeholders = params.lineIds.map(() => '?').join(', ');
        const res = this.db
          .prepare(
            `DELETE FROM voice_clips WHERE project_id = ? AND line_id IN (${placeholders})`,
          )
          .run(params.projectId, ...params.lineIds);
        return Number(res.changes);
      }
      if (params.projectId) {
        const res = this.db
          .prepare('DELETE FROM voice_clips WHERE project_id = ?')
          .run(params.projectId);
        return Number(res.changes);
      }
      const res = this.db.prepare('DELETE FROM voice_clips').run();
      return Number(res.changes);
    });
  }
}

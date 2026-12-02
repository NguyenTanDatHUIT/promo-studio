import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { AppError } from '../../../shared/errors';
import type { ProjectCreateParsed, ProjectSummary } from '../../../shared/ipc-contract';
import { AspectRatio, SCHEMA_VERSION, type NodeId } from '../../../shared/schemas/common';
import { withTransaction } from '../client';

interface ProjectRow {
  id: string;
  name: string;
  slug: string;
  language: 'vi' | 'en';
  status: ProjectSummary['status'];
  current_node: NodeId | null;
  folder: string;
  theme_id: string;
  formats_json: string;
  duration_sec: number;
  tone: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export function generateUlid(now = Date.now()): string {
  const chars = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let timePart = '';
  let t = now;
  for (let i = 0; i < 10; i++) {
    timePart = chars[t % 32] + timePart;
    t = Math.floor(t / 32);
  }
  const rand = randomBytes(16);
  let randPart = '';
  for (let i = 0; i < 16; i++) {
    randPart += chars[rand[i]! % 32];
  }
  return timePart + randPart;
}

export function slugifyAscii(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return normalized || 'project';
}

function rowToSummary(row: ProjectRow): ProjectSummary {
  const parsedFormats = JSON.parse(row.formats_json) as unknown;
  const formats = AspectRatio.array().parse(parsedFormats);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    language: row.language,
    status: row.status,
    currentNode: row.current_node,
    folder: row.folder,
    themeId: row.theme_id,
    formats,
    durationSec: row.duration_sec,
    tone: row.tone,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export class ProjectsRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(includeDeleted = false): ProjectSummary[] {
    const sql = includeDeleted
      ? 'SELECT * FROM projects ORDER BY updated_at DESC'
      : 'SELECT * FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC';
    const rows = this.db.prepare(sql).all() as unknown as ProjectRow[];
    return rows.map(rowToSummary);
  }

  getById(id: string): ProjectSummary | null {
    const row = this.db
      .prepare('SELECT * FROM projects WHERE id = ?')
      .get(id) as unknown as ProjectRow | undefined;
    return row ? rowToSummary(row) : null;
  }

  create(input: ProjectCreateParsed, projectsRootDir: string): ProjectSummary {
    const id = generateUlid();
    const slug = slugifyAscii(input.name);
    const shortId = id.slice(-6).toLowerCase();
    const folder = path.join(projectsRootDir, `${slug}-${shortId}`);
    const now = Date.now();

    try {
      for (const sub of ['', 'input', 'assets', 'cache', 'audio', 'stills', 'renders', 'export', 'logs']) {
        mkdirSync(sub ? path.join(folder, sub) : folder, { recursive: true });
      }
      writeFileSync(
        path.join(folder, 'project.json'),
        JSON.stringify(
          {
            schemaVersion: SCHEMA_VERSION,
            id,
            name: input.name,
            slug,
            createdAt: now,
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch (err) {
      throw new AppError('PATH_NOT_WRITABLE', { path: folder }, err);
    }

    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO projects (
            id, name, slug, language, status, current_node, folder,
            theme_id, formats_json, duration_sec, tone, settings_json,
            deleted_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'draft', 'ingest', ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .run(
          id,
          input.name,
          slug,
          input.language,
          folder,
          input.themeId,
          JSON.stringify(input.formats),
          input.durationSec,
          input.tone,
          JSON.stringify({ captions: true }),
          now,
          now,
        );
    });

    const created = this.getById(id);
    if (!created) {
      throw new AppError('DB_ERROR');
    }
    return created;
  }

  delete(id: string, hard = false): boolean {
    const existing = this.getById(id);
    if (!existing) return false;

    if (hard) {
      withTransaction(this.db, () => {
        this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
      });
      try {
        rmSync(existing.folder, { recursive: true, force: true });
      } catch {
        // Folder removal best effort
      }
      return true;
    }

    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare('UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ?')
        .run(now, now, id);
    });
    return true;
  }

  /** Cập nhật thông tin khai báo ban đầu (giữ nguyên slug/thư mục). */
  updateDetails(id: string, input: ProjectCreateParsed): ProjectSummary {
    if (!this.getById(id)) {
      throw new AppError('INPUT_EMPTY', { projectId: id });
    }
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `UPDATE projects SET name = ?, language = ?, theme_id = ?, formats_json = ?,
             duration_sec = ?, tone = ?, updated_at = ? WHERE id = ?`,
        )
        .run(
          input.name,
          input.language,
          input.themeId,
          JSON.stringify(input.formats),
          input.durationSec,
          input.tone,
          now,
          id,
        );
    });
    const updated = this.getById(id);
    if (!updated) throw new AppError('DB_ERROR');
    return updated;
  }

  updateState(id: string, status: ProjectSummary['status'], currentNode?: NodeId | null): void {
    const now = Date.now();
    withTransaction(this.db, () => {
      if (currentNode !== undefined) {
        this.db
          .prepare('UPDATE projects SET status = ?, current_node = ?, updated_at = ? WHERE id = ?')
          .run(status, currentNode, now, id);
      } else {
        this.db
          .prepare('UPDATE projects SET status = ?, updated_at = ? WHERE id = ?')
          .run(status, now, id);
      }
    });
  }
}

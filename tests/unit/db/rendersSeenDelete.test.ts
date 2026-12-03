import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { openAppDatabase } from '../../../src/main/db/client';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { RendersRepo } from '../../../src/main/db/repos/rendersRepo';
import { createPhase5Handlers } from '../../../src/main/ipc/phase5Handlers';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'vitest-renders-seen');

describe('Render list: nhãn Mới + xoá video', () => {
  afterEach(() => rmSync(TMP_ROOT, { recursive: true, force: true }));

  it('video mới có seenAt = null, đánh dấu đã xem, và xoá cả file lẫn bản ghi', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(':memory:');
    const project = new ProjectsRepo(db).create(
      {
        name: 'Video test',
        language: 'vi',
        formats: ['9:16'],
        durationSec: 15,
        tone: 'friendly',
        themeId: 'clean-blue',
      },
      TMP_ROOT,
    );
    const rendersDir = path.join(project.folder, 'renders');
    mkdirSync(rendersDir, { recursive: true });
    writeFileSync(path.join(rendersDir, 'v1.mp4'), 'fake');

    const repo = new RendersRepo(db);
    const saved = repo.save({
      projectId: project.id,
      format: '9:16',
      scriptVersion: 1,
      storyboardVersion: 1,
      relPath: 'renders/v1.mp4',
      engine: 'test',
    });
    expect(saved.seenAt).toBeNull();
    expect(repo.listForProject(project.id)[0]?.seenAt).toBeNull();

    const h = createPhase5Handlers({ db, logger: pino({ level: 'silent' }), getWindow: () => null });

    const seen = await h.renderMarkSeen({ projectId: project.id, renderId: saved.id });
    expect(seen.ok).toBe(true);
    expect(repo.getById(saved.id)?.seenAt).toBeGreaterThan(0);

    // Không cho xoá video của dự án khác.
    const wrong = await h.renderDelete({ projectId: 'other', renderId: saved.id });
    expect(wrong.ok).toBe(false);

    const del = await h.renderDelete({ projectId: project.id, renderId: saved.id });
    expect(del.ok).toBe(true);
    expect(repo.getById(saved.id)).toBeNull();
    expect(existsSync(path.join(rendersDir, 'v1.mp4'))).toBe(false);
    db.close();
  });
});

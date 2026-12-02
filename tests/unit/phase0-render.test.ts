import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Script, Storyboard } from '@shared/schemas';
import { composeProjectHtml, OUTRO_TAIL_SEC } from '../../src/main/render/composeHtml';
import { buildPhase0SpikeRequest } from '../../src/main/render/spikeFixture';

describe('Phase 0 Spike Compose & Schemas', () => {
  it('validates spike script & storyboard with Zod and composes offline HTML in Vietnamese path', async () => {
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-Nguyễn Văn A', 'Dự án 1');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });

    try {
      const req = buildPhase0SpikeRequest(tmpRoot);
      expect(() => Script.parse(req.script)).not.toThrow();
      expect(() => Storyboard.parse(req.storyboard)).not.toThrow();

      const composed = await composeProjectHtml(req);
      expect(composed.width).toBe(1080);
      expect(composed.height).toBe(1920);
      // 15s lời thoại + nhịp kết ngắn (không còn kéo dài theo estimatedSec).
      expect(composed.durationSec).toBeCloseTo(15 + OUTRO_TAIL_SEC, 2);
      expect(existsSync(composed.indexHtmlPath)).toBe(true);
      expect(existsSync(composed.audioPath)).toBe(true);
      expect(existsSync(path.join(composed.dir, 'fonts', 'BeVietnamPro-Bold.ttf'))).toBe(true);

      const html = readFileSync(composed.indexHtmlPath, 'utf8');
      expect(html).not.toMatch(/https?:\/\//i);
      const captions = JSON.parse(
        readFileSync(path.join(composed.dir, 'captions.json'), 'utf8'),
      ) as { words: Array<{ word: string; startMs: number; endMs: number }> };
      expect(captions.words.length).toBeGreaterThan(20);
      expect(captions.words.some((w) => w.word.includes('Đừng'))).toBe(true);
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

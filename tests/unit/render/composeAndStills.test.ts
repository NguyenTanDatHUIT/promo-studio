import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '@shared/schemas';
import { composeProjectHtml } from '../../../src/main/render/composeHtml';
import { generateMockSpeechWav } from '../../../src/main/render/mockAudio';
import { PlaywrightFfmpegEngine } from '../../../src/main/render/playwrightFfmpegEngine';
import { captureSceneStills } from '../../../src/main/render/stills';

describe('Phase 3 Compose, Themes, Brand Overrides & Stills', () => {
  it('composes a multi-scene 16:9 project with all 6 OFL fonts, theme vars, and captures a still', async () => {
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-phase3-compose');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });

    try {
      const audioPath = path.join(tmpRoot, 'mix.wav');
      generateMockSpeechWav(audioPath, 6, [
        { word: 'Chào', startMs: 200, endMs: 700 },
        { word: 'mừng', startMs: 750, endMs: 1400 },
      ]);

      const composed = await composeProjectHtml({
        workDir: tmpRoot,
        includeSampleAssets: true,
        format: '16:9',
        storyboard: {
          schemaVersion: SCHEMA_VERSION,
          projectId: 'p3-test',
          scriptVersion: 1,
          themeId: 'midnight-gold',
          formats: ['16:9'],
          scenes: [
            {
              id: 'sc-hook',
              sceneType: 'HookTitle',
              lineIds: ['l1'],
              props: {
                kicker: 'Phường Phước Hưng',
                headline: 'Nguyễn Thị Thương chọn lọc sạch',
                emphasisWords: ['sạch'],
                assetId: 'hero-bg',
              },
              assetIds: [],
              transitionIn: 'fade',
            },
            {
              id: 'sc-stat',
              sceneType: 'StatCounter',
              lineIds: ['l2'],
              props: {
                value: 12500,
                suffix: '+',
                label: 'Gia đình tin dùng mỗi năm',
                from: 0,
              },
              assetIds: [],
              transitionIn: 'slide',
            },
            {
              id: 'sc-cta',
              sceneType: 'CtaEndcard',
              lineIds: ['l3'],
              props: {
                headline: 'Đặt lịch tư vấn ngay hôm nay',
                ctaText: 'Đăng ký ngay',
                contact: 'promostudio.vn • 0909 123 456',
              },
              assetIds: [],
              transitionIn: 'zoom',
            },
          ],
        },
        script: {
          schemaVersion: SCHEMA_VERSION,
          projectId: 'p3-test',
          language: 'vi',
          version: 1,
          status: 'approved',
          approvedVersion: 1,
          lines: [
            { id: 'l1', beat: 'hook', text: 'Chào mừng bạn', tags: [] },
            { id: 'l2', beat: 'proof', text: 'Hơn mười hai nghìn gia đình', tags: [] },
            { id: 'l3', beat: 'cta', text: 'Đăng ký ngay hôm nay', tags: [] },
          ],
          estimatedSec: 6,
        },
        theme: {
          id: 'midnight-gold',
          name: 'Midnight Gold',
          primary: '#F59E0B',
          secondary: '#38BDF8',
          accent: '#FBBF24',
          background: '#0B0F1A',
          surface: '#131A2B',
          text: '#F8FAFC',
          textMuted: '#CBD5E1',
        },
        brand: {
          primary: '#F59E0B',
          secondary: '#38BDF8',
          accent: '#FBBF24',
          fontHeading: 'Montserrat',
          fontBody: 'Be Vietnam Pro',
        },
        voice: {
          mixedAudioPath: audioPath,
          perLine: {
            l1: {
              audioPath,
              startMs: 0,
              endMs: 2000,
              words: [{ word: 'Chào', startMs: 200, endMs: 900 }],
            },
            l2: {
              audioPath,
              startMs: 2000,
              endMs: 4000,
              words: [{ word: 'Hơn', startMs: 2200, endMs: 2900 }],
            },
            l3: {
              audioPath,
              startMs: 4000,
              endMs: 6000,
              words: [{ word: 'Đăng', startMs: 4200, endMs: 4900 }],
            },
          },
        },
        assets: [],
        captions: { enabled: true, style: 'karaoke-pill' },
        lang: 'vi',
        fps: 30,
      });

      expect(composed.width).toBe(1920);
      expect(composed.height).toBe(1080);

      const fontsCss = readFileSync(path.join(composed.dir, 'styles', 'fonts.css'), 'utf8');
      for (const family of ['Be Vietnam Pro', 'Inter', 'Montserrat', 'Lexend', 'Nunito', 'Noto Sans']) {
        expect(fontsCss).toContain(`font-family: '${family}'`);
      }

      const themeCss = readFileSync(path.join(composed.dir, 'styles', 'theme.css'), 'utf8');
      expect(themeCss).toContain("--f-heading: 'Montserrat'");
      expect(themeCss).toContain('--c-bg: #0B0F1A');

      const html = readFileSync(composed.indexHtmlPath, 'utf8');
      expect(html).toContain('class="format-16x9"');
      expect(html).toContain('data-scene-id="sc-hook"');
      expect(html).toContain('data-scene-id="sc-stat"');
      expect(html).toContain('data-scene-id="sc-cta"');
      expect(html).not.toMatch(/https?:\/\//i);

      const engine = new PlaywrightFfmpegEngine();
      const stills = await captureSceneStills(
        engine,
        composed,
        [{ sceneId: 'sc-stat', tSec: 3.1 }],
        tmpRoot,
      );
      expect(stills).toHaveLength(1);
      expect(existsSync(stills[0]!.path)).toBe(true);
      expect(statSync(stills[0]!.path).size).toBeGreaterThan(5000);
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

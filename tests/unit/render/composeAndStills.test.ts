import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '@shared/schemas';
import { composeProjectHtml } from '../../../src/main/render/composeHtml';
import { generateMockSpeechWav } from '../../../src/main/render/mockAudio';
import { PlaywrightFfmpegEngine } from '../../../src/main/render/playwrightFfmpegEngine';
import { captureSceneStills, measureProductImagesOnPage } from '../../../src/main/render/stills';
import { getChromiumHeadlessPath } from '../../../src/main/util/paths';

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

  it('measures [data-product-img] DOM area ratio relative to frame size in stills.ts', async () => {
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-stills-product-area');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });

    try {
      const htmlPath = path.join(tmpRoot, 'stage.html');
      // 1x1 valid PNG data URI
      const tinyPng =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z2d0AAAAASUVORK5CYII=';
      writeFileSync(
        htmlPath,
        `<!doctype html><html><body style="margin:0;width:1080px;height:1920px;position:relative;">
          <section data-scene="ProductHero" data-scene-id="sc2" style="width:1080px;height:1920px;position:relative;">
            <img data-product-img="true" data-asset="prod-1" src="${tinyPng}" style="position:absolute;left:108px;top:192px;width:540px;height:960px;display:block;" />
          </section>
          <section data-scene="HookTitle" data-scene-id="sc1" style="display:none;">
            <img data-product-img="true" data-asset="prod-hidden" src="${tinyPng}" style="width:400px;height:400px;" />
          </section>
        </body></html>`,
        'utf8',
      );

      const browser = await chromium.launch({
        executablePath: getChromiumHeadlessPath(),
        headless: true,
        args: ['--no-sandbox'],
      });
      try {
        const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
        await page.goto(`file://${htmlPath.replace(/\\/g, '/')}`, { waitUntil: 'load' });

        const metrics = await measureProductImagesOnPage(page, 1080, 1920);
        // 540 * 960 / (1080 * 1920) = 0.25 exactly; hidden sc1 image must be ignored
        expect(metrics.productAreaRatio).toBeCloseTo(0.25, 4);
        expect(metrics.productImages).toHaveLength(1);
        expect(metrics.productImages[0]).toMatchObject({
          sceneId: 'sc2',
          assetId: 'prod-1',
          width: 540,
          height: 960,
          areaRatio: 0.25,
          naturalWidth: 1,
          naturalHeight: 1,
        });
      } finally {
        await browser.close();
      }
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

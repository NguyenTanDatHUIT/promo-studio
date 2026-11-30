import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { afterAll, describe, expect, it } from 'vitest';
import { contrastRatio } from '../../../src/main/ingest/brandKit';
import { loadAllThemes, resolveThemeWithBrand } from '../../../src/main/render/themeResolver';
import { getChromiumHeadlessPath, getFontsDir } from '../../../src/main/util/paths';

const VN_ALL_DIACRITICS =
  'ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵĂÂĐÊÔƠƯÀẢÃÁẠẰẲẴẮẶẦẨẪẤẬÈẺẼÉẸỀỂỄẾỆÌỈĨÍỊÒỎÕÓỌỒỔỖỐỘỜỞỠỚỢÙỦŨÚỤỪỬỮỨỰỲỶỸÝỴ';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-fonts');

describe('Phase 3 Fonts, Themes & BrandKit Contrast', () => {
  afterAll(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('has all 6 OFL Vietnamese font families and OFL.txt files', () => {
    const fontsDir = getFontsDir();
    const expected = [
      ['be-vietnam-pro', 'BeVietnamPro-Bold.ttf'],
      ['inter', 'Inter-Variable.ttf'],
      ['montserrat', 'Montserrat-Variable.ttf'],
      ['lexend', 'Lexend-Variable.ttf'],
      ['nunito', 'Nunito-Variable.ttf'],
      ['noto-sans', 'NotoSans-Variable.ttf'],
    ];
    for (const [dir, file] of expected) {
      expect(existsSync(path.join(fontsDir, dir!, 'OFL.txt'))).toBe(true);
      expect(existsSync(path.join(fontsDir, dir!, file!))).toBe(true);
    }
  });

  it('renders every Vietnamese diacritic glyph across all 6 bundled fonts without fallback tofu', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const fontsDir = getFontsDir();
    const fontSpecs = [
      { family: 'Be Vietnam Pro', file: path.join(fontsDir, 'be-vietnam-pro', 'BeVietnamPro-Bold.ttf'), weight: '700' },
      { family: 'Inter', file: path.join(fontsDir, 'inter', 'Inter-Variable.ttf'), weight: '500' },
      { family: 'Montserrat', file: path.join(fontsDir, 'montserrat', 'Montserrat-Variable.ttf'), weight: '700' },
      { family: 'Lexend', file: path.join(fontsDir, 'lexend', 'Lexend-Variable.ttf'), weight: '700' },
      { family: 'Nunito', file: path.join(fontsDir, 'nunito', 'Nunito-Variable.ttf'), weight: '600' },
      { family: 'Noto Sans', file: path.join(fontsDir, 'noto-sans', 'NotoSans-Variable.ttf'), weight: '500' },
    ];

    const css = fontSpecs
      .map(
        (f) => `@font-face {
  font-family: '${f.family}';
  src: url('${pathToFileURL(f.file).href}') format('truetype');
  font-weight: 100 900;
}`,
      )
      .join('\n');

    const htmlPath = path.join(TMP_ROOT, 'glyph-check.html');
    writeFileSync(
      htmlPath,
      `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body><canvas id="c" width="200" height="200"></canvas></body></html>`,
      'utf8',
    );

    const browser = await chromium.launch({
      executablePath: getChromiumHeadlessPath(),
      headless: true,
      args: ['--no-sandbox'],
    });
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
      const results = await page.evaluate(
        async ({ specs, chars }) => {
          await document.fonts.ready;
          const canvas = document.getElementById('c') as HTMLCanvasElement;
          const ctx = canvas.getContext('2d')!;
          const out: Array<{ family: string; loaded: boolean; emptyGlyphs: string[] }> = [];
          for (const spec of specs) {
            await document.fonts.load(`${spec.weight} 48px "${spec.family}"`);
            const loaded = document.fonts.check(`${spec.weight} 48px "${spec.family}"`);
            ctx.font = `${spec.weight} 48px "${spec.family}"`;
            const emptyGlyphs: string[] = [];
            for (const ch of Array.from(chars)) {
              const m = ctx.measureText(ch);
              if (m.width <= 0) emptyGlyphs.push(ch);
            }
            out.push({ family: spec.family, loaded, emptyGlyphs });
          }
          return out;
        },
        { specs: fontSpecs, chars: VN_ALL_DIACRITICS },
      );

      for (const res of results) {
        expect(res.loaded).toBe(true);
        expect(res.emptyGlyphs).toEqual([]);
      }
    } finally {
      await browser.close();
    }
  }, 30000);

  it('validates all 6 themes and adjusts low-contrast brand overrides without flipping theme bg', () => {
    const themes = loadAllThemes();
    expect(themes.length).toBe(6);

    const darkTheme = themes.find((t) => t.id === 'midnight-gold')!;
    const resolved = resolveThemeWithBrand(darkTheme, {
      primary: '#1E293B',
      secondary: '#0F172A',
      accent: '#334155',
    });

    expect(resolved.vars['--c-bg']).toBe(darkTheme.vars['--c-bg']);
    expect(contrastRatio(resolved.vars['--c-primary'], resolved.vars['--c-bg'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(resolved.vars['--c-on-primary'], resolved.vars['--c-primary'])).toBeGreaterThanOrEqual(4.5);
    expect(resolved.warnings.length).toBeGreaterThan(0);
    expect(readFileSync(path.resolve(process.cwd(), 'assets', 'ATTRIBUTION.md'), 'utf8')).toContain('Lucide Icons');
  });
});

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { SCHEMA_VERSION, SceneTypeId, type AspectRatio } from '@shared/schemas';
import {
  buildFontsCss,
  buildThemeCss,
  composeProjectHtml,
  copyBundledFonts,
} from '../src/main/render/composeHtml';
import { startComposeStaticServer } from '../src/main/render/localStaticServer';
import { generateMockSpeechWav } from '../src/main/render/mockAudio';
import { inspectComposedDom, assertPageAssetsLoaded, type TextViolation } from '../src/main/render/stills';
import { loadAllThemes, type VideoTheme } from '../src/main/render/themeResolver';
import { getChromiumHeadlessPath, getScenesDir } from '../src/main/util/paths';

type SampleKey = 'vi' | 'en' | 'stressVi';

interface GalleryFailure {
  sceneType: string;
  format: AspectRatio;
  themeId: string;
  sampleKey: SampleKey;
  fontsOk: boolean;
  violations: TextViolation[];
  error?: string;
}

const SAMPLE_KEYS: SampleKey[] = ['vi', 'en', 'stressVi'];
const FORMATS: AspectRatio[] = ['9:16', '16:9'];

function collectSampleAssetMap(sharedSamplesDir: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!existsSync(sharedSamplesDir)) return map;
  for (const file of readdirSync(sharedSamplesDir)) {
    const ext = path.extname(file);
    const stem = path.basename(file, ext);
    const rel = `./scenes/_shared/samples/${file}`;
    map[stem] = rel;
    map[file] = rel;
  }
  return map;
}

function escapeJson(data: unknown): string {
  return JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

function buildCaseHtml(params: {
  sceneType: string;
  format: AspectRatio;
  theme: VideoTheme;
  sampleKey: SampleKey;
  props: Record<string, unknown>;
  assets: Record<string, string>;
  templateHtml: string;
  durationSec: number;
}): string {
  const { sceneType, format, theme, sampleKey, props, assets, templateHtml, durationSec } = params;
  const formatSlug = format.replace(':', 'x');
  const width = format === '16:9' ? 1920 : 1080;
  const lang = sampleKey === 'en' ? 'en' : 'vi';
  const stageClass = format === '16:9' ? 'format-16x9' : 'format-9x16';

  const sectionHtml = `<div class="scene-host" data-scene-id="gallery-scene" data-start="0" data-duration="${durationSec.toFixed(3)}">\n      ${templateHtml.trim()}\n    </div>`;

  const sampleCaptions =
    lang === 'en'
      ? [
          { word: 'Discover', startMs: 200, endMs: 800 },
          { word: 'trusted', startMs: 820, endMs: 1600 },
          { word: 'results', startMs: 1620, endMs: 2400 },
          { word: 'today.', startMs: 2420, endMs: 3200 },
        ]
      : [
          { word: 'Giải', startMs: 200, endMs: 800 },
          { word: 'pháp', startMs: 820, endMs: 1500 },
          { word: 'chuẩn', startMs: 1520, endMs: 2200 },
          { word: 'dấu', startMs: 2220, endMs: 2900 },
          { word: 'Việt.', startMs: 2920, endMs: 3600 },
        ];

  const payload = escapeJson({
    sceneType,
    format,
    lang,
    durationSec,
    props,
    assets,
    theme: { id: theme.id, vars: theme.vars, caption: theme.caption },
    words: sampleCaptions,
  });

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${width}, initial-scale=1.0" />
  <title>${sceneType} (${format} / ${theme.id} / ${sampleKey})</title>
  <link rel="stylesheet" href="./styles/fonts.css" />
  <link rel="stylesheet" href="./styles/theme-${theme.id}-${formatSlug}.css" />
  <link rel="stylesheet" href="./scenes/_shared/base.css" />
  <link rel="stylesheet" href="./scenes/_shared/karaoke-caption.css" />
  <link rel="stylesheet" href="./scenes/${sceneType}/style.css" />
  <style>
    .scene-host { position: absolute; inset: 0; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div id="stage" class="${stageClass}">
    <div class="stage-ambient-glow"></div>
    ${sectionHtml}
    <div class="karaoke-zone"></div>
  </div>
  <script id="gallery-data" type="application/json">${payload}</script>
  <script type="module">
    import { createTimeline } from './scenes/_shared/timeline.js';
    import { createKaraokeCaption } from './scenes/_shared/karaoke-caption.js';
    import { build } from './scenes/${sceneType}/timeline.js';

    const data = JSON.parse(document.getElementById('gallery-data').textContent || '{}');
    const rootEl = document.querySelector('[data-scene-id="gallery-scene"]');
    const tl = createTimeline(data.durationSec);
    const ctx = {
      rootEl,
      props: data.props,
      duration: data.durationSec,
      lineTimings: [],
      format: data.format,
      lang: data.lang,
      theme: data.theme,
      assets: data.assets,
      transitionIn: 'fade',
      audio: { durationSec: data.durationSec },
    };
    build(tl, ctx);
    const captionCtrl = createKaraokeCaption(document.querySelector('.karaoke-zone'), data.words, {
      maxWordsVisible: 6,
    });

    window.__seek = function (tSec) {
      tl.seek(tSec, ctx);
      captionCtrl.seek(tSec);
    };

    window.__waitReady = async function () {
      const rootStyle = getComputedStyle(document.documentElement);
      const hFont = rootStyle.getPropertyValue('--f-heading').trim();
      const bFont = rootStyle.getPropertyValue('--f-body').trim();
      await Promise.allSettled([
        hFont ? document.fonts.load('700 48px ' + hFont) : Promise.resolve(),
        bFont ? document.fonts.load('400 32px ' + bFont) : Promise.resolve(),
      ]);
      await document.fonts.ready;
      const imgs = Array.from(document.querySelectorAll('img')).filter((img) =>
        Boolean(img.getAttribute('src')),
      );
      await Promise.allSettled(
        imgs.map((img) => (typeof img.decode === 'function' ? img.decode() : Promise.resolve())),
      );
    };

    window.__seek(data.durationSec * 0.55);
  </script>
</body>
</html>
`;
}

async function verifyFullStoryboardCompose(
  scenes: string[],
  runtimeTmp: string,
  sampleAssetsMap: Record<string, string>,
): Promise<void> {
  const composeRoot = path.join(runtimeTmp, 'compose-smoke');
  mkdirSync(composeRoot, { recursive: true });
  const totalMockSec = Math.max(36, scenes.length * 3);
  const wavPath = path.join(composeRoot, `mock-${totalMockSec}s.wav`);
  generateMockSpeechWav(wavPath, totalMockSec, [{ word: 'Test', startMs: 100, endMs: 600 }]);

  const sharedSamples = path.join(getScenesDir(), '_shared', 'samples');
  const firstSamplePath = existsSync(path.join(sharedSamples, 'hero-bg.png'))
    ? path.join(sharedSamples, 'hero-bg.png')
    : '';

  const lines = scenes.map((sceneType, idx) => ({
    id: `line-${idx + 1}`,
    beat: (idx === 0 ? 'hook' : idx === scenes.length - 1 ? 'cta' : 'features') as
      | 'hook'
      | 'features'
      | 'cta',
    text: `Cảnh ${sceneType} kiểm tra bố cục chữ Việt`,
    tags: [],
  }));

  const storyboardScenes = scenes.map((sceneType, idx) => {
    const sampleRaw = JSON.parse(
      readFileSync(path.join(getScenesDir(), sceneType, 'sample.json'), 'utf8'),
    ) as { vi: Record<string, unknown> };
    return {
      id: `s-${idx + 1}`,
      sceneType: sceneType as (typeof SceneTypeId.options)[number],
      lineIds: [`line-${idx + 1}`],
      props: sampleRaw.vi,
      assetIds: [],
      transitionIn: 'fade' as const,
    };
  });

  const perLine = Object.fromEntries(
    lines.map((line, idx) => [
      line.id,
      {
        audioPath: wavPath,
        startMs: idx * 3000,
        endMs: (idx + 1) * 3000,
        words: [{ word: sceneWords(line.text), startMs: idx * 3000 + 200, endMs: idx * 3000 + 800 }],
      },
    ]),
  );

  for (const format of FORMATS) {
    const composed = await composeProjectHtml({
      workDir: composeRoot,
      includeSampleAssets: true,
      storyboard: {
        schemaVersion: SCHEMA_VERSION,
        projectId: 'gallery-smoke',
        scriptVersion: 1,
        themeId: 'clean-blue',
        formats: [format],
        scenes: storyboardScenes,
      },
      script: {
        schemaVersion: SCHEMA_VERSION,
        projectId: 'gallery-smoke',
        language: 'vi',
        version: 1,
        status: 'approved',
        approvedVersion: 1,
        lines,
        estimatedSec: totalMockSec,
      },
      theme: {
        id: 'clean-blue',
        name: 'Clean Blue',
        primary: '#2563EB',
        secondary: '#0EA5E9',
        accent: '#F59E0B',
        background: '#F8FAFC',
        surface: '#FFFFFF',
        text: '#0F172A',
        textMuted: '#475569',
      },
      brand: {
        primary: '#2563EB',
        secondary: '#0EA5E9',
        accent: '#F59E0B',
      },
      voice: { perLine, mixedAudioPath: wavPath },
      assets: firstSamplePath
        ? [{ id: 'hero-bg', kind: 'stock', path: firstSamplePath }]
        : Object.keys(sampleAssetsMap).length > 0
          ? []
          : [],
      captions: { enabled: true, style: 'karaoke-pill' },
      lang: 'vi',
      fps: 30,
      format,
    });
    if (!existsSync(composed.indexHtmlPath)) {
      throw new Error(`composeProjectHtml smoke failed to emit index.html for ${format}`);
    }
  }
}

function sceneWords(text: string): string {
  return text.split(/\s+/)[0] ?? 'Test';
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  const scenesDir = getScenesDir();
  const scenes = [...SceneTypeId.options];
  const themes = loadAllThemes();

  const runtimeDir = path.resolve(process.cwd(), 'tmp', 'gallery-runtime');
  const outGalleryDir = path.resolve(process.cwd(), 'tests', 'gallery');
  rmSync(runtimeDir, { recursive: true, force: true });
  rmSync(outGalleryDir, { recursive: true, force: true });

  mkdirSync(path.join(runtimeDir, 'styles'), { recursive: true });
  mkdirSync(path.join(runtimeDir, 'fonts'), { recursive: true });
  mkdirSync(path.join(runtimeDir, 'scenes'), { recursive: true });
  mkdirSync(outGalleryDir, { recursive: true });

  copyBundledFonts(path.join(runtimeDir, 'fonts'));
  writeFileSync(path.join(runtimeDir, 'styles', 'fonts.css'), buildFontsCss(), 'utf8');
  cpSync(scenesDir, path.join(runtimeDir, 'scenes'), { recursive: true });

  for (const theme of themes) {
    for (const format of FORMATS) {
      const width = format === '16:9' ? 1920 : 1080;
      const height = format === '16:9' ? 1080 : 1920;
      const formatSlug = format.replace(':', 'x');
      writeFileSync(
        path.join(runtimeDir, 'styles', `theme-${theme.id}-${formatSlug}.css`),
        buildThemeCss(theme.vars, theme, format, width, height),
        'utf8',
      );
    }
  }

  const sampleAssetMap = collectSampleAssetMap(path.join(scenesDir, '_shared', 'samples'));
  await verifyFullStoryboardCompose(scenes, runtimeDir, sampleAssetMap);

  const server = await startComposeStaticServer(runtimeDir);
  const browser = await chromium.launch({
    executablePath: getChromiumHeadlessPath(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });

  const blockedRequests: string[] = [];
  const failures: GalleryFailure[] = [];
  let totalChecked = 0;

  try {
    for (const format of FORMATS) {
      const width = format === '16:9' ? 1920 : 1080;
      const height = format === '16:9' ? 1080 : 1920;
      const formatSlug = format.replace(':', 'x');

      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith(server.origin) || url.startsWith('data:') || url === 'about:blank') {
          return route.continue();
        }
        blockedRequests.push(url);
        return route.abort();
      });

      for (const sceneType of scenes) {
        const tplPath = path.join(scenesDir, sceneType, 'template.html');
        const samplePath = path.join(scenesDir, sceneType, 'sample.json');
        const templateHtml = readFileSync(tplPath, 'utf8');
        const sampleData = JSON.parse(readFileSync(samplePath, 'utf8')) as Record<
          SampleKey,
          Record<string, unknown>
        >;
        const outSceneDir = path.join(outGalleryDir, sceneType, formatSlug);
        mkdirSync(outSceneDir, { recursive: true });

        for (const theme of themes) {
          for (const sampleKey of SAMPLE_KEYS) {
            totalChecked += 1;
            const durationSec = 4;
            const caseName = `case-${sceneType}-${formatSlug}-${theme.id}-${sampleKey}.html`;
            const html = buildCaseHtml({
              sceneType,
              format,
              theme,
              sampleKey,
              props: sampleData[sampleKey],
              assets: sampleAssetMap,
              templateHtml,
              durationSec,
            });
            writeFileSync(path.join(runtimeDir, caseName), html, 'utf8');

            try {
              await page.goto(`${server.origin}/${caseName}`, { waitUntil: 'load' });
              await page.evaluate(async () => {
                const w = window as unknown as {
                  __waitReady?: () => Promise<void>;
                  __seek?: (t: number) => void;
                };
                if (w.__waitReady) await w.__waitReady();
                w.__seek?.(2.2);
              });

              await assertPageAssetsLoaded(page, { checkAllImgs: true });
              const inspection = await inspectComposedDom(page, format, theme.vars['--c-bg']);
              const pngPath = path.join(outSceneDir, `${theme.id}-${sampleKey}.png`);
              await page.screenshot({ path: pngPath, type: 'png', animations: 'allow' });

              const fontsOk = inspection.fontsCheckHeading && inspection.fontsCheckBody;
              if (!fontsOk || inspection.violations.length > 0 || inspection.checkedElements === 0) {
                failures.push({
                  sceneType,
                  format,
                  themeId: theme.id,
                  sampleKey,
                  fontsOk,
                  violations: inspection.violations,
                  error:
                    inspection.checkedElements === 0
                      ? 'No visible text elements inspected'
                      : undefined,
                });
              }
            } catch (err) {
              failures.push({
                sceneType,
                format,
                themeId: theme.id,
                sampleKey,
                fontsOk: false,
                violations: [],
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
        }
      }

      await context.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }

  const grouped: Record<string, { count: number; sample: GalleryFailure }> = {};
  for (const f of failures) {
    const key =
      f.error ??
      (f.violations[0]
        ? `${f.sceneType}|${f.format}|${f.violations[0].kind}|${f.violations[0].selector}`
        : `${f.sceneType}|${f.format}|fonts:${f.fontsOk}`);
    if (!grouped[key]) {
      grouped[key] = { count: 0, sample: f };
    }
    grouped[key].count += 1;
  }

  const elapsedMs = Date.now() - startedAt;
  const summary = {
    ok: failures.length === 0 && blockedRequests.length === 0,
    totalChecked,
    passed: totalChecked - failures.length,
    failed: failures.length,
    blockedRequestsCount: blockedRequests.length,
    elapsedMs,
    outputDir: outGalleryDir,
    groupedFailures: grouped,
  };

  writeFileSync(path.join(outGalleryDir, 'index.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(JSON.stringify(summary, null, 2));

  if (!summary.ok) {
    process.exit(1);
  }
}

void main();

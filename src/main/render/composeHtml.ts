import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type { AspectRatio, StoryboardScene } from '@shared/schemas';
import { AppError } from '../../shared/errors';
import { getFontsDir, getScenesDir, resolveProjectPath } from '../util/paths';
import type { ComposeRequest, ComposedProject, WordTiming } from './RenderEngine';
import { loadThemeById, resolveThemeWithBrand, type VideoTheme } from './themeResolver';

export interface ScheduledLineTiming {
  lineId: string;
  index: number;
  startSec: number;
  endSec: number;
}

interface ScheduledScene {
  id: string;
  sceneType: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  lineTimings: ScheduledLineTiming[];
  props: Record<string, unknown>;
  assetIds: string[];
  transitionIn: string;
}

const FONT_DEFINITIONS: ReadonlyArray<{
  family: string;
  relPath: string;
  weight: string;
}> = [
  { family: 'Be Vietnam Pro', relPath: 'be-vietnam-pro/BeVietnamPro-Regular.ttf', weight: '400' },
  { family: 'Be Vietnam Pro', relPath: 'be-vietnam-pro/BeVietnamPro-SemiBold.ttf', weight: '600' },
  { family: 'Be Vietnam Pro', relPath: 'be-vietnam-pro/BeVietnamPro-Bold.ttf', weight: '700' },
  { family: 'Be Vietnam Pro', relPath: 'be-vietnam-pro/BeVietnamPro-ExtraBold.ttf', weight: '800' },
  { family: 'Inter', relPath: 'inter/Inter-Variable.ttf', weight: '100 900' },
  { family: 'Montserrat', relPath: 'montserrat/Montserrat-Variable.ttf', weight: '100 900' },
  { family: 'Lexend', relPath: 'lexend/Lexend-Variable.ttf', weight: '100 900' },
  { family: 'Nunito', relPath: 'nunito/Nunito-Variable.ttf', weight: '100 900' },
  { family: 'Noto Sans', relPath: 'noto-sans/NotoSans-Variable.ttf', weight: '100 900' },
];

export function copyBundledFonts(targetFontsDir: string): void {
  const srcRoot = getFontsDir();
  mkdirSync(targetFontsDir, { recursive: true });

  for (const def of FONT_DEFINITIONS) {
    const src = path.join(srcRoot, def.relPath);
    if (!existsSync(src)) {
      throw new Error(`Bundled font file missing: ${src}`);
    }
    const dst = path.join(targetFontsDir, def.relPath);
    mkdirSync(path.dirname(dst), { recursive: true });
    copyFileSync(src, dst);
  }

  // Keep flat BeVietnamPro-Bold.ttf compatibility path for Phase 0 checks
  const legacySrc = path.join(srcRoot, 'be-vietnam-pro', 'BeVietnamPro-Bold.ttf');
  copyFileSync(legacySrc, path.join(targetFontsDir, 'BeVietnamPro-Bold.ttf'));
}

export function buildFontsCss(): string {
  return FONT_DEFINITIONS.map(
    (def) => `@font-face {
  font-family: '${def.family}';
  src: url('../fonts/${def.relPath}') format('truetype');
  font-weight: ${def.weight};
  font-style: normal;
  font-display: block;
}`,
  ).join('\n');
}

export function buildThemeCss(
  vars: VideoTheme['vars'],
  theme: VideoTheme,
  format: AspectRatio,
  width: number,
  height: number,
  quality: 'draft' | 'full' = 'full',
): string {
  const varLines = Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');
  const captionSize =
    format === '16:9' ? theme.caption.fontSize16x9 : theme.caption.fontSize9x16;
  const draftScaleCss =
    quality === 'draft'
      ? `\n#stage {\n  transform: scale(0.5);\n  transform-origin: top left;\n}\n`
      : '';

  const monoFallback =
    '--f-mono' in vars
      ? ''
      : "  --f-mono: 'Cascadia Mono', 'Consolas', 'Be Vietnam Pro', monospace;\n";

  return `:root {
${varLines}
${monoFallback}  --caption-font-size: ${captionSize}px;
  --caption-highlight: ${theme.caption.highlight};
}

html, body {
  width: ${width}px;
  height: ${height}px;
  overflow: hidden;
  margin: 0;
  padding: 0;
}
${draftScaleCss}`;
}

/** Nhịp kết sau câu thoại cuối (giây) để cảnh CTA không bị cắt đột ngột. */
export const OUTRO_TAIL_SEC = 1.2;

function collectCaptions(req: ComposeRequest): { words: WordTiming[]; durationSec: number } {
  const words: WordTiming[] = [];
  let maxEndMs = 0;

  for (const line of req.script.lines) {
    const timing = req.voice.perLine[line.id];
    if (!timing) continue;
    for (const w of timing.words) {
      words.push(w);
      if (w.endMs > maxEndMs) maxEndMs = w.endMs;
    }
    if (timing.endMs > maxEndMs) maxEndMs = timing.endMs;
  }

  words.sort((a, b) => a.startMs - b.startMs);
  // Khi đã có giọng đọc thật, thời lượng video = hết lời thoại + một nhịp kết ngắn.
  // Không dùng estimatedSec (ước tính) vì sẽ kéo dài video với đoạn cuối im lặng.
  const voiceEndSec = maxEndMs / 1000;
  const durationSec =
    voiceEndSec > 0 ? voiceEndSec + OUTRO_TAIL_SEC : req.script.estimatedSec;
  return { words, durationSec };
}

function hasAnyVoiceTiming(scene: StoryboardScene, req: ComposeRequest): boolean {
  return scene.lineIds.some((id) => Boolean(req.voice.perLine[id]));
}

function buildSceneLineTimings(
  scene: StoryboardScene,
  req: ComposeRequest,
  sceneStartSec: number,
  durationSec: number,
): ScheduledLineTiming[] {
  const lineTimings: ScheduledLineTiming[] = [];
  scene.lineIds.forEach((lineId, index) => {
    const timing = req.voice.perLine[lineId];
    if (!timing || timing.endMs <= timing.startMs) return;
    const rawStart = Math.max(0, timing.startMs / 1000 - sceneStartSec);
    const startSec = Number(Math.min(durationSec, rawStart).toFixed(4));
    const rawEnd = Math.min(
      durationSec,
      Math.max(startSec + 0.05, timing.endMs / 1000 - sceneStartSec),
    );
    const endSec = Number(Math.min(durationSec, rawEnd).toFixed(4));
    lineTimings.push({
      lineId,
      index,
      startSec,
      endSec,
    });
  });
  return lineTimings;
}

function scheduleScenes(req: ComposeRequest, totalDurationSec: number): ScheduledScene[] {
  const rawScenes = req.storyboard.scenes;
  const activeScenes = rawScenes.filter((scene, idx) => {
    if (idx === 0) return true;
    // Skip empty placeholder scenes that have neither voice timings nor props (e.g. Phase 0 spike fixture)
    return hasAnyVoiceTiming(scene, req) || Object.keys(scene.props).length > 0;
  });

  const timedBounds = activeScenes.map((scene) => {
    let minStartMs = Number.POSITIVE_INFINITY;
    let maxEndMs = Number.NEGATIVE_INFINITY;
    for (const lineId of scene.lineIds) {
      const timing = req.voice.perLine[lineId];
      if (!timing) continue;
      if (timing.startMs < minStartMs) minStartMs = timing.startMs;
      if (timing.endMs > maxEndMs) maxEndMs = timing.endMs;
    }
    return Number.isFinite(minStartMs) && Number.isFinite(maxEndMs) && maxEndMs > minStartMs
      ? { startSec: minStartMs / 1000, endSec: maxEndMs / 1000 }
      : null;
  });

  const allTimed = timedBounds.every((b) => b !== null);
  if (allTimed && activeScenes.length > 0) {
    return activeScenes.map((scene, idx) => {
      const bound = timedBounds[idx]!;
      const startSec = idx === 0 ? 0 : timedBounds[idx - 1]!.endSec;
      const endSec =
        idx === activeScenes.length - 1
          ? Math.max(totalDurationSec, bound.endSec)
          : bound.endSec;
      const durationSec = Math.max(0.1, endSec - startSec);
      return {
        id: scene.id,
        sceneType: scene.sceneType,
        startSec,
        endSec,
        durationSec,
        lineTimings: buildSceneLineTimings(scene, req, startSec, durationSec),
        props: scene.props,
        assetIds: scene.assetIds,
        transitionIn: scene.transitionIn ?? 'fade',
      };
    });
  }

  // Fallback equal/minSec proportional distribution for untimed previews / gallery scenes
  const weights = activeScenes.map((s) => Math.max(0.5, s.minSec ?? 3));
  const weightSum = weights.reduce((acc, w) => acc + w, 0) || 1;
  let cursor = 0;
  return activeScenes.map((scene, idx) => {
    const isLast = idx === activeScenes.length - 1;
    const dur = isLast
      ? Math.max(0.1, totalDurationSec - cursor)
      : (weights[idx]! / weightSum) * totalDurationSec;
    const startSec = cursor;
    const endSec = startSec + dur;
    cursor = endSec;
    return {
      id: scene.id,
      sceneType: scene.sceneType,
      startSec,
      endSec,
      durationSec: Math.max(0.1, dur),
      lineTimings: [],
      props: scene.props,
      assetIds: scene.assetIds,
      transitionIn: scene.transitionIn ?? 'fade',
    };
  });
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeJsonForScriptTag(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

const ASSET_PROP_KEYS = [
  'assetId',
  'logoAssetId',
  'beforeAssetId',
  'afterAssetId',
  'avatarAssetId',
  'qrAssetId',
  'productAssetId',
] as const;

function collectReferencedAssetIds(req: ComposeRequest): Set<string> {
  const referenced = new Set<string>();
  if (req.brand.logoAssetId) {
    referenced.add(req.brand.logoAssetId);
  }
  for (const scene of req.storyboard.scenes) {
    for (const id of scene.assetIds) {
      if (id) referenced.add(id);
    }
    for (const key of ASSET_PROP_KEYS) {
      const val = scene.props[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        referenced.add(val.trim());
      }
    }
    const multi = scene.props.productAssetIds;
    if (Array.isArray(multi)) {
      for (const item of multi) {
        if (typeof item === 'string' && item.trim().length > 0) {
          referenced.add(item.trim());
        }
      }
    }
  }
  return referenced;
}

function copyProjectAssets(
  req: ComposeRequest,
  composeAssetsDir: string,
  sharedSamplesDir: string,
): Record<string, string> {
  const assetsMap: Record<string, string> = {};

  if (req.includeSampleAssets === true && existsSync(sharedSamplesDir)) {
    for (const file of readdirSync(sharedSamplesDir)) {
      const ext = path.extname(file);
      const stem = path.basename(file, ext);
      const rel = `./scenes/_shared/samples/${file}`;
      assetsMap[stem] = rel;
      assetsMap[file] = rel;
      assetsMap[`scenes/_shared/samples/${file}`] = rel;
    }
  }

  mkdirSync(composeAssetsDir, { recursive: true });
  const referencedIds = collectReferencedAssetIds(req);

  req.assets.forEach((asset, idx) => {
    const srcPath = req.projectFolder
      ? resolveProjectPath(req.projectFolder, asset.path)
      : path.isAbsolute(asset.path)
        ? asset.path
        : resolveProjectPath(req.workDir, asset.path);

    if (!existsSync(srcPath)) {
      throw new AppError('ASSET_MISSING', { id: asset.id, path: asset.path });
    }

    const ext = path.extname(srcPath) || '.bin';
    const safeStem = asset.id.replace(/[^a-zA-Z0-9_-]+/g, '_');
    const destName = `${idx}_${safeStem}${ext}`;
    copyFileSync(srcPath, path.join(composeAssetsDir, destName));
    assetsMap[asset.id] = `./assets/${destName}`;
  });

  for (const refId of referencedIds) {
    if (!assetsMap[refId]) {
      const matched = req.assets.find((a) => a.id === refId);
      throw new AppError('ASSET_MISSING', {
        id: refId,
        path: matched?.path ?? refId,
      });
    }
  }

  if (req.brand.logoAssetId && assetsMap[req.brand.logoAssetId]) {
    assetsMap.logo = assetsMap[req.brand.logoAssetId]!;
  }

  return assetsMap;
}

function copyScenesAndCollectHtml(
  scheduled: ScheduledScene[],
  composeScenesDir: string,
): { uniqueSceneTypes: string[]; scenesHtml: string; styleLinks: string } {
  const srcScenesDir = getScenesDir();
  const sharedSrc = path.join(srcScenesDir, '_shared');
  if (!existsSync(sharedSrc)) {
    throw new Error(`Shared scenes runtime directory missing: ${sharedSrc}`);
  }
  cpSync(sharedSrc, path.join(composeScenesDir, '_shared'), { recursive: true });

  const uniqueSceneTypes: string[] = [];
  const seenTypes = new Set<string>();
  const sectionHtmlParts: string[] = [];

  for (const scene of scheduled) {
    const sceneSrcDir = path.join(srcScenesDir, scene.sceneType);
    const tplPath = path.join(sceneSrcDir, 'template.html');
    const stylePath = path.join(sceneSrcDir, 'style.css');
    const timelinePath = path.join(sceneSrcDir, 'timeline.js');

    if (!existsSync(tplPath) || !existsSync(stylePath) || !existsSync(timelinePath)) {
      throw new Error(`Incomplete scene directory for ${scene.sceneType}: ${sceneSrcDir}`);
    }

    if (!seenTypes.has(scene.sceneType)) {
      seenTypes.add(scene.sceneType);
      uniqueSceneTypes.push(scene.sceneType);
      const destSceneDir = path.join(composeScenesDir, scene.sceneType);
      mkdirSync(destSceneDir, { recursive: true });
      copyFileSync(tplPath, path.join(destSceneDir, 'template.html'));
      copyFileSync(stylePath, path.join(destSceneDir, 'style.css'));
      copyFileSync(timelinePath, path.join(destSceneDir, 'timeline.js'));
    }

    const rawTemplate = readFileSync(tplPath, 'utf8').trim();
    const wrapped = `<div class="scene-host" data-scene-id="${escapeHtmlAttr(scene.id)}" data-start="${scene.startSec.toFixed(3)}" data-duration="${scene.durationSec.toFixed(3)}">\n      ${rawTemplate}\n    </div>`;
    sectionHtmlParts.push(wrapped);
  }

  const styleLinks = uniqueSceneTypes
    .map((t) => `  <link rel="stylesheet" href="./scenes/${t}/style.css" />`)
    .join('\n');

  return {
    uniqueSceneTypes,
    scenesHtml: sectionHtmlParts.join('\n    '),
    styleLinks,
  };
}

function buildRuntimeTimelineModule(uniqueSceneTypes: string[]): string {
  const imports = uniqueSceneTypes
    .map((t, idx) => `import { build as buildScene_${idx} } from '../scenes/${t}/timeline.js';`)
    .join('\n');
  const registryEntries = uniqueSceneTypes
    .map((t, idx) => `  ${JSON.stringify(t)}: buildScene_${idx},`)
    .join('\n');

  return `import { createTimeline } from '../scenes/_shared/timeline.js';
import { createKaraokeCaption } from '../scenes/_shared/karaoke-caption.js';
${imports}

const BUILDERS = {
${registryEntries}
};

const rawData = document.getElementById('scene-data')?.textContent || '{}';
const payload = JSON.parse(rawData);

const sceneEntries = [];
for (const s of payload.scenes || []) {
  const rootEl = document.querySelector('[data-scene-id="' + CSS.escape(s.id) + '"]');
  const buildFn = BUILDERS[s.sceneType];
  if (!rootEl || !buildFn) continue;

  const tl = createTimeline(s.durationSec);
  const ctx = {
    rootEl,
    props: s.props || {},
    duration: s.durationSec,
    lineTimings: s.lineTimings || [],
    format: payload.format,
    lang: payload.lang,
    theme: payload.theme,
    assets: payload.assets || {},
    transitionIn: s.transitionIn || 'fade',
    audio: payload.audio || {},
  };
  buildFn(tl, ctx);
  tl.seek(0, ctx);
  rootEl.style.visibility = 'hidden';
  rootEl.style.pointerEvents = 'none';
  rootEl.style.zIndex = '0';
  sceneEntries.push({ meta: s, rootEl, tl, ctx });
}

const karaokeZone = document.querySelector('.karaoke-zone');
const captionCtrl =
  payload.captionsEnabled && karaokeZone
    ? createKaraokeCaption(karaokeZone, payload.words || [], { maxWordsVisible: 6 })
    : null;
if (!payload.captionsEnabled && karaokeZone) {
  karaokeZone.style.display = 'none';
}

const progressFill = document.getElementById('progress-fill');

// Dấu ấn thương hiệu: logo nhỏ ở góc trên, xuất hiện suốt video (trừ cảnh đã có logo lớn).
const brandLogoSrc = payload.assets && payload.assets.logo;
let brandBadge = null;
if (brandLogoSrc) {
  brandBadge = document.createElement('div');
  brandBadge.className = 'brand-badge';
  const badgeImg = document.createElement('img');
  badgeImg.setAttribute('src', brandLogoSrc);
  badgeImg.setAttribute('alt', '');
  brandBadge.appendChild(badgeImg);
  document.getElementById('stage')?.appendChild(brandBadge);
}
function sceneShowsOwnLogo(meta) {
  if (!meta) return false;
  if (meta.sceneType === 'LogoReveal') return true;
  return meta.sceneType === 'CtaEndcard' && Boolean(meta.props && meta.props.logoAssetId);
}

function renderAt(tSec) {
  const totalDur = Math.max(0.1, Number(payload.durationSec) || 1);
  const clamped = Math.max(0, Math.min(tSec, totalDur));

  for (let i = 0; i < sceneEntries.length; i++) {
    const entry = sceneEntries[i];
    const isLast = i === sceneEntries.length - 1;
    const isActive =
      clamped >= entry.meta.startSec &&
      (isLast ? clamped <= entry.meta.endSec + 0.001 : clamped < entry.meta.endSec);

    if (isActive) {
      entry.rootEl.style.visibility = 'visible';
      entry.rootEl.style.zIndex = '10';
      const localT = Math.max(0, Math.min(entry.meta.durationSec, clamped - entry.meta.startSec));
      entry.tl.seek(localT, entry.ctx);
    } else {
      entry.rootEl.style.visibility = 'hidden';
      entry.rootEl.style.zIndex = '0';
    }
  }

  if (brandBadge) {
    const active = sceneEntries.find(
      (e, i) =>
        clamped >= e.meta.startSec &&
        (i === sceneEntries.length - 1 ? clamped <= e.meta.endSec + 0.001 : clamped < e.meta.endSec),
    );
    const hidden = sceneShowsOwnLogo(active && active.meta);
    // Hiện dần sau 0.4s đầu video; ẩn mượt khi cảnh có logo lớn.
    const intro = Math.max(0, Math.min(1, (clamped - 0.4) / 0.5));
    brandBadge.style.opacity = hidden ? '0' : intro.toFixed(3);
  }
  if (captionCtrl) {
    captionCtrl.seek(clamped);
  }
  if (progressFill) {
    progressFill.style.width = ((clamped / totalDur) * 100).toFixed(3) + '%';
  }
}

window.__seek = function (tSec) {
  renderAt(tSec);
};

window.__waitReady = async function () {
  const fontSpecs = [];
  const rootStyle = getComputedStyle(document.documentElement);
  const headingFont = rootStyle.getPropertyValue('--f-heading').trim();
  const bodyFont = rootStyle.getPropertyValue('--f-body').trim();
  const monoFont = rootStyle.getPropertyValue('--f-mono').trim();
  if (headingFont) fontSpecs.push('700 48px ' + headingFont);
  if (bodyFont) fontSpecs.push('400 32px ' + bodyFont);
  if (monoFont) fontSpecs.push('400 24px ' + monoFont);
  await Promise.allSettled(fontSpecs.map((spec) => document.fonts.load(spec)));
  await document.fonts.ready;

  const imgs = Array.from(document.querySelectorAll('img'));
  await Promise.allSettled(
    imgs
      .filter((img) => img.getAttribute('src'))
      .map((img) => (typeof img.decode === 'function' ? img.decode() : Promise.resolve())),
  );

  renderAt(0);
  return {
    fontsLoaded: document.fonts.size > 0,
    wordCount: Array.isArray(payload.words) ? payload.words.length : 0,
    sceneCount: sceneEntries.length,
  };
};

renderAt(0);
`;
}

export async function composeProjectHtml(req: ComposeRequest): Promise<ComposedProject> {
  const format: AspectRatio = req.format ?? req.storyboard.formats[0] ?? '9:16';
  const quality: 'draft' | 'full' = req.quality ?? 'full';
  const logicalWidth = format === '16:9' ? 1920 : 1080;
  const logicalHeight = format === '16:9' ? 1080 : 1920;
  const width = quality === 'draft' ? logicalWidth / 2 : logicalWidth;
  const height = quality === 'draft' ? logicalHeight / 2 : logicalHeight;

  const { words, durationSec } = collectCaptions(req);
  const scheduled = scheduleScenes(req, durationSec);
  const videoTheme = loadThemeById(req.storyboard.themeId);
  const resolvedTheme = resolveThemeWithBrand(videoTheme, req.brand);

  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        storyboard: req.storyboard,
        script: req.script,
        theme: videoTheme.id,
        vars: resolvedTheme.vars,
        assets: req.assets.map((a) => ({ id: a.id, path: a.path })),
        words,
        perLine: Object.entries(req.voice.perLine).map(([k, v]) => [k, v.startMs, v.endMs]),
        format,
        fps: req.fps,
        quality,
      }),
    )
    .digest('hex')
    .slice(0, 12);

  const composeDir = path.join(req.workDir, 'compose', hash, format.replace(':', 'x'));
  const stylesDir = path.join(composeDir, 'styles');
  const scriptsDir = path.join(composeDir, 'scripts');
  const fontsDir = path.join(composeDir, 'fonts');
  const audioDir = path.join(composeDir, 'audio');
  const scenesDir = path.join(composeDir, 'scenes');
  const assetsDir = path.join(composeDir, 'assets');

  mkdirSync(stylesDir, { recursive: true });
  mkdirSync(scriptsDir, { recursive: true });
  mkdirSync(fontsDir, { recursive: true });
  mkdirSync(audioDir, { recursive: true });
  mkdirSync(scenesDir, { recursive: true });

  copyBundledFonts(fontsDir);

  const localAudioPath = path.join(audioDir, path.basename(req.voice.mixedAudioPath));
  copyFileSync(req.voice.mixedAudioPath, localAudioPath);

  const { uniqueSceneTypes, scenesHtml, styleLinks } = copyScenesAndCollectHtml(
    scheduled,
    scenesDir,
  );
  const assetsMap = copyProjectAssets(
    req,
    assetsDir,
    path.join(scenesDir, '_shared', 'samples'),
  );

  writeFileSync(path.join(stylesDir, 'fonts.css'), buildFontsCss(), 'utf8');
  writeFileSync(
    path.join(stylesDir, 'theme.css'),
    buildThemeCss(resolvedTheme.vars, videoTheme, format, width, height, quality),
    'utf8',
  );
  writeFileSync(
    path.join(scriptsDir, 'timeline.js'),
    buildRuntimeTimelineModule(uniqueSceneTypes),
    'utf8',
  );
  writeFileSync(path.join(composeDir, 'captions.json'), JSON.stringify({ words }, null, 2), 'utf8');

  const sceneDataJson = escapeJsonForScriptTag({
    format,
    lang: req.lang,
    durationSec,
    theme: {
      id: videoTheme.id,
      vars: resolvedTheme.vars,
      caption: videoTheme.caption,
    },
    assets: assetsMap,
    captionsEnabled: req.captions.enabled,
    words,
    audio: { durationSec },
    scenes: scheduled,
  });

  const stageClass = format === '16:9' ? 'format-16x9' : 'format-9x16';
  const indexHtml = `<!DOCTYPE html>
<html lang="${escapeHtmlAttr(req.lang)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${width}, initial-scale=1.0" />
  <title>Promo Video Studio</title>
  <link rel="stylesheet" href="./styles/fonts.css" />
  <link rel="stylesheet" href="./styles/theme.css" />
  <link rel="stylesheet" href="./scenes/_shared/base.css" />
  <link rel="stylesheet" href="./scenes/_shared/karaoke-caption.css" />
${styleLinks}
  <style>
    .scene-host {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .progress-track {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 6px;
      background: color-mix(in srgb, var(--c-text) 10%, transparent);
      z-index: 30;
    }
    .progress-fill {
      width: 0%;
      height: 100%;
      background: linear-gradient(90deg, var(--c-primary), var(--c-accent));
    }
  </style>
</head>
<body>
  <div id="stage" class="${stageClass}">
    <div class="stage-ambient-glow"></div>
    ${scenesHtml}
    <div class="karaoke-zone"></div>
    <div class="progress-track">
      <div id="progress-fill" class="progress-fill"></div>
    </div>
  </div>
  <script id="scene-data" type="application/json">${sceneDataJson}</script>
  <script type="module" src="./scripts/timeline.js"></script>
</body>
</html>
`;

  const indexHtmlPath = path.join(composeDir, 'index.html');
  writeFileSync(indexHtmlPath, indexHtml, 'utf8');

  return {
    id: `${req.storyboard.projectId}-${hash}`,
    hash,
    format,
    dir: composeDir,
    indexHtmlPath,
    audioPath: localAudioPath,
    durationSec,
    width,
    height,
    fps: req.fps,
    quality,
  };
}

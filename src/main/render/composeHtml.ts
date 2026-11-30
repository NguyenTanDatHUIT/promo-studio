import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getFontsDir } from '../util/paths';
import type { ComposeRequest, ComposedProject, WordTiming } from './RenderEngine';

function copyBundledFonts(targetFontsDir: string): void {
  const srcDir = path.join(getFontsDir(), 'be-vietnam-pro');
  mkdirSync(targetFontsDir, { recursive: true });
  const fontFiles = [
    'BeVietnamPro-Regular.ttf',
    'BeVietnamPro-SemiBold.ttf',
    'BeVietnamPro-Bold.ttf',
    'BeVietnamPro-ExtraBold.ttf',
  ];
  for (const file of fontFiles) {
    const src = path.join(srcDir, file);
    if (!existsSync(src)) {
      throw new Error(`Bundled font file missing: ${src}`);
    }
    copyFileSync(src, path.join(targetFontsDir, file));
  }
}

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
  const durationSec = Math.max(req.script.estimatedSec, maxEndMs / 1000);
  return { words, durationSec };
}

function buildFontsCss(): string {
  return `@font-face {
  font-family: 'Be Vietnam Pro';
  src: url('../fonts/BeVietnamPro-Regular.ttf') format('truetype');
  font-weight: 400;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: 'Be Vietnam Pro';
  src: url('../fonts/BeVietnamPro-SemiBold.ttf') format('truetype');
  font-weight: 600;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: 'Be Vietnam Pro';
  src: url('../fonts/BeVietnamPro-Bold.ttf') format('truetype');
  font-weight: 700;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: 'Be Vietnam Pro';
  src: url('../fonts/BeVietnamPro-ExtraBold.ttf') format('truetype');
  font-weight: 800;
  font-style: normal;
  font-display: block;
}
`;
}

function buildThemeCss(req: ComposeRequest, width: number, height: number): string {
  const isPortrait = height > width;
  return `:root {
  --c-primary: ${req.brand.primary || req.theme.primary};
  --c-secondary: ${req.brand.secondary || req.theme.secondary};
  --c-accent: ${req.brand.accent || req.theme.accent};
  --c-bg: ${req.brand.background || req.theme.background};
  --c-surface: ${req.theme.surface};
  --c-text: ${req.theme.text};
  --c-text-muted: ${req.theme.textMuted};
  --f-heading: 'Be Vietnam Pro', sans-serif;
  --f-body: 'Be Vietnam Pro', sans-serif;
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html, body {
  width: ${width}px;
  height: ${height}px;
  overflow: hidden;
  background: var(--c-bg);
  color: var(--c-text);
  font-family: var(--f-body);
  -webkit-font-smoothing: antialiased;
}

#stage {
  position: relative;
  width: ${width}px;
  height: ${height}px;
  overflow: hidden;
  background: radial-gradient(circle at 22% 18%, rgba(99, 102, 241, 0.38), transparent 55%),
              radial-gradient(circle at 82% 76%, rgba(245, 158, 11, 0.24), transparent 52%),
              linear-gradient(160deg, #0b1021 0%, #111834 55%, #090d1b 100%);
}

.ambient-orb {
  position: absolute;
  border-radius: 9999px;
  filter: blur(2px);
  pointer-events: none;
}

.orb-1 {
  width: ${isPortrait ? 520 : 420}px;
  height: ${isPortrait ? 520 : 420}px;
  top: -120px;
  right: -110px;
  background: radial-gradient(circle, rgba(99, 102, 241, 0.34), rgba(99, 102, 241, 0) 70%);
}

.orb-2 {
  width: ${isPortrait ? 460 : 380}px;
  height: ${isPortrait ? 460 : 380}px;
  bottom: 220px;
  left: -120px;
  background: radial-gradient(circle, rgba(16, 185, 129, 0.24), rgba(16, 185, 129, 0) 70%);
}

.scene-hook-title {
  position: absolute;
  inset: 0;
  padding: ${isPortrait ? '168px 72px 380px 72px' : '96px 96px 96px 96px'};
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: ${isPortrait ? 'center' : 'flex-start'};
  text-align: ${isPortrait ? 'center' : 'left'};
}

.hook-kicker {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 14px 28px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.1);
  border: 2px solid rgba(255, 255, 255, 0.22);
  color: #fde68a;
  font-size: ${isPortrait ? 34 : 28}px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.02em;
  margin-bottom: 42px;
}

.hook-headline {
  font-family: var(--f-heading);
  font-size: ${isPortrait ? 82 : 64}px;
  font-weight: 800;
  line-height: 1.32;
  color: #ffffff;
  max-width: ${isPortrait ? '920px' : '1100px'};
  text-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
}

.hook-word {
  display: inline-block;
  margin-right: 0.24em;
  will-change: transform, opacity;
}

.hook-word.is-emphasis {
  color: var(--c-accent);
}

.hook-subcard {
  margin-top: 48px;
  padding: 28px 36px;
  border-radius: 28px;
  background: rgba(15, 23, 42, 0.72);
  border: 2px solid rgba(255, 255, 255, 0.16);
  max-width: 860px;
}

.hook-subtext {
  font-size: ${isPortrait ? 40 : 30}px;
  font-weight: 600;
  line-height: 1.4;
  color: #e2e8f0;
}

.karaoke-zone {
  position: absolute;
  left: 72px;
  right: 72px;
  top: ${isPortrait ? '63%' : '82%'};
  display: flex;
  justify-content: center;
  align-items: center;
  pointer-events: none;
}

.karaoke-pill {
  background: rgba(9, 13, 27, 0.84);
  border: 2px solid rgba(255, 255, 255, 0.18);
  border-radius: 24px;
  padding: 22px 34px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px 16px;
  max-width: 920px;
}

.karaoke-word {
  font-size: ${isPortrait ? 56 : 42}px;
  font-weight: 700;
  line-height: 1.32;
  color: #f8fafc;
  transition: none;
}

.karaoke-word.is-spoken {
  color: var(--c-accent);
  transform: scale(1.06);
}

.karaoke-word.is-past {
  color: #cbd5e1;
}

.progress-track {
  position: absolute;
  left: 72px;
  right: 72px;
  bottom: ${isPortrait ? '110px' : '42px'};
  height: 10px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.16);
  overflow: hidden;
}

.progress-fill {
  width: 100%;
  height: 100%;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--c-primary), var(--c-accent));
  transform: scaleX(0);
}
`;
}

function buildTimelineJs(durationSec: number): string {
  return `(function () {
  const payload = JSON.parse(document.getElementById('scene-data').textContent || '{}');
  const durationSec = ${durationSec.toFixed(3)};

  const kickerEl = document.getElementById('hook-kicker');
  const headlineEl = document.getElementById('hook-headline');
  const subcardEl = document.getElementById('hook-subcard');
  const subtextEl = document.getElementById('hook-subtext');
  const karaokeEl = document.getElementById('karaoke-pill');
  const progressFillEl = document.getElementById('progress-fill');
  const orb1El = document.getElementById('orb-1');
  const orb2El = document.getElementById('orb-2');

  // Populate text strictly via textContent (never innerHTML with user strings)
  kickerEl.textContent = payload.kicker || '';
  subtextEl.textContent = payload.subtext || '';

  const emphasisSet = new Set((payload.emphasisWords || []).map((w) => w.toLowerCase()));
  const headlineWords = (payload.headline || '').split(/\\s+/).filter(Boolean);
  const wordAnimations = [];

  headlineWords.forEach((word, index) => {
    const span = document.createElement('span');
    span.className = 'hook-word';
    if (emphasisSet.has(word.replace(/[.,!?:;]/g, '').toLowerCase())) {
      span.classList.add('is-emphasis');
    }
    span.textContent = word;
    headlineEl.appendChild(span);

    // Deterministic WAAPI animation paused and scrubbed by __seek(t)
    const anim = span.animate(
      [
        { opacity: 0, transform: 'translateY(38px) scale(0.95)' },
        { opacity: 1, transform: 'translateY(0px) scale(1)' },
      ],
      {
        duration: 420,
        delay: 180 + index * 95,
        fill: 'both',
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    );
    anim.pause();
    wordAnimations.push(anim);
  });

  const kickerAnim = kickerEl.animate(
    [
      { opacity: 0, transform: 'translateY(-20px)' },
      { opacity: 1, transform: 'translateY(0px)' },
    ],
    { duration: 360, delay: 40, fill: 'both', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
  kickerAnim.pause();

  const subcardAnim = subcardEl.animate(
    [
      { opacity: 0, transform: 'translateY(28px)' },
      { opacity: 1, transform: 'translateY(0px)' },
    ],
    { duration: 480, delay: 950, fill: 'both', easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
  subcardAnim.pause();

  const allAnimations = [kickerAnim, subcardAnim, ...wordAnimations];

  // Chunk karaoke words into groups of 5 for clean readability
  const captionWords = Array.isArray(payload.words) ? payload.words : [];
  const CHUNK_SIZE = 5;
  const chunks = [];
  for (let i = 0; i < captionWords.length; i += CHUNK_SIZE) {
    chunks.push(captionWords.slice(i, i + CHUNK_SIZE));
  }

  let activeChunkIndex = -1;
  let activeWordEls = [];

  function renderChunk(chunkIdx) {
    if (chunkIdx === activeChunkIndex) return;
    activeChunkIndex = chunkIdx;
    karaokeEl.textContent = '';
    activeWordEls = [];
    if (chunkIdx < 0 || chunkIdx >= chunks.length) {
      karaokeEl.style.visibility = 'hidden';
      return;
    }
    karaokeEl.style.visibility = 'visible';
    for (const item of chunks[chunkIdx]) {
      const span = document.createElement('span');
      span.className = 'karaoke-word';
      span.textContent = item.word;
      karaokeEl.appendChild(span);
      activeWordEls.push({ el: span, word: item });
    }
  }

  window.__seek = function (tSec) {
    const clampedSec = Math.max(0, Math.min(durationSec, Number(tSec) || 0));
    const tMs = clampedSec * 1000;

    for (const anim of allAnimations) {
      anim.currentTime = tMs;
    }

    // Deterministic ambient orb drift + progress bar
    const ratio = durationSec > 0 ? clampedSec / durationSec : 0;
    progressFillEl.style.transform = 'scaleX(' + ratio.toFixed(6) + ')';
    orb1El.style.transform = 'translate(' + (Math.sin(clampedSec * 0.6) * 24).toFixed(2) + 'px, ' + (Math.cos(clampedSec * 0.4) * 18).toFixed(2) + 'px)';
    orb2El.style.transform = 'translate(' + (Math.cos(clampedSec * 0.5) * 20).toFixed(2) + 'px, ' + (Math.sin(clampedSec * 0.45) * 22).toFixed(2) + 'px)';

    // Determine active karaoke chunk by time
    let chunkIdx = -1;
    for (let i = 0; i < chunks.length; i++) {
      const first = chunks[i][0];
      const last = chunks[i][chunks[i].length - 1];
      const nextFirst = i + 1 < chunks.length ? chunks[i + 1][0] : null;
      const chunkEndMs = nextFirst ? nextFirst.startMs : last.endMs + 400;
      if (tMs >= first.startMs && tMs < chunkEndMs) {
        chunkIdx = i;
        break;
      }
    }
    if (chunkIdx === -1 && chunks.length > 0 && tMs >= chunks[chunks.length - 1][0].startMs) {
      chunkIdx = chunks.length - 1;
    }

    renderChunk(chunkIdx);

    for (const item of activeWordEls) {
      item.el.classList.remove('is-spoken', 'is-past');
      if (tMs >= item.word.startMs && tMs <= item.word.endMs) {
        item.el.classList.add('is-spoken');
      } else if (tMs > item.word.endMs) {
        item.el.classList.add('is-past');
      }
    }
  };

  window.__waitReady = async function () {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load('400 40px "Be Vietnam Pro"'),
      document.fonts.load('700 56px "Be Vietnam Pro"'),
      document.fonts.load('800 82px "Be Vietnam Pro"'),
    ]);
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())));
    window.__seek(0);
    return {
      fontsLoaded: document.fonts.check('800 82px "Be Vietnam Pro"'),
      wordCount: captionWords.length,
    };
  };

  window.__seek(0);
})();
`;
}

function escapeJsonForScriptTag(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export async function composeProjectHtml(req: ComposeRequest): Promise<ComposedProject> {
  const format = req.storyboard.formats[0] ?? '9:16';
  const width = format === '9:16' ? 1080 : 1920;
  const height = format === '9:16' ? 1920 : 1080;
  const { words, durationSec } = collectCaptions(req);

  const firstScene = req.storyboard.scenes[0];
  const props = (firstScene?.props ?? {}) as Record<string, unknown>;
  const headline = typeof props.headline === 'string' ? props.headline : 'Promo Video Studio';
  const kicker = typeof props.kicker === 'string' ? props.kicker : 'Phiên bản thử nghiệm';
  const subtext =
    typeof props.subtext === 'string'
      ? props.subtext
      : 'Khung chữ tiếng Việt rõ dấu • Đóng gói hoàn toàn offline';
  const emphasisWords = Array.isArray(props.emphasisWords)
    ? props.emphasisWords.filter((w): w is string => typeof w === 'string')
    : ['ưu', 'đãi', 'đặc', 'biệt'];

  const hash = createHash('sha256')
    .update(
      JSON.stringify({
        storyboard: req.storyboard,
        script: req.script,
        theme: req.theme,
        brand: req.brand,
        words,
        format,
        fps: req.fps,
      }),
    )
    .digest('hex')
    .slice(0, 12);

  const composeDir = path.join(req.workDir, 'compose', hash, format.replace(':', 'x'));
  const stylesDir = path.join(composeDir, 'styles');
  const scriptsDir = path.join(composeDir, 'scripts');
  const fontsDir = path.join(composeDir, 'fonts');
  const audioDir = path.join(composeDir, 'audio');

  mkdirSync(stylesDir, { recursive: true });
  mkdirSync(scriptsDir, { recursive: true });
  mkdirSync(fontsDir, { recursive: true });
  mkdirSync(audioDir, { recursive: true });

  copyBundledFonts(fontsDir);

  const localAudioPath = path.join(audioDir, path.basename(req.voice.mixedAudioPath));
  copyFileSync(req.voice.mixedAudioPath, localAudioPath);

  writeFileSync(path.join(stylesDir, 'fonts.css'), buildFontsCss(), 'utf8');
  writeFileSync(path.join(stylesDir, 'theme.css'), buildThemeCss(req, width, height), 'utf8');
  writeFileSync(path.join(scriptsDir, 'timeline.js'), buildTimelineJs(durationSec), 'utf8');
  writeFileSync(path.join(composeDir, 'captions.json'), JSON.stringify({ words }, null, 2), 'utf8');

  const sceneDataJson = escapeJsonForScriptTag({
    headline,
    kicker,
    subtext,
    emphasisWords,
    words,
  });

  const indexHtml = `<!DOCTYPE html>
<html lang="${req.lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${width}, initial-scale=1.0" />
  <title>HookTitle</title>
  <link rel="stylesheet" href="./styles/fonts.css" />
  <link rel="stylesheet" href="./styles/theme.css" />
</head>
<body>
  <div id="stage">
    <div id="orb-1" class="ambient-orb orb-1"></div>
    <div id="orb-2" class="ambient-orb orb-2"></div>
    <section class="scene-hook-title" data-scene="${firstScene?.id ?? 's1'}" data-start="0" data-duration="${durationSec.toFixed(3)}">
      <div id="hook-kicker" class="hook-kicker"></div>
      <h1 id="hook-headline" class="hook-headline"></h1>
      <div id="hook-subcard" class="hook-subcard">
        <p id="hook-subtext" class="hook-subtext"></p>
      </div>
    </section>
    <div class="karaoke-zone">
      <div id="karaoke-pill" class="karaoke-pill"></div>
    </div>
    <div class="progress-track">
      <div id="progress-fill" class="progress-fill"></div>
    </div>
  </div>
  <script id="scene-data" type="application/json">${sceneDataJson}</script>
  <script src="./scripts/timeline.js"></script>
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
  };
}

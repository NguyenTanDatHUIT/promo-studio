import { renderIconSvg } from './icons.js';

export function resolveSceneRoot(ctx, sceneId) {
  const root = ctx?.rootEl || (typeof document !== 'undefined' ? document : null);
  if (!root) return null;
  if (typeof root.getAttribute === 'function' && root.getAttribute('data-scene') === sceneId) {
    return root;
  }
  return typeof root.querySelector === 'function'
    ? root.querySelector(`[data-scene="${sceneId}"]`)
    : null;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function clamp01(value) {
  return clamp(value, 0, 1);
}

export function easeOutCubic(t) {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function formatLocaleNumber(value, lang) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '');
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  return new Intl.NumberFormat(locale).format(num);
}

/**
 * Creates a deterministic seekable timeline controller for a single scene.
 * All animations must use `tl.animate(...)` (paused WAAPI) or `tl.onSeek(...)`.
 */
export function createTimeline(durationSec) {
  const safeDuration = Math.max(0.5, Number(durationSec) || 3);
  const animations = [];
  const seekCallbacks = [];

  return {
    duration: safeDuration,

    animate(el, keyframes, opts = {}) {
      if (!el || typeof el.animate !== 'function') return null;
      const anim = el.animate(keyframes, {
        fill: 'both',
        ...opts,
      });
      anim.pause();
      animations.push(anim);
      return anim;
    },

    onSeek(fn) {
      if (typeof fn === 'function') {
        seekCallbacks.push(fn);
      }
    },

    seek(localT, ctx) {
      const clampedT = clamp(Number(localT) || 0, 0, safeDuration);
      const tMs = clampedT * 1000;

      for (const anim of animations) {
        anim.currentTime = tMs;
      }
      for (const fn of seekCallbacks) {
        fn(clampedT, ctx);
      }
    },
  };
}

/**
 * Applies standard scene transition envelope (cut | fade | slide | zoom | wipe)
 * while preserving at least 0.2s static hold before the scene ends.
 */
export function attachSceneTransition(tl, sectionEl, transitionIn = 'fade') {
  if (!sectionEl) return;
  const dur = tl.duration;
  const inDur =
    transitionIn === 'cut'
      ? 0
      : transitionIn === 'wipe'
        ? Math.min(0.45, dur * 0.2)
        : transitionIn === 'fade'
          ? Math.min(0.35, dur * 0.2)
          : Math.min(0.4, dur * 0.2);
  const outDur = transitionIn === 'cut' ? 0 : Math.min(0.3, dur * 0.15);
  const holdTail = 0.2;
  const outStart = Math.max(inDur + 0.1, dur - holdTail - outDur);

  tl.onSeek((t) => {
    let opacity = 1;
    let transform = 'translate3d(0, 0, 0) scale(1)';
    let clipPath = 'none';

    if (inDur > 0 && t < inDur) {
      const p = easeOutCubic(t / inDur);
      if (transitionIn === 'fade') {
        opacity = p;
      } else if (transitionIn === 'slide') {
        opacity = p;
        transform = `translate3d(${((1 - p) * 64).toFixed(2)}px, 0, 0) scale(1)`;
      } else if (transitionIn === 'zoom') {
        opacity = p;
        const s = 0.94 + 0.06 * p;
        transform = `translate3d(0, 0, 0) scale(${s.toFixed(4)})`;
      } else if (transitionIn === 'wipe') {
        opacity = 1;
        const rightPct = (1 - p) * 100;
        clipPath = `inset(0 ${rightPct.toFixed(2)}% 0 0)`;
      }
    } else if (outDur > 0 && t > outStart && t < dur - holdTail) {
      const p = easeInOutCubic((t - outStart) / outDur);
      opacity = 1 - p * 0.25;
    }

    sectionEl.style.opacity = opacity.toFixed(4);
    sectionEl.style.transform = transform;
    sectionEl.style.clipPath = clipPath;
  });
}

/**
 * Safely populates `[data-slot]`, `[data-asset]`, and `[data-icon]` elements
 * strictly via textContent / img.src / SVG DOM nodes (never innerHTML).
 */
export function populateSceneSlots(sectionEl, props = {}, assets = {}) {
  if (!sectionEl) return;

  const textSlots = sectionEl.querySelectorAll('[data-slot]');
  for (const el of textSlots) {
    const key = el.getAttribute('data-slot');
    if (!key) continue;
    const raw = resolveNestedValue(props, key);
    const val = raw === undefined || raw === null ? '' : String(raw);
    el.textContent = val;
    if (!val && el.hasAttribute('data-hide-if-empty')) {
      el.style.display = 'none';
    }
  }

  const assetEls = sectionEl.querySelectorAll('[data-asset]');
  for (const el of assetEls) {
    const key = el.getAttribute('data-asset');
    if (!key) continue;
    const assetId = resolveNestedValue(props, key);
    const resolvedSrc = typeof assetId === 'string' ? assets[assetId] || assetId : '';
    if (resolvedSrc) {
      el.setAttribute('src', resolvedSrc);
      el.style.display = '';
    } else {
      el.style.display = 'none';
    }
  }

  const iconEls = sectionEl.querySelectorAll('[data-icon]');
  for (const el of iconEls) {
    const key = el.getAttribute('data-icon');
    const explicit = el.getAttribute('data-icon-name');
    const name = explicit || (key ? resolveNestedValue(props, key) : '') || 'sparkles';
    renderIconSvg(el, String(name));
  }
}

function resolveNestedValue(obj, dottedKey) {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = dottedKey.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

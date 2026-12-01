import { clamp01, easeInOutCubic } from './timeline.js';

export const PRODUCT_PLACEMENTS = ['hero', 'side', 'inset', 'backdrop'];
export const PRODUCT_FITS = ['auto', 'cutout', 'photo'];

const SMALL_IMAGE_THRESHOLD_PX = 800;
const MAX_UPSCALE_RATIO = 1.6;
const KEN_BURNS_END_SCALE = 1.08;

/**
 * Resolves ordered unique product asset IDs from props (`productAssetIds`, `productAssetId`,
 * and optional scene-specific `fallbackAssetId`).
 */
export function resolveProductAssetIds(props = {}, fallbackAssetId = null) {
  const seen = new Set();
  const ordered = [];

  const pushUnique = (val) => {
    if (typeof val !== 'string') return;
    const trimmed = val.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    ordered.push(trimmed);
  };

  if (Array.isArray(props.productAssetIds) && props.productAssetIds.length > 0) {
    if (typeof props.productAssetId === 'string') {
      pushUnique(props.productAssetId);
    }
    for (const id of props.productAssetIds) {
      pushUnique(id);
    }
  } else if (typeof props.productAssetId === 'string' && props.productAssetId.trim()) {
    pushUnique(props.productAssetId);
  } else if (typeof fallbackAssetId === 'string' && fallbackAssetId.trim()) {
    pushUnique(fallbackAssetId);
  }

  return ordered;
}

function escapeAttr(val) {
  return String(val ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * Reusable static markup helper for embedding a product-stage slot in scene templates.
 */
export function createProductStageMarkup({
  placement = 'hero',
  fit = 'auto',
  className = '',
} = {}) {
  const safeClass = className ? `ps-stage ${escapeAttr(className)}` : 'ps-stage';
  return `<div class="${safeClass}" data-product-stage data-placement="${escapeAttr(placement)}" data-fit="${escapeAttr(fit)}"></div>`;
}

function inferFitFromUrl(src) {
  const clean = String(src || '').split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) {
    return 'photo';
  }
  if (clean.endsWith('.png') || clean.endsWith('.webp') || clean.startsWith('data:image/png')) {
    return 'cutout';
  }
  return 'photo';
}

function inspectAlphaFromImage(img) {
  if (
    typeof document === 'undefined' ||
    typeof document.createElement !== 'function' ||
    !img ||
    !(Number(img.naturalWidth) > 0) ||
    !(Number(img.naturalHeight) > 0)
  ) {
    return null;
  }

  try {
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    const size = 24;
    canvas.width = size;
    canvas.height = size;
    const ctx2d = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx2d) return null;
    ctx2d.clearRect(0, 0, size, size);
    ctx2d.drawImage(img, 0, 0, size, size);
    const data = ctx2d.getImageData(0, 0, size, size).data;

    let transparentCount = 0;
    const total = size * size;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 245) transparentCount += 1;
    }

    const corners = [
      data[3],
      data[(size - 1) * 4 + 3],
      data[(size - 1) * size * 4 + 3],
      data[(size * size - 1) * 4 + 3],
    ];
    const transparentCorners = corners.filter((a) => a < 230).length;

    if (transparentCorners >= 2 || transparentCount / total >= 0.03) {
      return 'cutout';
    }
    return 'photo';
  } catch {
    return null;
  }
}

function applySlideImageMetrics(slideEl, fgImg, requestedFit, src) {
  const natW = Number(fgImg.naturalWidth) || 0;
  const natH = Number(fgImg.naturalHeight) || 0;

  let resolvedFit = requestedFit;
  if (requestedFit !== 'cutout' && requestedFit !== 'photo') {
    if (natW > 0 && natH > 0) {
      resolvedFit = inspectAlphaFromImage(fgImg) || inferFitFromUrl(src);
    } else {
      resolvedFit = inferFitFromUrl(src);
    }
  }

  slideEl.classList.remove('ps-is-cutout', 'ps-is-photo', 'ps-is-small');
  slideEl.classList.add(resolvedFit === 'cutout' ? 'ps-is-cutout' : 'ps-is-photo');

  if (natW > 0 && natH > 0) {
    // Divide by KEN_BURNS_END_SCALE so even at peak 1.08x zoom, total upscale remains <= 1.6x native.
    const maxBaseW = Math.max(1, Math.floor((natW * MAX_UPSCALE_RATIO) / KEN_BURNS_END_SCALE));
    const maxBaseH = Math.max(1, Math.floor((natH * MAX_UPSCALE_RATIO) / KEN_BURNS_END_SCALE));
    slideEl.style.setProperty('--ps-max-w', `${maxBaseW}px`);
    slideEl.style.setProperty('--ps-max-h', `${maxBaseH}px`);

    if (Math.max(natW, natH) < SMALL_IMAGE_THRESHOLD_PX) {
      slideEl.classList.add('ps-is-small');
    }
  }

  return natW > 0 && natH > 0;
}

function resolveAssetSrc(assetId, assetsMap) {
  if (typeof assetId !== 'string' || !assetId.trim()) return '';
  if (assetsMap && typeof assetsMap[assetId] === 'string' && assetsMap[assetId]) {
    return assetsMap[assetId];
  }
  return assetId;
}

/**
 * Mounts the shared product-stage inside `stageSelector` and registers deterministic
 * seekable WAAPI + crossfade animations onto `tl`.
 */
export function mountProductStage(tl, ctx, options = {}) {
  const props = ctx?.props || {};
  const assets = ctx?.assets || {};
  const sectionEl = ctx?.rootEl || (typeof document !== 'undefined' ? document : null);

  const defaultPlacement = options.defaultPlacement || 'hero';
  const allowedPlacements = Array.isArray(options.allowedPlacements)
    ? options.allowedPlacements
    : PRODUCT_PLACEMENTS;
  const requestedPlacement = PRODUCT_PLACEMENTS.includes(props.productPlacement)
    ? props.productPlacement
    : defaultPlacement;
  const placement = allowedPlacements.includes(requestedPlacement)
    ? requestedPlacement
    : defaultPlacement;
  const fit = PRODUCT_FITS.includes(props.productFit) ? props.productFit : 'auto';

  const stageSelector = options.stageSelector || '[data-product-stage]';
  const stageEl = sectionEl ? sectionEl.querySelector(stageSelector) : null;
  const detectedSceneEl =
    sectionEl &&
    typeof sectionEl.getAttribute === 'function' &&
    sectionEl.getAttribute('data-scene')
      ? sectionEl
      : sectionEl && typeof sectionEl.querySelector === 'function'
        ? sectionEl.querySelector('[data-scene]') || sectionEl
        : sectionEl;
  const classTarget = options.activeClassTarget || detectedSceneEl;

  const assetIds = resolveProductAssetIds(props, options.fallbackAssetId ?? null);
  const items = assetIds
    .map((id) => ({ id, src: resolveAssetSrc(id, assets) }))
    .filter((item) => Boolean(item.src));

  const clearPlacementClasses = (el) => {
    if (!el || !el.classList) return;
    el.classList.remove('has-product');
    for (const p of PRODUCT_PLACEMENTS) {
      el.classList.remove(`product-placement-${p}`);
    }
  };

  if (!stageEl || items.length === 0) {
    if (stageEl) {
      stageEl.style.display = 'none';
      stageEl.textContent = '';
    }
    clearPlacementClasses(classTarget);
    return {
      active: false,
      placement,
      fit,
      assetIds: [],
      el: stageEl,
    };
  }

  stageEl.style.display = '';
  stageEl.textContent = '';
  if (stageEl.classList) {
    stageEl.classList.add('ps-stage');
    for (const p of PRODUCT_PLACEMENTS) {
      stageEl.classList.remove(`ps-placement-${p}`);
    }
    stageEl.classList.add(`ps-placement-${placement}`);
  }
  stageEl.setAttribute('data-placement', placement);
  stageEl.setAttribute('data-fit', fit);

  if (classTarget && classTarget.classList) {
    clearPlacementClasses(classTarget);
    classTarget.classList.add('has-product', `product-placement-${placement}`);
    if (typeof classTarget.setAttribute === 'function') {
      classTarget.setAttribute('data-product-placement', placement);
    }
  }

  const viewport = document.createElement('div');
  viewport.className = 'ps-viewport';
  stageEl.appendChild(viewport);

  const slides = [];
  const motionDurMs = Math.max(1000, (tl.duration - 0.2) * 1000);

  if (placement !== 'backdrop') {
    tl.animate(
      viewport,
      [
        { opacity: 0, transform: 'translate3d(0, 26px, 0) scale(0.96)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: Math.min(460, motionDurMs * 0.35), delay: 60, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  items.forEach((item, idx) => {
    const slideEl = document.createElement('div');
    slideEl.className = 'ps-slide';
    slideEl.style.opacity = idx === 0 ? '1' : '0';
    slideEl.style.zIndex = idx === 0 ? '2' : '1';

    const haloEl = document.createElement('div');
    haloEl.className = 'ps-halo';
    haloEl.setAttribute('aria-hidden', 'true');

    const frameEl = document.createElement('div');
    frameEl.className = 'ps-frame';

    const backdropImg = document.createElement('img');
    backdropImg.className = 'ps-backdrop-img';
    backdropImg.setAttribute('data-asset', item.id);
    backdropImg.setAttribute('aria-hidden', 'true');
    backdropImg.setAttribute('alt', '');
    backdropImg.setAttribute('src', item.src);

    const scrimEl = document.createElement('div');
    scrimEl.className = 'ps-scrim';
    scrimEl.setAttribute('aria-hidden', 'true');

    const fgWrap = document.createElement('div');
    fgWrap.className = 'ps-fg-wrap';

    const fgImg = document.createElement('img');
    fgImg.className = 'ps-fg-img';
    fgImg.setAttribute('data-product-img', 'true');
    fgImg.setAttribute('data-asset', item.id);
    fgImg.setAttribute('alt', '');
    fgImg.setAttribute('src', item.src);

    fgWrap.appendChild(fgImg);
    frameEl.appendChild(backdropImg);
    frameEl.appendChild(scrimEl);
    frameEl.appendChild(fgWrap);
    slideEl.appendChild(haloEl);
    slideEl.appendChild(frameEl);
    viewport.appendChild(slideEl);

    const state = {
      slideEl,
      fgImg,
      id: item.id,
      src: item.src,
      metricsApplied: false,
    };

    const syncMetrics = () => {
      const hasDims = applySlideImageMetrics(slideEl, fgImg, fit, item.src);
      if (hasDims) {
        state.metricsApplied = true;
      }
    };

    syncMetrics();
    if (typeof fgImg.addEventListener === 'function') {
      fgImg.addEventListener('load', syncMetrics, { once: true });
    }

    // Deterministic Ken Burns (1.00 -> 1.08) + gentle float
    const floatOffset = idx % 2 === 0 ? -8 : 8;
    tl.animate(
      fgImg,
      [
        { transform: `translate3d(0, 6px, 0) scale(1)` },
        { transform: `translate3d(0, ${floatOffset}px, 0) scale(1.04)`, offset: 0.5 },
        { transform: `translate3d(0, 0, 0) scale(${KEN_BURNS_END_SCALE})` },
      ],
      { duration: motionDurMs, delay: 0, easing: 'ease-in-out' },
    );

    tl.animate(
      haloEl,
      [
        { opacity: 0.55, transform: 'scale(0.92)' },
        { opacity: 1, transform: 'scale(1.06)', offset: 0.5 },
        { opacity: 0.88, transform: 'scale(1)' },
      ],
      { duration: motionDurMs, delay: 0, easing: 'ease-in-out' },
    );

    slides.push(state);
  });

  const activeDur = Math.max(0.6, tl.duration - 0.2);
  const crossfadeSec = Number(options.crossfadeSec) || 0.45;

  tl.onSeek((localT) => {
    for (const s of slides) {
      if (!s.metricsApplied && s.fgImg.complete && Number(s.fgImg.naturalWidth) > 0) {
        s.metricsApplied = applySlideImageMetrics(s.slideEl, s.fgImg, fit, s.src);
      }
    }

    if (slides.length <= 1) {
      if (slides[0]) {
        slides[0].slideEl.style.opacity = '1';
        slides[0].slideEl.style.zIndex = '2';
      }
      return;
    }

    const n = slides.length;
    const slice = activeDur / n;
    const fade = Math.min(crossfadeSec, slice * 0.35);
    const halfFade = fade / 2;
    const t = Math.max(0, Math.min(localT, activeDur));

    const opacities = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i += 1) {
      const boundary = (i + 1) * slice;
      if (t < boundary - halfFade) {
        opacities[i] = 1;
        break;
      }
      if (t <= boundary + halfFade) {
        const p = easeInOutCubic(clamp01((t - (boundary - halfFade)) / Math.max(0.001, fade)));
        opacities[i] = 1 - p;
        opacities[i + 1] = p;
        break;
      }
      if (i === n - 2) {
        opacities[n - 1] = 1;
      }
    }

    for (let i = 0; i < n; i += 1) {
      const op = opacities[i];
      slides[i].slideEl.style.opacity = op.toFixed(4);
      slides[i].slideEl.style.zIndex = op > 0.01 ? '2' : '1';
    }
  });

  return {
    active: true,
    placement,
    fit,
    assetIds: items.map((x) => x.id),
    el: stageEl,
  };
}

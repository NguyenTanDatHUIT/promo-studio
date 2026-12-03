import { clamp01, easeInOutCubic } from './timeline.js';

export const PRODUCT_PLACEMENTS = ['hero', 'side', 'inset', 'backdrop'];
export const PRODUCT_FITS = ['auto', 'cutout', 'photo'];

const SMALL_IMAGE_THRESHOLD_PX = 800;
const MAX_UPSCALE_RATIO = 1.6;
/** Ảnh cao hơn khung quá ngưỡng này → giữ full chiều rộng và cuộn dọc thay vì thu nhỏ. */
const TALL_SCROLL_THRESHOLD = 1.25;
/** Ảnh vừa-khung phải rộng ≥ tỉ lệ này của vùng chứa thì hiện nguyên ảnh thay vì cuộn. */
const MIN_CONTAIN_WIDTH_RATIO = 0.5;
/** Giới hạn quãng cuộn (theo bội số chiều cao khung) để tốc độ cuộn vẫn dễ đọc. */
const MAX_SCROLL_SCREENS = 2.5;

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
    // Ảnh giữ nguyên tỉ lệ, không zoom; chỉ cho phép phóng tối đa 1.6x kích thước gốc.
    const maxBaseW = Math.max(1, Math.floor(natW * MAX_UPSCALE_RATIO));
    const maxBaseH = Math.max(1, Math.floor(natH * MAX_UPSCALE_RATIO));
    slideEl.style.setProperty('--ps-max-w', `${maxBaseW}px`);
    slideEl.style.setProperty('--ps-max-h', `${maxBaseH}px`);

    if (Math.max(natW, natH) < SMALL_IMAGE_THRESHOLD_PX) {
      slideEl.classList.add('ps-is-small');
    }
  }

  return natW > 0 && natH > 0;
}

/**
 * Khung ảnh (photo) ôm đúng tỉ lệ ảnh → không còn dải trống/mờ phía trên-dưới.
 * Ảnh quá dài (landing page chụp full) giữ chiều rộng khung và được cuộn dọc.
 * Trả về quãng cuộn (px) hoặc 0; null nếu chưa đo được.
 */
function layoutPhotoFrame(slideEl, frameEl, fgImg, box = null) {
  const natW = Number(fgImg.naturalWidth) || 0;
  const natH = Number(fgImg.naturalHeight) || 0;
  const boxW = box ? box.w : Number(slideEl.clientWidth) || 0;
  const boxH = box ? box.h : Number(slideEl.clientHeight) || 0;
  if (!natW || !natH || !boxW || !boxH) return null;

  const widthScale = Math.min(boxW / natW, MAX_UPSCALE_RATIO);
  const fullH = natH * widthScale;

  // Ảnh dọc/vuông (ảnh app, màn hình điện thoại): hiện NGUYÊN ảnh, khung ôm theo tỉ lệ ảnh.
  // Chỉ cuộn khi ảnh quá dài (landing page) đến mức vừa-khung sẽ hẹp hơn nửa bề ngang.
  const containScale = Math.min(boxW / natW, boxH / natH, MAX_UPSCALE_RATIO);
  const containsWell = natW * containScale >= boxW * MIN_CONTAIN_WIDTH_RATIO;

  if (!containsWell && fullH > boxH * TALL_SCROLL_THRESHOLD) {
    const frameW = Math.round(natW * widthScale);
    frameEl.style.width = `${frameW}px`;
    frameEl.style.height = `${Math.round(boxH)}px`;
    slideEl.classList.add('ps-is-tall');
    return { scroll: Math.min(fullH - boxH, boxH * MAX_SCROLL_SCREENS), frameH: Math.round(boxH) };
  }

  const scale = Math.min(boxW / natW, boxH / natH, MAX_UPSCALE_RATIO);
  const frameH = Math.round(natH * scale);
  frameEl.style.width = `${Math.round(natW * scale)}px`;
  frameEl.style.height = `${frameH}px`;
  slideEl.classList.remove('ps-is-tall');
  return { scroll: 0, frameH };
}

/**
 * Chế độ "co theo ảnh" (CSS `--ps-fit-height: 1` trên stage): vùng ảnh cao đúng bằng ảnh
 * (tối đa `max-height` của stage) → không còn khoảng trống giữa ảnh và chữ ở bố cục dọc.
 */
function readFitHeightBox(stageEl) {
  if (typeof getComputedStyle !== 'function' || !stageEl) return null;
  const cs = getComputedStyle(stageEl);
  if (cs.getPropertyValue('--ps-fit-height').trim() !== '1') return null;
  const maxH = parseFloat(cs.maxHeight);
  const w = Number(stageEl.clientWidth) || 0;
  if (!(maxH > 0) || !w) return null;
  return { w, h: maxH };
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
      frameEl,
      fgImg,
      id: item.id,
      src: item.src,
      metricsApplied: false,
      scrollPx: null,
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

  const n0 = Math.max(1, slides.length);
  const sliceDur = activeDur / n0;

  tl.onSeek((localT) => {
    const fitBox = placement !== 'backdrop' ? readFitHeightBox(stageEl) : null;
    let fitStageH = 0;
    slides.forEach((s, idx) => {
      if (!s.metricsApplied && s.fgImg.complete && Number(s.fgImg.naturalWidth) > 0) {
        s.metricsApplied = applySlideImageMetrics(s.slideEl, s.fgImg, fit, s.src);
      }

      const isPhoto =
        placement !== 'backdrop' && s.slideEl.classList.contains('ps-is-photo');
      if (isPhoto && s.metricsApplied) {
        // Đo lại mỗi lần seek: rẻ và an toàn khi layout thay đổi (font, ảnh load muộn).
        const res = layoutPhotoFrame(s.slideEl, s.frameEl, s.fgImg, fitBox);
        if (res !== null) {
          s.scrollPx = res.scroll;
          fitStageH = Math.max(fitStageH, res.frameH);
        }
      } else if (fitBox) {
        // Ảnh tách nền (cutout) không có khung → giữ vùng hiển thị cố định.
        fitStageH = Math.max(fitStageH, Math.round(fitBox.h * 0.8));
      }

      if (isPhoto && s.scrollPx > 0) {
        // Cuộn ảnh dài trong khoảng thời gian slide này hiển thị (như ScreenshotShowcase).
        const start = idx * sliceDur + 0.5;
        const end = Math.max(start + 0.8, (idx + 1) * sliceDur - 0.35);
        const p = easeInOutCubic(clamp01((localT - start) / (end - start)));
        s.fgImg.style.transform = `translate3d(0, -${(s.scrollPx * p).toFixed(2)}px, 0)`;
      } else {
        s.fgImg.style.transform = 'none';
      }
    });
    if (fitBox && fitStageH > 0) {
      stageEl.style.height = `${fitStageH}px`;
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

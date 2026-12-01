import { mountProductStage } from '../_shared/product-stage.js';
import {
  attachSceneTransition,
  clamp01,
  populateSceneSlots,
  resolveSceneRoot,
} from '../_shared/timeline.js';

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'CtaEndcard');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  mountProductStage(tl, ctx, {
    defaultPlacement: 'side',
    allowedPlacements: ['hero', 'side', 'inset', 'backdrop'],
    activeClassTarget: section,
  });

  const card = section.querySelector('.cta-card');
  const button = section.querySelector('.cta-button');
  const bottomRow = section.querySelector('.cta-bottom-row');
  const qrWrap = section.querySelector('[data-qr-wrap]');
  const logoImg = section.querySelector('.cta-logo');
  const qrImg = section.querySelector('.cta-qr');

  if (logoImg && !ctx.props?.logoAssetId && typeof logoImg.remove === 'function') {
    logoImg.remove();
  }
  if (qrWrap && !ctx.props?.qrAssetId) {
    qrWrap.style.display = 'none';
    if (qrImg && typeof qrImg.remove === 'function') {
      qrImg.remove();
    }
  }

  if (card) {
    tl.animate(
      card,
      [
        { opacity: 0, transform: 'translate3d(0, 36px, 0) scale(0.96)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (bottomRow) {
    tl.animate(
      bottomRow,
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 320, duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  const pulseStart = 0.45;
  const pulseEnd = Math.max(pulseStart + 0.5, tl.duration - 0.25);

  tl.onSeek((localT) => {
    if (!button) return;
    if (localT < pulseStart || localT >= pulseEnd) {
      button.style.transform = 'scale(1)';
      return;
    }
    const p = clamp01((localT - pulseStart) / (pulseEnd - pulseStart));
    const wave = Math.sin(p * Math.PI * 2);
    const scale = 1 + Math.max(0, wave) * 0.035;
    button.style.transform = `scale(${scale.toFixed(4)})`;
  });
}

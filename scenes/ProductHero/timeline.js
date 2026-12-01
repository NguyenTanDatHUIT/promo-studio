import { mountProductStage } from '../_shared/product-stage.js';
import { attachSceneTransition, populateSceneSlots, resolveSceneRoot } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const sectionEl = resolveSceneRoot(ctx, 'ProductHero');
  if (!sectionEl) return;

  const props = ctx.props || {};
  populateSceneSlots(sectionEl, props, ctx.assets);
  attachSceneTransition(tl, sectionEl, ctx.transitionIn || 'zoom');

  const badgeWrap = sectionEl.querySelector('.hero-badge-wrap');
  if (badgeWrap && !props.badge) {
    badgeWrap.style.display = 'none';
  } else if (badgeWrap) {
    tl.animate(
      badgeWrap,
      [
        { opacity: 0, transform: 'translate3d(0, -18px, 0) scale(0.92)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 380, delay: 40, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  const nameEl = sectionEl.querySelector('.hero-product-name');
  const taglineEl = sectionEl.querySelector('.hero-tagline');
  if (nameEl) {
    tl.animate(
      nameEl,
      [
        { opacity: 0, transform: 'translate3d(0, 26px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 420, delay: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }
  if (taglineEl && props.tagline) {
    tl.animate(
      taglineEl,
      [
        { opacity: 0, transform: 'translate3d(0, 22px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 420, delay: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  mountProductStage(tl, ctx, {
    defaultPlacement: 'hero',
    allowedPlacements: ['hero', 'side', 'inset', 'backdrop'],
    fallbackAssetId: props.assetId ?? null,
    activeClassTarget: sectionEl,
  });
}

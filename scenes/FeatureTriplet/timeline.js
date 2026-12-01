import { renderIconSvg } from '../_shared/icons.js';
import { mountProductStage } from '../_shared/product-stage.js';
import { attachSceneTransition, populateSceneSlots, resolveSceneRoot } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const sectionEl = resolveSceneRoot(ctx, 'FeatureTriplet');
  if (!sectionEl) return;

  const props = ctx.props || {};
  populateSceneSlots(sectionEl, props, ctx.assets);
  attachSceneTransition(tl, sectionEl, ctx.transitionIn || 'slide');

  const stageRes = mountProductStage(tl, ctx, {
    defaultPlacement: 'side',
    allowedPlacements: ['hero', 'side', 'inset', 'backdrop'],
    activeClassTarget: sectionEl,
  });

  const titleEl = sectionEl.querySelector('.triplet-title');
  if (titleEl && props.title) {
    tl.animate(
      titleEl,
      [
        { opacity: 0, transform: 'translate3d(0, 22px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 380, delay: 40, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  const items = Array.isArray(props.items) ? props.items : [];
  const cards = sectionEl.querySelectorAll('.triplet-card');
  const isWideDefaultGrid =
    ctx.format === '16:9' && (!stageRes.active || stageRes.placement === 'backdrop');
  const gridEl = sectionEl.querySelector('.triplet-grid');
  if (isWideDefaultGrid && gridEl && items.length === 2) {
    gridEl.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
  }

  cards.forEach((card, idx) => {
    const item = items[idx];
    if (!item) {
      card.style.display = 'none';
      return;
    }

    const iconEl = card.querySelector('.triplet-icon');
    if (iconEl) {
      renderIconSvg(iconEl, item.icon || 'sparkles');
    }

    tl.animate(
      card,
      [
        { opacity: 0, transform: 'translate3d(0, 32px, 0) scale(0.96)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      {
        duration: 420,
        delay: 180 + idx * 250,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
    );
  });
}

import { renderIconSvg } from '../_shared/icons.js';
import { mountProductStage } from '../_shared/product-stage.js';
import { attachSceneTransition, populateSceneSlots, resolveSceneRoot } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const sectionEl = resolveSceneRoot(ctx, 'ProblemPain');
  if (!sectionEl) return;

  const props = ctx.props || {};
  populateSceneSlots(sectionEl, props, ctx.assets);
  attachSceneTransition(tl, sectionEl, ctx.transitionIn || 'fade');

  const titleEl = sectionEl.querySelector('.problem-title');
  if (titleEl) {
    tl.animate(
      titleEl,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 380, delay: 40, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  const points = Array.isArray(props.points) ? props.points : [];
  const icons = Array.isArray(props.icons) ? props.icons : [];
  const defaultIcons = ['x-circle', 'alert-circle', 'alert-triangle'];

  const itemEls = sectionEl.querySelectorAll('.problem-item');
  itemEls.forEach((itemEl, idx) => {
    const val = points[idx];
    if (!val) {
      itemEl.style.display = 'none';
      return;
    }

    const iconEl = itemEl.querySelector('.problem-icon');
    if (iconEl) {
      renderIconSvg(iconEl, icons[idx] || defaultIcons[idx] || 'alert-circle');
    }

    tl.animate(
      itemEl,
      [
        { opacity: 0, transform: 'translate3d(-36px, 0, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      {
        duration: 420,
        delay: 220 + idx * 320,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
    );
  });

  mountProductStage(tl, ctx, {
    defaultPlacement: 'inset',
    allowedPlacements: ['inset', 'side', 'hero', 'backdrop'],
    activeClassTarget: sectionEl,
  });
}

import { renderIconSvg } from '../_shared/icons.js';
import { mountProductStage } from '../_shared/product-stage.js';
import { attachSceneTransition, populateSceneSlots, resolveSceneRoot } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'PricingOffer');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  mountProductStage(tl, ctx, {
    defaultPlacement: 'side',
    allowedPlacements: ['hero', 'side', 'inset', 'backdrop'],
    activeClassTarget: section,
  });

  const card = section.querySelector('.pricing-card');
  const badge = section.querySelector('.discount-badge');
  const oldWrap = section.querySelector('[data-hide-if-empty-wrap="oldPrice"]');
  const strike = section.querySelector('.old-price-strike');
  const newPrice = section.querySelector('.new-price');
  const includesList = section.querySelector('[data-includes-list]');
  const note = section.querySelector('.pricing-note');

  if (oldWrap && !ctx.props?.oldPrice) {
    oldWrap.style.display = 'none';
  }

  if (includesList) {
    includesList.textContent = '';
    const items = Array.isArray(ctx.props?.includes) ? ctx.props.includes.slice(0, 3) : [];
    if (items.length === 0) {
      includesList.style.display = 'none';
    } else {
      includesList.style.display = '';
      items.forEach((text, index) => {
        const li = document.createElement('li');
        li.className = 'includes-item';

        const iconBox = document.createElement('span');
        iconBox.className = 'includes-icon';
        renderIconSvg(iconBox, 'check');

        const label = document.createElement('span');
        label.textContent = String(text);

        li.appendChild(iconBox);
        li.appendChild(label);
        includesList.appendChild(li);

        tl.animate(
          li,
          [
            { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ],
          { delay: 420 + index * 140, duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' },
        );
      });
    }
  }

  if (card) {
    tl.animate(
      card,
      [
        { opacity: 0, transform: 'translate3d(0, 40px, 0) scale(0.96)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (badge && ctx.props?.discountBadge) {
    tl.animate(
      badge,
      [
        { opacity: 0, transform: 'scale(0.8) rotate(-6deg)' },
        { opacity: 1, transform: 'scale(1) rotate(-2deg)' },
      ],
      { delay: 140, duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (strike && ctx.props?.oldPrice) {
    tl.animate(
      strike,
      [
        { transform: 'scaleX(0)' },
        { transform: 'scaleX(1)' },
      ],
      { delay: 240, duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (newPrice) {
    tl.animate(
      newPrice,
      [
        { opacity: 0, transform: 'scale(0.84)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { delay: 280, duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (note && ctx.props?.note) {
    tl.animate(
      note,
      [
        { opacity: 0, transform: 'translate3d(0, 14px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 560, duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
}

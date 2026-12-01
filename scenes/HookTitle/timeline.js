import { mountProductStage } from '../_shared/product-stage.js';
import { attachSceneTransition, populateSceneSlots, resolveSceneRoot } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const sectionEl = resolveSceneRoot(ctx, 'HookTitle');
  if (!sectionEl) return;

  const props = ctx.props || {};
  populateSceneSlots(sectionEl, props, ctx.assets);
  attachSceneTransition(tl, sectionEl, ctx.transitionIn || 'fade');

  const bgImg = sectionEl.querySelector('.hook-bg-img');
  if (bgImg && !props.assetId && typeof bgImg.remove === 'function') {
    bgImg.remove();
  }

  const kickerWrap = sectionEl.querySelector('.hook-kicker-wrap');
  if (kickerWrap && !props.kicker) {
    kickerWrap.style.display = 'none';
  } else if (kickerWrap) {
    tl.animate(
      kickerWrap,
      [
        { opacity: 0, transform: 'translate3d(0, -24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 380, delay: 40, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  const headlineEl = sectionEl.querySelector('[data-slot="headline"]');
  if (headlineEl) {
    const words = String(props.headline || '').trim().split(/\s+/).filter(Boolean);
    const emphasisSet = new Set(
      Array.isArray(props.emphasisWords)
        ? props.emphasisWords.map((w) => String(w).toLowerCase())
        : [],
    );

    headlineEl.textContent = '';
    words.forEach((word, idx) => {
      const span = document.createElement('span');
      span.className = 'hook-word';
      const bare = word.replace(/[.,!?:;—–-]+/g, '').toLowerCase();
      if (emphasisSet.has(bare)) {
        span.classList.add('is-emphasis');
      }
      span.textContent = word;
      headlineEl.appendChild(span);

      tl.animate(
        span,
        [
          { opacity: 0, transform: 'translate3d(0, 34px, 0) scale(0.95)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        {
          duration: 380,
          delay: 120 + idx * 75,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        },
      );
    });
  }

  if (bgImg && props.assetId) {
    tl.animate(
      bgImg,
      [
        { transform: 'scale(1.06)' },
        { transform: 'scale(1.0)' },
      ],
      { duration: Math.max(800, tl.duration * 1000), delay: 0, easing: 'ease-out' },
    );
  }

  mountProductStage(tl, ctx, {
    defaultPlacement: 'hero',
    allowedPlacements: ['hero', 'side', 'inset', 'backdrop'],
    activeClassTarget: sectionEl,
  });
}

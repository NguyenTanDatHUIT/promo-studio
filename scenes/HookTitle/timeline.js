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
      { duration: 280, delay: 20, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  const headlineEl = sectionEl.querySelector('[data-slot="headline"]');
  if (headlineEl) {
    const normalizeWord = (w) =>
      String(w ?? '')
        .replace(/[.,!?:;—–\-¿¡"'()[\]]+/g, '')
        .toLowerCase();
    const words = String(props.headline || '').trim().split(/\s+/).filter(Boolean);
    const emphasisSet = new Set(
      Array.isArray(props.emphasisWords)
        ? props.emphasisWords.map(normalizeWord).filter(Boolean)
        : [],
    );

    const maxStaggerMs = Math.min(180, Math.max(60, Math.round(tl.duration * 1000 * 0.09)));
    const stepDelayMs =
      words.length > 1 ? Math.min(36, Math.floor(maxStaggerMs / (words.length - 1))) : 0;
    const wordDurationMs = 200;

    headlineEl.textContent = '';
    words.forEach((word, idx) => {
      const span = document.createElement('span');
      span.className = 'hook-word';
      const bare = normalizeWord(word);
      if (emphasisSet.has(bare) || emphasisSet.has(word.toLowerCase())) {
        span.classList.add('is-emphasis');
      }
      span.textContent = word;
      headlineEl.appendChild(span);

      tl.animate(
        span,
        [
          { opacity: 0, transform: 'translate3d(0, 26px, 0) scale(0.96)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        {
          duration: wordDurationMs,
          delay: 40 + idx * stepDelayMs,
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

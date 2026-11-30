import { attachSceneTransition, easeInOutCubic, populateSceneSlots } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const sectionEl = ctx.rootEl || document.querySelector('[data-scene="BeforeAfter"]');
  if (!sectionEl) return;

  const props = ctx.props || {};
  populateSceneSlots(sectionEl, props, ctx.assets);
  attachSceneTransition(tl, sectionEl, ctx.transitionIn || 'fade');

  const stageEl = sectionEl.querySelector('.ba-stage');
  if (stageEl) {
    tl.animate(
      stageEl,
      [
        { opacity: 0, transform: 'translate3d(0, 26px, 0) scale(0.97)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 420, delay: 40, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  const afterLayer = sectionEl.querySelector('.ba-after-layer');
  const dividerEl = sectionEl.querySelector('.ba-divider');
  const sweepStart = 0.45;
  const sweepEnd = Math.max(sweepStart + 0.6, tl.duration - 0.35);

  tl.onSeek((t) => {
    const raw = (t - sweepStart) / (sweepEnd - sweepStart);
    const p = easeInOutCubic(raw);
    const revealPct = 14 + p * 74; // 14% -> 88%
    const rightClipPct = 100 - revealPct;

    if (afterLayer) {
      afterLayer.style.clipPath = `inset(0 ${rightClipPct.toFixed(2)}% 0 0)`;
    }
    if (dividerEl) {
      dividerEl.style.left = `${revealPct.toFixed(2)}%`;
    }
  });
}

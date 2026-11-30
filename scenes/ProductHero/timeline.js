import { attachSceneTransition, populateSceneSlots } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const sectionEl = ctx.rootEl || document.querySelector('[data-scene="ProductHero"]');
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

  const imgEl = sectionEl.querySelector('.hero-product-img');
  const haloEl = sectionEl.querySelector('.hero-halo');
  const durMs = Math.max(1000, (tl.duration - 0.2) * 1000);

  if (imgEl) {
    tl.animate(
      imgEl,
      [
        { opacity: 0, transform: 'translate3d(0, 32px, 0) scale(0.92)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)', offset: 0.2 },
        { opacity: 1, transform: 'translate3d(0, -10px, 0) scale(1.04)' },
      ],
      { duration: durMs, delay: 100, easing: 'ease-out' },
    );
  }
  if (haloEl) {
    tl.animate(
      haloEl,
      [
        { opacity: 0.4, transform: 'scale(0.86)' },
        { opacity: 1, transform: 'scale(1.06)', offset: 0.5 },
        { opacity: 0.9, transform: 'scale(1)' },
      ],
      { duration: durMs, delay: 80, easing: 'ease-out' },
    );
  }
}

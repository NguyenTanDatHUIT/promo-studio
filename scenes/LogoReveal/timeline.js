import {
  attachSceneTransition,
  clamp01,
  easeInOutCubic,
  populateSceneSlots,
} from '../_shared/timeline.js';

export function build(tl, ctx) {
  const root = ctx.rootEl || document;
  const section = root.querySelector('[data-scene="LogoReveal"]');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const ring = section.querySelector('.logo-ring');
  const frame = section.querySelector('.logo-frame');
  const tagline = section.querySelector('.logo-tagline');

  if (frame) {
    tl.animate(
      frame,
      [
        { opacity: 0, transform: 'scale(0.84)', clipPath: 'inset(0 100% 0 0)' },
        { opacity: 1, transform: 'scale(1)', clipPath: 'inset(0 0% 0 0)' },
      ],
      { duration: 540, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (tagline && ctx.props?.tagline) {
    tl.animate(
      tagline,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 320, duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  const ringEnd = Math.max(0.8, tl.duration - 0.25);
  tl.onSeek((localT) => {
    if (!ring) return;
    const p = easeInOutCubic(clamp01(localT / ringEnd));
    const scale = 0.85 + 0.28 * Math.sin(p * Math.PI);
    const opacity = 0.35 + 0.65 * Math.sin(p * Math.PI);
    ring.style.transform = `scale(${scale.toFixed(4)})`;
    ring.style.opacity = opacity.toFixed(4);
  });
}

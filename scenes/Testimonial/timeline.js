import { attachSceneTransition, populateSceneSlots } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const root = ctx.rootEl || document;
  const section = root.querySelector('[data-scene="Testimonial"]');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const card = section.querySelector('.testimonial-card');
  const mark = section.querySelector('.quote-mark');
  const quote = section.querySelector('.quote-text');
  const authorRow = section.querySelector('.author-row');

  if (card) {
    tl.animate(
      card,
      [
        { opacity: 0, transform: 'translate3d(0, 36px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (mark) {
    tl.animate(
      mark,
      [
        { opacity: 0, transform: 'scale(0.75)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { delay: 120, duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (quote) {
    tl.animate(
      quote,
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 220, duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (authorRow) {
    tl.animate(
      authorRow,
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 420, duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
}

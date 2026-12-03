import { attachSceneTransition, easeInOutCubic, populateSceneSlots } from '../_shared/timeline.js';

export function build(tl, ctx) {
  const sectionEl = ctx.rootEl || document.querySelector('[data-scene="ScreenshotShowcase"]');
  if (!sectionEl) return;

  const props = ctx.props || {};
  populateSceneSlots(sectionEl, props, ctx.assets);
  attachSceneTransition(tl, sectionEl, ctx.transitionIn || 'slide');

  const frameEl = sectionEl.querySelector('.shot-frame');
  if (frameEl) {
    frameEl.setAttribute('data-device', props.device || 'browser');
    tl.animate(
      frameEl,
      [
        { opacity: 0, transform: 'translate3d(0, 42px, 0) scale(0.96)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 450, delay: 40, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }

  const imgEl = sectionEl.querySelector('.shot-img');
  const viewportEl = sectionEl.querySelector('.shot-viewport');
  const highlightEl = sectionEl.querySelector('.shot-highlight');

  if (highlightEl && props.highlight) {
    const h = props.highlight;
    highlightEl.style.display = 'block';
    highlightEl.style.left = `${(h.x * 100).toFixed(2)}%`;
    highlightEl.style.top = `${(h.y * 100).toFixed(2)}%`;
    highlightEl.style.width = `${(h.w * 100).toFixed(2)}%`;
    highlightEl.style.height = `${(h.h * 100).toFixed(2)}%`;

    tl.animate(
      highlightEl,
      [
        { opacity: 0, transform: 'scale(0.94)' },
        { opacity: 1, transform: 'scale(1.03)', offset: 0.45 },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 900, delay: 900, easing: 'ease-out' },
    );
  }

  const scrollStart = 0.5;
  const scrollEnd = Math.max(scrollStart + 0.8, tl.duration - 0.35);

  tl.onSeek((t) => {
    if (!imgEl || !viewportEl) return;
    const raw = (t - scrollStart) / (scrollEnd - scrollStart);
    const p = easeInOutCubic(raw);
    const extraHeight = Math.max(0, imgEl.offsetHeight - viewportEl.clientHeight);
    // Ảnh dài (landing page) cuộn xa hơn, tối đa 2.5 lần chiều cao khung để vẫn đọc được.
    const maxShift = extraHeight > 0 ? Math.min(extraHeight, viewportEl.clientHeight * 2.5) : 0;
    imgEl.style.transform = `translate3d(0, -${(maxShift * p).toFixed(2)}px, 0)`;
  });
}

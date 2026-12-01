import { mountProductStage } from '../_shared/product-stage.js';
import {
  attachSceneTransition,
  clamp01,
  easeOutCubic,
  populateSceneSlots,
  resolveSceneRoot,
} from '../_shared/timeline.js';

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'StepsHowItWorks');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const stageResult = mountProductStage(tl, ctx, {
    defaultPlacement: 'side',
    allowedPlacements: ['hero', 'side', 'inset', 'backdrop'],
    activeClassTarget: section,
  });

  const titleEl = section.querySelector('.steps-title');
  const connector = section.querySelector('.steps-connector');
  const listEl = section.querySelector('[data-steps-list]');
  const steps = Array.isArray(ctx.props?.steps) ? ctx.props.steps.slice(0, 4) : [];

  if (titleEl && ctx.props?.title) {
    tl.animate(
      titleEl,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (listEl) {
    listEl.textContent = '';
    listEl.style.setProperty('--step-count', String(Math.max(2, steps.length)));

    steps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = 'step-card';

      const num = document.createElement('span');
      num.className = 'step-num';
      num.textContent = String(idx + 1);

      const body = document.createElement('div');
      body.className = 'step-body';

      const label = document.createElement('div');
      label.className = 'step-label';
      label.textContent = String(step.label ?? '');
      body.appendChild(label);

      if (step.detail) {
        const detail = document.createElement('div');
        detail.className = 'step-detail';
        detail.textContent = String(step.detail);
        body.appendChild(detail);
      }

      li.appendChild(num);
      li.appendChild(body);
      listEl.appendChild(li);

      const delay = 180 + idx * 240;
      tl.animate(
        li,
        [
          { opacity: 0, transform: 'translate3d(0, 26px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { delay, duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );

      tl.animate(
        num,
        [
          { transform: 'scale(0.65)' },
          { transform: 'scale(1.08)', offset: 0.7 },
          { transform: 'scale(1)' },
        ],
        { delay: delay + 60, duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    });
  }

  const isHorizontal =
    ctx.format === '16:9' && (!stageResult.active || stageResult.placement === 'backdrop');
  const lineStart = 0.2;
  const lineEnd = Math.max(lineStart + 0.6, Math.min(tl.duration - 0.5, 0.2 + steps.length * 0.35));

  tl.onSeek((localT) => {
    if (!connector) return;
    const p = easeOutCubic(clamp01((localT - lineStart) / (lineEnd - lineStart)));
    connector.style.transform = isHorizontal
      ? `scaleX(${p.toFixed(4)})`
      : `scaleY(${p.toFixed(4)})`;
  });
}

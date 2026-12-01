import { mountProductStage } from '../_shared/product-stage.js';
import {
  attachSceneTransition,
  clamp01,
  easeOutCubic,
  formatLocaleNumber,
  populateSceneSlots,
  resolveSceneRoot,
} from '../_shared/timeline.js';

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'StatCounter');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  mountProductStage(tl, ctx, {
    defaultPlacement: 'side',
    allowedPlacements: ['hero', 'side', 'inset', 'backdrop'],
    activeClassTarget: section,
  });

  const card = section.querySelector('.stat-card');
  const numEl = section.querySelector('[data-stat-number]');
  const suffixEl = section.querySelector('.stat-suffix');
  const labelEl = section.querySelector('.stat-label');

  const rawValue = ctx.props?.value ?? 0;
  const numericTarget = typeof rawValue === 'number' ? rawValue : Number(String(rawValue).replace(/\s+/g, ''));
  const isNumeric = Number.isFinite(numericTarget) && String(rawValue).trim() !== '';
  const fromValue = Number.isFinite(Number(ctx.props?.from)) ? Number(ctx.props.from) : 0;

  if (card) {
    tl.animate(
      card,
      [
        { opacity: 0, transform: 'translate3d(0, 48px, 0) scale(0.95)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (labelEl) {
    tl.animate(
      labelEl,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 220, duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  if (suffixEl && ctx.props?.suffix) {
    tl.animate(
      suffixEl,
      [
        { opacity: 0, transform: 'scale(0.75)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { delay: 360, duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  const countStart = 0.15;
  const countEnd = Math.max(countStart + 0.6, Math.min(tl.duration - 0.55, tl.duration * 0.68));

  tl.onSeek((localT) => {
    if (!numEl) return;
    if (!isNumeric) {
      numEl.textContent = String(rawValue);
      return;
    }
    const progress = easeOutCubic(clamp01((localT - countStart) / (countEnd - countStart)));
    const current = fromValue + (numericTarget - fromValue) * progress;
    const hasDecimal = !Number.isInteger(numericTarget);
    const rounded = hasDecimal ? Math.round(current * 10) / 10 : Math.round(current);
    numEl.textContent = formatLocaleNumber(rounded, ctx.lang);
  });
}

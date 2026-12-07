import {
  createSvgEl,
  fitSvgTextBox,
  formatTraceStepPresentation,
  resolveStepProgress,
} from '../_shared/code-highlight.js';
import {
  attachSceneTransition,
  clamp01,
  easeOutCubic,
  populateSceneSlots,
  resolveSceneRoot,
} from '../_shared/timeline.js';

function parseNumericValue(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const str = String(raw ?? '').trim();
  if (!str) return NaN;
  const direct = Number(str);
  if (Number.isFinite(direct)) return direct;
  const match = /-?\d+(?:\.\d+)?/.exec(str);
  return match ? Number(match[0]) : NaN;
}

function resolveCellVisual(state) {
  switch (state) {
    case 'found':
      return {
        fill: 'var(--c-primary)',
        stroke: 'var(--c-accent)',
        strokeWidth: '5',
        dash: '',
        textFill: 'var(--c-on-primary)',
        barFill: 'var(--c-accent)',
        barOpacity: '0.92',
        opacity: '1',
        lift: -8,
        halo: true,
      };
    case 'active':
      return {
        fill: 'var(--c-primary)',
        stroke: 'var(--c-primary)',
        strokeWidth: '4',
        dash: '',
        textFill: 'var(--c-on-primary)',
        barFill: 'var(--c-primary)',
        barOpacity: '0.88',
        opacity: '1',
        lift: -5,
        halo: false,
      };
    case 'compare':
      return {
        fill: 'color-mix(in srgb, var(--c-accent) 18%, var(--c-bg-2))',
        stroke: 'var(--c-accent)',
        strokeWidth: '4.5',
        dash: '',
        textFill: 'var(--c-text)',
        barFill: 'var(--c-accent)',
        barOpacity: '0.88',
        opacity: '1',
        lift: -4,
        halo: false,
      };
    case 'swap':
      return {
        fill: 'color-mix(in srgb, var(--c-danger) 20%, var(--c-bg-2))',
        stroke: 'var(--c-danger)',
        strokeWidth: '5',
        dash: '',
        textFill: 'var(--c-text)',
        barFill: 'var(--c-danger)',
        barOpacity: '0.9',
        opacity: '1',
        lift: -9,
        halo: false,
      };
    case 'sorted':
      return {
        fill: 'color-mix(in srgb, var(--c-primary) 18%, var(--c-bg-2))',
        stroke: 'var(--c-primary)',
        strokeWidth: '3.5',
        dash: '',
        textFill: 'var(--c-text)',
        barFill: 'var(--c-primary)',
        barOpacity: '0.82',
        opacity: '1',
        lift: 0,
        halo: false,
      };
    case 'eliminated':
      return {
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-muted)',
        strokeWidth: '2',
        dash: '6 5',
        textFill: 'var(--c-muted)',
        barFill: 'var(--c-muted)',
        barOpacity: '0.28',
        opacity: '0.38',
        lift: 0,
        halo: false,
      };
    default:
      return {
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-muted)',
        strokeWidth: '2.5',
        dash: '',
        textFill: 'var(--c-text)',
        barFill: 'var(--c-primary)',
        barOpacity: '0.35',
        opacity: '1',
        lift: 0,
        halo: false,
      };
  }
}

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'AlgoArrayTrace');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const props = ctx.props || {};
  const lang = ctx.lang === 'en' ? 'en' : 'vi';
  const isWide = ctx.format === '16:9';

  const items = Array.isArray(props.items) && props.items.length >= 2
    ? props.items.slice(0, 10)
    : [
        { label: '2', value: 2 },
        { label: '5', value: 5 },
        { label: '8', value: 8 },
      ];
  const steps = Array.isArray(props.steps) && props.steps.length > 0
    ? props.steps.slice(0, 8)
    : [{ caption: props.title || '' }];

  const titleEl = section.querySelector('.algo-arr-title');
  const stageEl = section.querySelector('[data-arr-stage]');
  const captionCardEl = section.querySelector('.algo-arr-caption-card');
  const captionEl = section.querySelector('[data-arr-caption]');

  if (captionEl) {
    captionEl.textContent = formatTraceStepPresentation(
      steps,
      0,
      steps[0]?.caption ?? '',
      lang,
    ).cleanText;
  }

  if (titleEl) {
    tl.animate(
      titleEl,
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
  if (stageEl) {
    tl.animate(
      stageEl,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 90, duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
  if (captionCardEl) {
    tl.animate(
      captionCardEl,
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 160, duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  const vw = isWide ? 1640 : 880;
  const vh = isWide ? 490 : 620;
  const count = items.length;

  const monoFamily = "var(--f-mono, 'Cascadia Mono', 'Consolas', 'Be Vietnam Pro', monospace)";
  const headingFamily = "var(--f-heading), sans-serif";

  // Precompute effective labels and numeric values across all steps so swaps persist
  // across subsequent steps unless explicitly overridden by a later step.values.
  const baseNums = items.map((it) => {
    if (typeof it.value === 'number' && Number.isFinite(it.value)) return it.value;
    return parseNumericValue(it.label);
  });

  const effectiveLabelsByStep = [];
  const effectiveNumsByStep = [];
  let runningLabels = items.map((it) => String(it.label ?? ''));
  let runningNums = baseNums.map((n) => (Number.isFinite(n) ? n : NaN));

  for (let s = 0; s < steps.length; s += 1) {
    const stVals = Array.isArray(steps[s]?.values) ? steps[s].values : null;
    if (stVals && stVals.length > 0) {
      runningLabels = runningLabels.map((prevLbl, idx) => {
        const raw = stVals[idx];
        return raw !== undefined && raw !== null && String(raw).trim() !== ''
          ? String(raw)
          : prevLbl;
      });
      runningNums = runningLabels.map((lbl, idx) => {
        const raw = stVals[idx];
        if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
          const parsed = parseNumericValue(raw);
          if (Number.isFinite(parsed)) return parsed;
        }
        const parsedLbl = parseNumericValue(lbl);
        if (Number.isFinite(parsedLbl)) return parsedLbl;
        if (Number.isFinite(runningNums[idx])) return runningNums[idx];
        return typeof items[idx]?.value === 'number' && Number.isFinite(items[idx].value)
          ? items[idx].value
          : NaN;
      });
    }
    effectiveLabelsByStep.push(runningLabels.slice());
    effectiveNumsByStep.push(runningNums.slice());
  }

  const hasBars =
    baseNums.some((n) => Number.isFinite(n)) ||
    effectiveNumsByStep.some((row) => row.some((n) => Number.isFinite(n)));
  const globalMaxAbs = Math.max(
    1,
    ...effectiveNumsByStep.flat().map((n) => (Number.isFinite(n) ? Math.abs(n) : 0)),
  );

  // Compute array geometry
  const padX = isWide ? 56 : 24;
  const availW = vw - padX * 2;
  const gap = count >= 9 ? (isWide ? 14 : 8) : count >= 7 ? (isWide ? 20 : 12) : isWide ? 26 : 16;
  const maxCellW = isWide ? 156 : 120;
  const cellW = Math.min(maxCellW, Math.floor((availW - gap * (count - 1)) / count));
  const totalRowW = cellW * count + gap * (count - 1);
  const startX = Math.floor((vw - totalRowW) / 2);

  const cellH = isWide ? 104 : count >= 9 ? 84 : 98;
  const cellY = hasBars ? (isWide ? 196 : 284) : isWide ? 168 : 224;
  const barMaxH = isWide ? 104 : 144;
  const barBottomY = cellY - 12;
  const indexY = cellY + cellH + (isWide ? 32 : 38);
  const pointerBaseY = indexY + (isWide ? 44 : 56);

  const cellFontSize = count >= 9 && !isWide ? 26 : isWide ? 34 : 31;
  const idxFontSize = isWide ? 23 : 22;

  let stepTextEl = null;
  let statusRectEl = null;
  let statusTextEl = null;
  let pointersLayer = null;
  const cellRefs = [];

  if (stageEl) {
    stageEl.textContent = '';
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${vw} ${vh}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    // Top Meta Strip: Step counter + targetLabel + statusBadge
    const stepPillW = isWide ? 210 : 190;
    svg.appendChild(
      createSvgEl('rect', {
        x: 20,
        y: 14,
        width: stepPillW,
        height: 46,
        rx: 23,
        fill: 'var(--c-primary)',
      }),
    );
    stepTextEl = createSvgEl(
      'text',
      {
        x: 20 + stepPillW / 2,
        y: 44,
        'text-anchor': 'middle',
        fill: 'var(--c-on-primary)',
        'font-family': headingFamily,
        'font-size': '22',
        'font-weight': '800',
      },
      '',
    );
    svg.appendChild(stepTextEl);

    if (props.targetLabel) {
      const targetStr = String(props.targetLabel);
      const tW = Math.min(isWide ? 480 : 350, Math.max(190, targetStr.length * 15 + 48));
      const tX = 20 + stepPillW + 14;
      svg.appendChild(
        createSvgEl('rect', {
          x: tX,
          y: 14,
          width: tW,
          height: 46,
          rx: 23,
          fill: 'var(--c-bg-2)',
          stroke: 'var(--c-primary)',
          'stroke-opacity': '0.4',
          'stroke-width': '2',
        }),
      );
      const tLabelEl = createSvgEl(
        'text',
        {
          x: tX + tW / 2,
          y: 44,
          'text-anchor': 'middle',
          fill: 'var(--c-primary)',
          'font-family': monoFamily,
          'font-size': '22',
          'font-weight': '700',
        },
        targetStr,
      );
      fitSvgTextBox(tLabelEl, targetStr, tW - 30, 22, true);
      svg.appendChild(tLabelEl);
    }

    const statusW = isWide ? 360 : 284;
    const statusX = vw - 20 - statusW;
    statusRectEl = createSvgEl('rect', {
      x: statusX,
      y: 14,
      width: statusW,
      height: 46,
      rx: 23,
      fill: 'var(--c-bg-2)',
      stroke: 'var(--c-accent)',
      'stroke-width': '2.5',
    });
    statusTextEl = createSvgEl(
      'text',
      {
        x: statusX + statusW / 2,
        y: 44,
        'text-anchor': 'middle',
        fill: 'var(--c-text)',
        'font-family': monoFamily,
        'font-size': '21',
        'font-weight': '700',
      },
      '',
    );
    svg.appendChild(statusRectEl);
    svg.appendChild(statusTextEl);

    // Array Cells + Bars + Indices
    const cellsLayer = createSvgEl('g');
    for (let i = 0; i < count; i += 1) {
      const x = startX + i * (cellW + gap);
      const cx = x + cellW / 2;

      const group = createSvgEl('g');

      let barEl = null;
      if (hasBars) {
        barEl = createSvgEl('rect', {
          x: x + Math.max(6, Math.floor(cellW * 0.18)),
          y: barBottomY - 24,
          width: Math.max(12, cellW - 2 * Math.max(6, Math.floor(cellW * 0.18))),
          height: 24,
          rx: 8,
          fill: 'var(--c-primary)',
          'fill-opacity': '0.32',
        });
        group.appendChild(barEl);
      }

      const haloEl = createSvgEl('rect', {
        x: x - 6,
        y: cellY - 6,
        width: cellW + 12,
        height: cellH + 12,
        rx: 22,
        fill: 'none',
        stroke: 'var(--c-accent)',
        'stroke-width': '3.5',
        opacity: '0',
      });
      group.appendChild(haloEl);

      const boxEl = createSvgEl('rect', {
        x,
        y: cellY,
        width: cellW,
        height: cellH,
        rx: 16,
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-muted)',
        'stroke-width': '2.5',
      });
      group.appendChild(boxEl);

      const valEl = createSvgEl(
        'text',
        {
          x: cx,
          y: cellY + cellH / 2 + cellFontSize * 0.35,
          'text-anchor': 'middle',
          fill: 'var(--c-text)',
          'font-family': monoFamily,
          'font-size': String(cellFontSize),
          'font-weight': '800',
        },
        String(items[i]?.label ?? ''),
      );
      fitSvgTextBox(valEl, items[i]?.label ?? '', cellW - 14, cellFontSize, true);
      group.appendChild(valEl);

      const idxEl = createSvgEl(
        'text',
        {
          x: cx,
          y: indexY,
          'text-anchor': 'middle',
          fill: 'var(--c-muted)',
          'font-family': monoFamily,
          'font-size': String(idxFontSize),
          'font-weight': '700',
        },
        `[${i}]`,
      );
      group.appendChild(idxEl);

      cellsLayer.appendChild(group);
      cellRefs.push({ x, cx, group, barEl, haloEl, boxEl, valEl, idxEl });
    }
    svg.appendChild(cellsLayer);

    // Dynamic Pointers Layer
    pointersLayer = createSvgEl('g');
    svg.appendChild(pointersLayer);

    // Compact Legend at Bottom (matches resolveCellVisual swatches across light & dark themes)
    const legendItems =
      lang === 'en'
        ? [
            {
              label: 'Compare',
              color: 'var(--c-accent)',
              fill: 'color-mix(in srgb, var(--c-accent) 18%, var(--c-bg-2))',
            },
            { label: 'Active / Found', color: 'var(--c-primary)', fill: 'var(--c-primary)' },
            {
              label: 'Swap',
              color: 'var(--c-danger)',
              fill: 'color-mix(in srgb, var(--c-danger) 20%, var(--c-bg-2))',
            },
            {
              label: 'Sorted',
              color: 'var(--c-primary)',
              fill: 'color-mix(in srgb, var(--c-primary) 18%, var(--c-bg-2))',
            },
            {
              label: 'Eliminated',
              color: 'var(--c-muted)',
              fill: 'var(--c-bg-2)',
              dash: '4 3',
              dim: true,
            },
          ]
        : [
            {
              label: 'So sánh',
              color: 'var(--c-accent)',
              fill: 'color-mix(in srgb, var(--c-accent) 18%, var(--c-bg-2))',
            },
            { label: 'Đang xét', color: 'var(--c-primary)', fill: 'var(--c-primary)' },
            {
              label: 'Hoán đổi',
              color: 'var(--c-danger)',
              fill: 'color-mix(in srgb, var(--c-danger) 20%, var(--c-bg-2))',
            },
            {
              label: 'Đã xếp',
              color: 'var(--c-primary)',
              fill: 'color-mix(in srgb, var(--c-primary) 18%, var(--c-bg-2))',
            },
            {
              label: 'Đã loại',
              color: 'var(--c-muted)',
              fill: 'var(--c-bg-2)',
              dash: '4 3',
              dim: true,
            },
          ];

    const legendY = vh - 22;
    const legendFont = isWide ? 19 : 18;
    const legendGap = isWide ? 42 : 24;
    const itemWidths = legendItems.map((leg) => 28 + Math.ceil(leg.label.length * legendFont * 0.56));
    const totalLegendW =
      itemWidths.reduce((sum, w) => sum + w, 0) + legendGap * Math.max(0, legendItems.length - 1);
    let cursorX = Math.max(20, Math.floor((vw - totalLegendW) / 2));

    legendItems.forEach((leg, li) => {
      const lx = cursorX;
      const g = createSvgEl('g', { opacity: leg.dim ? '0.68' : '0.96' });
      const swatchAttrs = {
        x: lx,
        y: legendY - 16,
        width: 20,
        height: 20,
        rx: 6,
        fill: leg.fill,
        stroke: leg.color,
        'stroke-width': '3',
      };
      if (leg.dash) {
        swatchAttrs['stroke-dasharray'] = leg.dash;
      }
      g.appendChild(createSvgEl('rect', swatchAttrs));
      g.appendChild(
        createSvgEl(
          'text',
          {
            x: lx + 28,
            y: legendY + 1,
            fill: 'var(--c-muted)',
            'font-family': headingFamily,
            'font-size': String(legendFont),
            'font-weight': '700',
          },
          leg.label,
        ),
      );
      svg.appendChild(g);
      cursorX += itemWidths[li] + legendGap;
    });

    stageEl.appendChild(svg);
  }

  tl.onSeek((localT) => {
    const { index: stepIdx, stepProgress } = resolveStepProgress(
      steps.length,
      localT,
      tl.duration,
      ctx.lineTimings,
    );
    const step = steps[stepIdx] || steps[0] || {};
    const prevStep = stepIdx > 0 ? steps[stepIdx - 1] : null;
    const enterEase = easeOutCubic(clamp01(stepProgress * 3.2));

    const stepPres = formatTraceStepPresentation(steps, stepIdx, step.caption ?? '', lang);

    if (captionEl) {
      captionEl.textContent = stepPres.cleanText;
    }

    if (stepTextEl) {
      stepTextEl.textContent = stepPres.badgeLabel;
    }

    if (statusRectEl && statusTextEl) {
      const badge = String(step.statusBadge ?? '').trim();
      if (badge) {
        statusRectEl.setAttribute('opacity', '1');
        statusTextEl.setAttribute('opacity', '1');
        statusTextEl.textContent = badge;
        fitSvgTextBox(statusTextEl, badge, (isWide ? 360 : 284) - 28, 21, true);
      } else {
        statusRectEl.setAttribute('opacity', '0');
        statusTextEl.setAttribute('opacity', '0');
        statusTextEl.textContent = '';
      }
    }

    // Resolve effective labels & numeric values for proportional bars (carrying forward swaps)
    const curLabels = effectiveLabelsByStep[stepIdx] || items.map((it) => String(it.label ?? ''));
    const curNums = effectiveNumsByStep[stepIdx] || baseNums;
    const maxAbs = Math.max(
      globalMaxAbs,
      ...curNums.map((n) => (Number.isFinite(n) ? Math.abs(n) : 0)),
    );

    for (let i = 0; i < cellRefs.length; i += 1) {
      const ref = cellRefs[i];
      const st = (Array.isArray(step.states) && step.states[i]) || 'default';
      const vis = resolveCellVisual(st);
      const liftY = vis.lift * enterEase;

      ref.group.setAttribute('opacity', vis.opacity);
      ref.boxEl.setAttribute('y', (cellY + liftY).toFixed(1));
      ref.boxEl.setAttribute('fill', vis.fill);
      ref.boxEl.setAttribute('stroke', vis.stroke);
      ref.boxEl.setAttribute('stroke-width', vis.strokeWidth);
      if (vis.dash) {
        ref.boxEl.setAttribute('stroke-dasharray', vis.dash);
      } else if (typeof ref.boxEl.removeAttribute === 'function') {
        ref.boxEl.removeAttribute('stroke-dasharray');
      }

      ref.valEl.setAttribute('y', (cellY + liftY + cellH / 2 + cellFontSize * 0.35).toFixed(1));
      ref.valEl.setAttribute('fill', vis.textFill);
      ref.valEl.textContent = curLabels[i];
      fitSvgTextBox(ref.valEl, curLabels[i], cellW - 14, cellFontSize, true);

      if (vis.halo) {
        const pulse = 0.45 + 0.35 * Math.sin(localT * Math.PI * 3);
        ref.haloEl.setAttribute('y', (cellY + liftY - 6).toFixed(1));
        ref.haloEl.setAttribute('opacity', pulse.toFixed(2));
      } else {
        ref.haloEl.setAttribute('opacity', '0');
      }

      if (ref.barEl && hasBars) {
        const numVal = Number.isFinite(curNums[i])
          ? curNums[i]
          : typeof items[i]?.value === 'number' && Number.isFinite(items[i].value)
            ? items[i].value
            : 0;
        const ratio = Math.max(0.14, Math.min(1, Math.abs(numVal) / maxAbs));
        const bh = Math.round(barMaxH * ratio);
        ref.barEl.setAttribute('y', (barBottomY + liftY - bh).toFixed(1));
        ref.barEl.setAttribute('height', String(bh));
        ref.barEl.setAttribute('fill', vis.barFill);
        ref.barEl.setAttribute('fill-opacity', vis.barOpacity);
      }
    }

    // Render pointers (combining co-located pointers cleanly and interpolating moves)
    if (pointersLayer) {
      pointersLayer.textContent = '';
      const rawPointers = Array.isArray(step.pointers) ? step.pointers : [];
      const prevMap = new Map();
      if (prevStep && Array.isArray(prevStep.pointers)) {
        for (const p of prevStep.pointers) {
          if (p && p.name && Number.isInteger(p.index)) {
            prevMap.set(String(p.name), p.index);
          }
        }
      }

      // Group pointers that share the exact same target index
      const byIndex = new Map();
      for (const p of rawPointers) {
        if (!p || typeof p.index !== 'number') continue;
        const clampedIdx = Math.max(0, Math.min(count - 1, Math.floor(p.index)));
        if (!byIndex.has(clampedIdx)) byIndex.set(clampedIdx, []);
        byIndex.get(clampedIdx).push(String(p.name ?? 'ptr'));
      }

      for (const [targetIdx, names] of byIndex.entries()) {
        const targetRef = cellRefs[targetIdx];
        if (!targetRef) continue;

        // If single pointer existed in prevStep, glide smoothly from prev cell
        let drawX = targetRef.cx;
        if (names.length === 1 && prevMap.has(names[0])) {
          const prevIdx = Math.max(0, Math.min(count - 1, prevMap.get(names[0])));
          const prevRef = cellRefs[prevIdx];
          if (prevRef && prevIdx !== targetIdx) {
            drawX = prevRef.cx + (targetRef.cx - prevRef.cx) * enterEase;
          }
        }

        const combinedLabel = names.join(' · ');
        const pillW = Math.max(66, Math.min(200, combinedLabel.length * 15 + 32));
        const pillH = 42;
        const pillX = Math.max(10, Math.min(vw - pillW - 10, drawX - pillW / 2));
        const arrowTipY = pointerBaseY - 22;
        const pillY = pointerBaseY - 8;

        const pg = createSvgEl('g');
        pg.appendChild(
          createSvgEl('polygon', {
            points: `${drawX - 9},${pillY + 2} ${drawX + 9},${pillY + 2} ${drawX},${arrowTipY}`,
            fill: 'var(--c-primary)',
          }),
        );
        pg.appendChild(
          createSvgEl('rect', {
            x: pillX,
            y: pillY,
            width: pillW,
            height: pillH,
            rx: 21,
            fill: 'var(--c-primary)',
          }),
        );
        const pText = createSvgEl(
          'text',
          {
            x: pillX + pillW / 2,
            y: pillY + 28,
            'text-anchor': 'middle',
            fill: 'var(--c-on-primary)',
            'font-family': monoFamily,
            'font-size': '21',
            'font-weight': '800',
          },
          combinedLabel,
        );
        fitSvgTextBox(pText, combinedLabel, pillW - 20, 21, true);
        pg.appendChild(pText);
        pointersLayer.appendChild(pg);
      }
    }
  });
}

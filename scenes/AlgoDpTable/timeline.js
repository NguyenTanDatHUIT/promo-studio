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

function resolveDpRoleVisual(role) {
  switch (role) {
    case 'target':
      return {
        fill: 'var(--c-primary)',
        stroke: 'var(--c-accent)',
        strokeWidth: '4.5',
        textFill: 'var(--c-on-primary)',
        halo: true,
      };
    case 'source':
      return {
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-accent)',
        strokeWidth: '4',
        textFill: 'var(--c-text)',
        halo: false,
      };
    case 'done':
      return {
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-primary)',
        strokeWidth: '3',
        textFill: 'var(--c-primary)',
        halo: false,
      };
    default:
      return {
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-muted)',
        strokeWidth: '2',
        textFill: 'var(--c-text)',
        halo: false,
      };
  }
}

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'AlgoDpTable');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const props = ctx.props || {};
  const lang = ctx.lang === 'en' ? 'en' : 'vi';
  const isWide = ctx.format === '16:9';

  const colHeaders = Array.isArray(props.colHeaders) && props.colHeaders.length >= 2
    ? props.colHeaders.slice(0, 8).map((c) => String(c ?? ''))
    : ['0', '1', '2'];
  const rowHeaders = Array.isArray(props.rowHeaders) && props.rowHeaders.length >= 1
    ? props.rowHeaders.slice(0, 6).map((r) => String(r ?? ''))
    : ['dp'];
  const steps = Array.isArray(props.steps) && props.steps.length > 0
    ? props.steps.slice(0, 8)
    : [{ caption: props.title || '', cells: [colHeaders.map(() => '0')] }];

  const titleEl = section.querySelector('.algo-dp-title');
  const stageEl = section.querySelector('[data-dp-stage]');
  const captionCardEl = section.querySelector('.algo-dp-caption-card');
  const captionEl = section.querySelector('[data-dp-caption]');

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
  const vh = isWide ? 504 : 670;
  const rows = rowHeaders.length;
  const cols = colHeaders.length;

  const monoFamily = "var(--f-mono, 'Cascadia Mono', 'Consolas', 'Be Vietnam Pro', monospace)";
  const headingFamily = "var(--f-heading), sans-serif";

  // Matrix layout bounds
  const topBandBottom = props.formula ? (isWide ? 76 : 118) : 68;
  const bottomBandTop = vh - 46;
  const availH = bottomBandTop - topBandBottom - 16;
  const availW = vw - 44;

  const rowHeaderW = isWide ? 156 : 122;
  const colHeaderH = isWide ? 54 : 52;
  const gap = rows >= 5 || cols >= 7 ? 8 : 12;

  const maxCellW = isWide ? 176 : 128;
  const maxCellH = rows === 1 ? (isWide ? 132 : 140) : isWide ? 82 : 84;

  const cellW = Math.min(
    maxCellW,
    Math.floor((availW - rowHeaderW - gap * cols) / cols),
  );
  const cellH = Math.min(
    maxCellH,
    Math.floor((availH - colHeaderH - gap * rows) / rows),
  );

  const totalTableW = rowHeaderW + cols * cellW + cols * gap;
  const totalTableH = colHeaderH + rows * cellH + rows * gap;
  const tableStartX = Math.floor((vw - totalTableW) / 2);
  const tableStartY = topBandBottom + Math.floor((availH - totalTableH) / 2);

  const cellFontSize = rows >= 5 || cols >= 7 ? (isWide ? 26 : 24) : isWide ? 32 : 29;
  const hdrFontSize = isWide ? 21 : 19;

  let stepBadgeText = null;
  let arrowsLayer = null;
  const gridRefs = [];

  if (stageEl) {
    stageEl.textContent = '';
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${vw} ${vh}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    // Top Strip: Step badge + Formula pill
    const stepW = 192;
    svg.appendChild(
      createSvgEl('rect', {
        x: 18,
        y: 12,
        width: stepW,
        height: 44,
        rx: 22,
        fill: 'var(--c-primary)',
      }),
    );
    stepBadgeText = createSvgEl(
      'text',
      {
        x: 18 + stepW / 2,
        y: 41,
        'text-anchor': 'middle',
        fill: 'var(--c-on-primary)',
        'font-family': headingFamily,
        'font-size': '21',
        'font-weight': '800',
      },
      '',
    );
    svg.appendChild(stepBadgeText);

    if (props.formula) {
      const fStr = String(props.formula);
      if (isWide) {
        const fW = Math.min(vw - stepW - 56, Math.max(340, fStr.length * 14 + 54));
        const fX = vw - 18 - fW;
        svg.appendChild(
          createSvgEl('rect', {
            x: fX,
            y: 12,
            width: fW,
            height: 44,
            rx: 22,
            fill: 'var(--c-bg-2)',
            stroke: 'var(--c-primary)',
            'stroke-opacity': '0.4',
            'stroke-width': '2',
          }),
        );
        const fEl = createSvgEl(
          'text',
          {
            x: fX + fW / 2,
            y: 41,
            'text-anchor': 'middle',
            fill: 'var(--c-primary)',
            'font-family': monoFamily,
            'font-size': '22',
            'font-weight': '700',
          },
          fStr,
        );
        fitSvgTextBox(fEl, fStr, fW - 34, 22, true);
        svg.appendChild(fEl);
      } else {
        // Full-width second pill row in 9:16 so 64-char recurrence formulas stay crystal clear
        const fX = 18;
        const fW = vw - 36;
        svg.appendChild(
          createSvgEl('rect', {
            x: fX,
            y: 64,
            width: fW,
            height: 42,
            rx: 21,
            fill: 'var(--c-bg-2)',
            stroke: 'var(--c-primary)',
            'stroke-opacity': '0.4',
            'stroke-width': '2',
          }),
        );
        const fEl = createSvgEl(
          'text',
          {
            x: fX + fW / 2,
            y: 92,
            'text-anchor': 'middle',
            fill: 'var(--c-primary)',
            'font-family': monoFamily,
            'font-size': '21',
            'font-weight': '700',
          },
          fStr,
        );
        fitSvgTextBox(fEl, fStr, fW - 28, 21, true);
        svg.appendChild(fEl);
      }
    }

    // Corner cell
    svg.appendChild(
      createSvgEl('rect', {
        x: tableStartX,
        y: tableStartY,
        width: rowHeaderW,
        height: colHeaderH,
        rx: 12,
        fill: 'var(--c-bg-2)',
      }),
    );
    svg.appendChild(
      createSvgEl(
        'text',
        {
          x: tableStartX + rowHeaderW / 2,
          y: tableStartY + colHeaderH / 2 + 7,
          'text-anchor': 'middle',
          fill: 'var(--c-muted)',
          'font-family': monoFamily,
          'font-size': String(hdrFontSize),
          'font-weight': '700',
        },
        rows > 1 ? 'i \\ j' : 'idx',
      ),
    );

    // Column Headers
    for (let c = 0; c < cols; c += 1) {
      const cx = tableStartX + rowHeaderW + gap + c * (cellW + gap);
      svg.appendChild(
        createSvgEl('rect', {
          x: cx,
          y: tableStartY,
          width: cellW,
          height: colHeaderH,
          rx: 12,
          fill: 'var(--c-bg-2)',
        }),
      );
      const chText = createSvgEl(
        'text',
        {
          x: cx + cellW / 2,
          y: tableStartY + colHeaderH / 2 + 7,
          'text-anchor': 'middle',
          fill: 'var(--c-primary)',
          'font-family': monoFamily,
          'font-size': String(hdrFontSize),
          'font-weight': '800',
        },
        colHeaders[c],
      );
      fitSvgTextBox(chText, colHeaders[c], cellW - 12, hdrFontSize, true);
      svg.appendChild(chText);
    }

    // Row Headers + Matrix Value Cells
    const cellsLayer = createSvgEl('g');
    for (let r = 0; r < rows; r += 1) {
      const ry = tableStartY + colHeaderH + gap + r * (cellH + gap);

      svg.appendChild(
        createSvgEl('rect', {
          x: tableStartX,
          y: ry,
          width: rowHeaderW,
          height: cellH,
          rx: 14,
          fill: 'var(--c-bg-2)',
        }),
      );
      const rhText = createSvgEl(
        'text',
        {
          x: tableStartX + rowHeaderW / 2,
          y: ry + cellH / 2 + 7,
          'text-anchor': 'middle',
          fill: 'var(--c-primary)',
          'font-family': monoFamily,
          'font-size': String(hdrFontSize),
          'font-weight': '800',
        },
        rowHeaders[r],
      );
      fitSvgTextBox(rhText, rowHeaders[r], rowHeaderW - 14, hdrFontSize, false);
      svg.appendChild(rhText);

      const rowArr = [];
      for (let c = 0; c < cols; c += 1) {
        const cx = tableStartX + rowHeaderW + gap + c * (cellW + gap);
        const haloEl = createSvgEl('rect', {
          x: cx - 4,
          y: ry - 4,
          width: cellW + 8,
          height: cellH + 8,
          rx: 18,
          fill: 'none',
          stroke: 'var(--c-accent)',
          'stroke-width': '3',
          opacity: '0',
        });
        cellsLayer.appendChild(haloEl);

        const boxEl = createSvgEl('rect', {
          x: cx,
          y: ry,
          width: cellW,
          height: cellH,
          rx: 14,
          fill: 'var(--c-bg-2)',
          stroke: 'var(--c-muted)',
          'stroke-width': '2',
        });
        cellsLayer.appendChild(boxEl);

        const valEl = createSvgEl(
          'text',
          {
            x: cx + cellW / 2,
            y: ry + cellH / 2 + cellFontSize * 0.35,
            'text-anchor': 'middle',
            fill: 'var(--c-text)',
            'font-family': monoFamily,
            'font-size': String(cellFontSize),
            'font-weight': '800',
          },
          '',
        );
        cellsLayer.appendChild(valEl);

        rowArr.push({
          cx: cx + cellW / 2,
          cy: ry + cellH / 2,
          haloEl,
          boxEl,
          valEl,
        });
      }
      gridRefs.push(rowArr);
    }
    svg.appendChild(cellsLayer);

    // Dependency arrows layer (drawn over borders between source -> target)
    arrowsLayer = createSvgEl('g');
    svg.appendChild(arrowsLayer);

    // Legend at bottom
    const legend =
      lang === 'en'
        ? [
            { label: 'Source dp[...]', fill: 'var(--c-bg-2)', stroke: 'var(--c-accent)' },
            { label: 'Target (Computing)', fill: 'var(--c-primary)', stroke: 'var(--c-accent)' },
            { label: 'Base / Done', fill: 'var(--c-bg-2)', stroke: 'var(--c-primary)' },
          ]
        : [
            { label: 'Ô nguồn (Source)', fill: 'var(--c-bg-2)', stroke: 'var(--c-accent)' },
            { label: 'Ô đích (Đang tính)', fill: 'var(--c-primary)', stroke: 'var(--c-accent)' },
            { label: 'Cơ sở / Đã tính', fill: 'var(--c-bg-2)', stroke: 'var(--c-primary)' },
          ];
    const legGap = isWide ? 290 : 268;
    const legStartX = Math.max(24, (vw - legend.length * legGap) / 2 + 16);
    const legY = vh - 18;
    legend.forEach((lg, li) => {
      const lx = legStartX + li * legGap;
      svg.appendChild(
        createSvgEl('rect', {
          x: lx,
          y: legY - 16,
          width: 20,
          height: 20,
          rx: 6,
          fill: lg.fill,
          stroke: lg.stroke,
          'stroke-width': '3',
        }),
      );
      svg.appendChild(
        createSvgEl(
          'text',
          {
            x: lx + 28,
            y: legY + 1,
            fill: 'var(--c-muted)',
            'font-family': headingFamily,
            'font-size': '19',
            'font-weight': '700',
          },
          lg.label,
        ),
      );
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
    const arrowProgress = easeOutCubic(clamp01(stepProgress * 2.8));

    const stepPres = formatTraceStepPresentation(steps, stepIdx, step.caption ?? '', lang);

    if (captionEl) {
      captionEl.textContent = stepPres.cleanText;
    }

    if (stepBadgeText) {
      stepBadgeText.textContent = stepPres.badgeLabel;
    }

    const roleMap = new Map();
    const sources = [];
    const targets = [];

    if (Array.isArray(step.highlights)) {
      for (const h of step.highlights) {
        if (!h || typeof h.r !== 'number' || typeof h.c !== 'number') continue;
        const role = h.role || 'target';
        roleMap.set(`${h.r}:${h.c}`, role);
        if (role === 'source') sources.push(h);
        if (role === 'target') targets.push(h);
      }
    }

    const stepCells = Array.isArray(step.cells) ? step.cells : [];

    for (let r = 0; r < gridRefs.length; r += 1) {
      const row = gridRefs[r];
      const valRow = Array.isArray(stepCells[r]) ? stepCells[r] : [];
      for (let c = 0; c < row.length; c += 1) {
        const ref = row[c];
        const rawVal = valRow[c] !== undefined ? String(valRow[c]) : '';
        const isUnset = rawVal === '' || rawVal === '—' || rawVal === '?';
        const role = roleMap.get(`${r}:${c}`) || 'default';
        const vis = resolveDpRoleVisual(role);

        ref.boxEl.setAttribute('fill', vis.fill);
        ref.boxEl.setAttribute('stroke', vis.stroke);
        ref.boxEl.setAttribute('stroke-width', vis.strokeWidth);
        ref.boxEl.setAttribute('opacity', isUnset && role === 'default' ? '0.52' : '1');

        const displayVal = rawVal === '' ? '·' : rawVal;
        ref.valEl.setAttribute('fill', isUnset && role === 'default' ? 'var(--c-muted)' : vis.textFill);
        ref.valEl.textContent = displayVal;
        fitSvgTextBox(ref.valEl, displayVal, cellW - 14, cellFontSize, true);

        if (vis.halo) {
          const pulse = 0.45 + 0.35 * Math.sin(localT * Math.PI * 3);
          ref.haloEl.setAttribute('opacity', pulse.toFixed(2));
        } else {
          ref.haloEl.setAttribute('opacity', '0');
        }
      }
    }

    // Draw curved transition arrows from source cells -> primary target cell
    if (arrowsLayer) {
      arrowsLayer.textContent = '';
      if (targets.length === 1 && sources.length > 0) {
        const tgt = gridRefs[targets[0].r]?.[targets[0].c];
        if (tgt) {
          for (const srcInfo of sources) {
            const src = gridRefs[srcInfo.r]?.[srcInfo.c];
            if (!src) continue;
            const dx = tgt.cx - src.cx;
            const dy = tgt.cy - src.cy;
            const dist = Math.hypot(dx, dy);
            if (dist < 8) continue;

            const sameRow = srcInfo.r === targets[0].r;
            const arcLift = sameRow ? -Math.min(54, cellH * 0.68) : 0;
            const ctrlX = (src.cx + tgt.cx) / 2;
            const ctrlY = (src.cy + tgt.cy) / 2 + arcLift;

            const startX = src.cx + (dx / dist) * (cellW * 0.32);
            const startY = src.cy + (dy / dist) * (cellH * 0.32) + (sameRow ? -cellH * 0.28 : 0);
            const endX = tgt.cx - (dx / dist) * (cellW * 0.34);
            const endY = tgt.cy - (dy / dist) * (cellH * 0.34) + (sameRow ? -cellH * 0.28 : 0);

            const pathEl = createSvgEl('path', {
              d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`,
              fill: 'none',
              stroke: 'var(--c-accent)',
              'stroke-width': '3.5',
              'stroke-linecap': 'round',
              pathLength: '100',
              'stroke-dasharray': '100',
              'stroke-dashoffset': ((1 - arrowProgress) * 100).toFixed(1),
              opacity: '0.92',
            });
            arrowsLayer.appendChild(pathEl);

            if (arrowProgress > 0.7) {
              arrowsLayer.appendChild(
                createSvgEl('circle', {
                  cx: endX.toFixed(1),
                  cy: endY.toFixed(1),
                  r: '5.5',
                  fill: 'var(--c-accent)',
                }),
              );
            }
          }
        }
      }
    }
  });
}

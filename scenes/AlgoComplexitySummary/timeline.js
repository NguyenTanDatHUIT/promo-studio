import { createSvgEl, fitSvgTextBox } from '../_shared/code-highlight.js';
import {
  attachSceneTransition,
  clamp01,
  easeOutCubic,
  populateSceneSlots,
  resolveSceneRoot,
} from '../_shared/timeline.js';

const CURVE_DEFS = [
  {
    id: 'O(1)',
    label: 'O(1)',
    fn: () => 0.05,
    labelU: 1.0,
    anchorSide: 'right',
  },
  {
    id: 'O(log n)',
    label: 'O(log n)',
    fn: (u) => 0.05 + 0.24 * (Math.log(1 + 2.2 * u) / Math.log(3.2)),
    labelU: 1.0,
    anchorSide: 'right',
  },
  {
    id: 'O(n)',
    label: 'O(n)',
    fn: (u) => 0.05 + 0.5 * u,
    labelU: 1.0,
    anchorSide: 'right',
  },
  {
    id: 'O(n log n)',
    label: 'O(n log n)',
    fn: (u) => 0.05 + 0.52 * u + 0.28 * u * u,
    labelU: 1.0,
    anchorSide: 'right',
  },
  {
    id: 'O(n^2)',
    label: 'O(n²)',
    fn: (u) => Math.min(0.965, 0.05 + 0.58 * u + 0.76 * u * u),
    maxU: 0.78,
    labelU: 0.78,
    anchorSide: 'top',
  },
];

function wrapWordsTwoLines(text, maxLineChars) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxLineChars || !current) {
      current = candidate;
    } else if (lines.length === 0) {
      lines.push(current);
      current = w;
    } else {
      current = `${current} ${w}`;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

function buildMetricTagSvg(host, text) {
  if (!host) return;
  host.textContent = '';
  const svg = createSvgEl('svg', { viewBox: '0 0 320 28', preserveAspectRatio: 'xMinYMid meet' });
  svg.appendChild(
    createSvgEl(
      'text',
      {
        x: '0',
        y: '21',
        fill: 'var(--c-muted)',
        'font-family': "var(--f-heading), sans-serif",
        'font-size': '19',
        'font-weight': '800',
        'letter-spacing': '1.2',
      },
      text,
    ),
  );
  host.appendChild(svg);
}

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'AlgoComplexitySummary');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const props = ctx.props || {};
  const lang = ctx.lang === 'en' ? 'en' : 'vi';
  const isWide = ctx.format === '16:9';
  const highlightCurve = String(props.curveHighlight || 'O(log n)');
  const takeaways = Array.isArray(props.takeaways) && props.takeaways.length >= 2
    ? props.takeaways.slice(0, 4).map((t) => String(t ?? ''))
    : [
        lang === 'en' ? 'Verify input constraints before choosing algorithm' : 'Luôn kiểm tra kích thước dữ liệu đầu vào N',
        lang === 'en' ? 'Balance time and memory trade-offs' : 'Cân bằng giữa tốc độ chạy và bộ nhớ phụ',
      ];

  buildMetricTagSvg(
    section.querySelector('[data-time-tag]'),
    lang === 'en' ? '⏱ TIME COMPLEXITY' : '⏱ THỜI GIAN (TIME)',
  );
  buildMetricTagSvg(
    section.querySelector('[data-space-tag]'),
    lang === 'en' ? '💾 SPACE COMPLEXITY' : '💾 BỘ NHỚ (SPACE)',
  );

  const headerEl = section.querySelector('.comp-header');
  const metricsEl = section.querySelector('.comp-metrics-grid');
  const chartCard = section.querySelector('[data-chart-card]');
  const takeawaysCard = section.querySelector('[data-takeaways-card]');

  if (headerEl) {
    tl.animate(
      headerEl,
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
  if (metricsEl) {
    tl.animate(
      metricsEl,
      [
        { opacity: 0, transform: 'translate3d(0, 22px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 80, duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
  if (chartCard) {
    tl.animate(
      chartCard,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 140, duration: 440, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }
  if (takeawaysCard) {
    tl.animate(
      takeawaysCard,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 200, duration: 440, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  const monoFamily = "var(--f-mono, 'Cascadia Mono', 'Consolas', 'Be Vietnam Pro', monospace)";
  const headingFamily = "var(--f-heading), sans-serif";
  const bodyFamily = "var(--f-body), sans-serif";

  let activePathEl = null;
  let activeGlowEl = null;
  let activeDotEl = null;
  const refPathEls = [];
  const takeawayGroupEls = [];

  // ---- Build SVG Big-O Growth Curves Plot ----
  if (chartCard) {
    chartCard.textContent = '';
    const cw = isWide ? 800 : 860;
    const ch = isWide ? 460 : 336;
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${cw} ${ch}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    const plotLeft = 58;
    const plotRight = cw - 156;
    const plotTop = 44;
    const plotBottom = ch - 46;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;

    // Chart title caption
    svg.appendChild(
      createSvgEl(
        'text',
        {
          x: plotLeft,
          y: 26,
          fill: 'var(--c-muted)',
          'font-family': headingFamily,
          'font-size': '19',
          'font-weight': '800',
          'letter-spacing': '0.8',
        },
        lang === 'en' ? 'BIG-O GROWTH COMPARISON' : 'BIỂU ĐỒ TĂNG TRƯỞNG BIG-O',
      ),
    );

    // Subtle horizontal & vertical grid lines
    for (let g = 1; g <= 3; g += 1) {
      const gy = plotBottom - (plotH * g) / 4;
      svg.appendChild(
        createSvgEl('line', {
          x1: plotLeft,
          y1: gy,
          x2: plotRight,
          y2: gy,
          stroke: 'var(--c-muted)',
          'stroke-opacity': '0.18',
          'stroke-dasharray': '5 5',
          'stroke-width': '1.5',
        }),
      );
    }

    // Axes
    svg.appendChild(
      createSvgEl('line', {
        x1: plotLeft,
        y1: plotTop,
        x2: plotLeft,
        y2: plotBottom,
        stroke: 'var(--c-muted)',
        'stroke-width': '2.5',
      }),
    );
    svg.appendChild(
      createSvgEl('line', {
        x1: plotLeft,
        y1: plotBottom,
        x2: plotRight,
        y2: plotBottom,
        stroke: 'var(--c-muted)',
        'stroke-width': '2.5',
      }),
    );

    // Axis labels
    svg.appendChild(
      createSvgEl(
        'text',
        {
          x: (plotLeft + plotRight) / 2,
          y: ch - 12,
          'text-anchor': 'middle',
          fill: 'var(--c-muted)',
          'font-family': monoFamily,
          'font-size': '18',
          'font-weight': '700',
        },
        lang === 'en' ? 'Input size (n) →' : 'Kích thước dữ liệu (n) →',
      ),
    );
    svg.appendChild(
      createSvgEl(
        'text',
        {
          x: 20,
          y: (plotTop + plotBottom) / 2,
          'text-anchor': 'middle',
          transform: `rotate(-90 20 ${(plotTop + plotBottom) / 2})`,
          fill: 'var(--c-muted)',
          'font-family': monoFamily,
          'font-size': '18',
          'font-weight': '700',
        },
        lang === 'en' ? 'Ops →' : 'Số bước →',
      ),
    );

    // Render non-highlighted curves first, then highlighted curve on top
    const orderedDefs = [
      ...CURVE_DEFS.filter((d) => d.id !== highlightCurve),
      ...CURVE_DEFS.filter((d) => d.id === highlightCurve),
    ];

    for (const def of orderedDefs) {
      const isHi = def.id === highlightCurve;
      const samples = 36;
      const maxU = def.maxU || 1.0;
      const pts = [];
      for (let s = 0; s <= samples; s += 1) {
        const u = (s / samples) * maxU;
        const yn = def.fn(u);
        const px = plotLeft + u * plotW;
        const py = plotBottom - yn * plotH;
        pts.push(`${s === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
      }
      const dAttr = pts.join(' ');
      const endX = plotLeft + maxU * plotW;
      const endY = plotBottom - def.fn(maxU) * plotH;

      if (isHi) {
        activeGlowEl = createSvgEl('path', {
          d: dAttr,
          fill: 'none',
          stroke: 'var(--c-accent)',
          'stroke-width': '13',
          'stroke-linecap': 'round',
          opacity: '0.24',
          pathLength: '1000',
          'stroke-dasharray': '1000',
          'stroke-dashoffset': '0',
        });
        svg.appendChild(activeGlowEl);

        activePathEl = createSvgEl('path', {
          d: dAttr,
          fill: 'none',
          stroke: 'var(--c-primary)',
          'stroke-width': '6',
          'stroke-linecap': 'round',
          pathLength: '1000',
          'stroke-dasharray': '1000',
          'stroke-dashoffset': '0',
        });
        svg.appendChild(activePathEl);

        activeDotEl = createSvgEl('circle', {
          cx: endX.toFixed(1),
          cy: endY.toFixed(1),
          r: '8',
          fill: 'var(--c-accent)',
          stroke: 'var(--c-surface)',
          'stroke-width': '2.5',
        });
        svg.appendChild(activeDotEl);

        const pillW = 132;
        const pillH = 34;
        const pillX = def.anchorSide === 'top' ? endX + 10 : plotRight + 10;
        const pillY = def.anchorSide === 'top' ? Math.max(8, endY - 18) : endY - pillH / 2;

        svg.appendChild(
          createSvgEl('rect', {
            x: pillX,
            y: pillY,
            width: pillW,
            height: pillH,
            rx: 17,
            fill: 'var(--c-primary)',
          }),
        );
        svg.appendChild(
          createSvgEl(
            'text',
            {
              x: pillX + pillW / 2,
              y: pillY + 23,
              'text-anchor': 'middle',
              fill: 'var(--c-on-primary)',
              'font-family': monoFamily,
              'font-size': '19',
              'font-weight': '800',
            },
            def.label,
          ),
        );
      } else {
        const refPath = createSvgEl('path', {
          d: dAttr,
          fill: 'none',
          stroke: 'var(--c-muted)',
          'stroke-opacity': '0.4',
          'stroke-width': '2.5',
          'stroke-dasharray': '6 5',
          pathLength: '1000',
        });
        svg.appendChild(refPath);
        refPathEls.push(refPath);

        const lblX = def.anchorSide === 'top' ? endX + 10 : plotRight + 12;
        const lblY = def.anchorSide === 'top' ? Math.max(24, endY + 4) : endY + 6;
        svg.appendChild(
          createSvgEl(
            'text',
            {
              x: lblX,
              y: lblY,
              fill: 'var(--c-muted)',
              'font-family': monoFamily,
              'font-size': '18',
              'font-weight': '700',
            },
            def.label,
          ),
        );
      }
    }

    chartCard.appendChild(svg);
  }

  // ---- Build SVG Takeaways Card ----
  if (takeawaysCard) {
    takeawaysCard.textContent = '';
    const tw = isWide ? 830 : 860;
    const th = isWide ? 610 : 332;
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${tw} ${th}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    svg.appendChild(
      createSvgEl(
        'text',
        {
          x: 20,
          y: 30,
          fill: 'var(--c-primary)',
          'font-family': headingFamily,
          'font-size': isWide ? '22' : '20',
          'font-weight': '800',
          'letter-spacing': '0.8',
        },
        lang === 'en' ? 'KEY ENGINEERING TAKEAWAYS' : 'GHI NHỚ QUAN TRỌNG KHI ÁP DỤNG',
      ),
    );

    const nItems = takeaways.length;
    const startY = isWide ? 52 : 46;
    const gapY = isWide ? 16 : 8;
    const availH = th - startY - 8;
    const cardH = Math.floor((availH - gapY * (nItems - 1)) / nItems);
    const cardX = 16;
    const cardW = tw - 32;

    takeaways.forEach((item, idx) => {
      const cy = startY + idx * (cardH + gapY);
      const g = createSvgEl('g');

      g.appendChild(
        createSvgEl('rect', {
          x: cardX,
          y: cy,
          width: cardW,
          height: cardH,
          rx: 16,
          fill: 'var(--c-bg-2)',
          stroke: 'var(--c-primary)',
          'stroke-opacity': '0.26',
          'stroke-width': '2',
        }),
      );

      // Numbered badge circle
      const badgeR = isWide ? 22 : nItems >= 4 ? 16 : 19;
      const badgeCx = cardX + 20 + badgeR;
      const badgeCy = cy + cardH / 2;
      g.appendChild(
        createSvgEl('circle', {
          cx: badgeCx,
          cy: badgeCy,
          r: String(badgeR),
          fill: 'var(--c-primary)',
        }),
      );
      g.appendChild(
        createSvgEl(
          'text',
          {
            x: badgeCx,
            y: badgeCy + (isWide ? 8 : 7),
            'text-anchor': 'middle',
            fill: 'var(--c-on-primary)',
            'font-family': headingFamily,
            'font-size': isWide ? '22' : '18',
            'font-weight': '800',
          },
          String(idx + 1),
        ),
      );

      const textX = badgeCx + badgeR + 18;
      const maxTextW = cardW - (textX - cardX) - 20;
      const fontSize = isWide ? 26 : nItems >= 4 ? 21 : 24;
      const maxLineChars = isWide ? 44 : 52;
      const wrapped = wrapWordsTwoLines(item, maxLineChars);

      if (wrapped.length === 1) {
        const tEl = createSvgEl(
          'text',
          {
            x: textX,
            y: badgeCy + fontSize * 0.34,
            fill: 'var(--c-text)',
            'font-family': bodyFamily,
            'font-size': String(fontSize),
            'font-weight': '600',
          },
          wrapped[0],
        );
        fitSvgTextBox(tEl, wrapped[0], maxTextW, fontSize, false);
        g.appendChild(tEl);
      } else {
        const lineGap = fontSize * 1.24;
        wrapped.forEach((ln, li) => {
          const tEl = createSvgEl(
            'text',
            {
              x: textX,
              y: badgeCy - lineGap * 0.42 + li * lineGap + fontSize * 0.3,
              fill: 'var(--c-text)',
              'font-family': bodyFamily,
              'font-size': String(fontSize),
              'font-weight': '600',
            },
            ln,
          );
          fitSvgTextBox(tEl, ln, maxTextW, fontSize, false);
          g.appendChild(tEl);
        });
      }

      svg.appendChild(g);
      takeawayGroupEls.push(g);
    });

    takeawaysCard.appendChild(svg);
  }

  tl.onSeek((localT) => {
    const drawP = easeOutCubic(clamp01((localT - 0.15) / 0.85));
    const offsetStr = ((1 - drawP) * 1000).toFixed(1);
    if (activePathEl) {
      activePathEl.setAttribute('stroke-dashoffset', offsetStr);
    }
    if (activeGlowEl) {
      activeGlowEl.setAttribute('stroke-dashoffset', offsetStr);
    }
    if (activeDotEl) {
      activeDotEl.setAttribute('opacity', drawP > 0.85 ? '1' : '0');
    }

    takeawayGroupEls.forEach((g, idx) => {
      const tp = easeOutCubic(clamp01((localT - (0.25 + idx * 0.16)) / 0.36));
      g.setAttribute('opacity', tp.toFixed(3));
    });
  });
}

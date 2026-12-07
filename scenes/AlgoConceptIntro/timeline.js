import { createSvgEl, fitSvgTextBox } from '../_shared/code-highlight.js';
import {
  attachSceneTransition,
  clamp01,
  easeOutCubic,
  populateSceneSlots,
  resolveSceneRoot,
} from '../_shared/timeline.js';

function splitMonoLines(text, maxPerLine) {
  const clean = String(text ?? '').trim();
  if (!clean) return ['—'];
  if (clean.length <= maxPerLine) return [clean];
  let splitAt = clean.lastIndexOf(', ', maxPerLine);
  if (splitAt < 8) splitAt = clean.lastIndexOf(' ', maxPerLine);
  if (splitAt < 8) splitAt = maxPerLine;
  const first = clean.slice(0, splitAt + (clean[splitAt] === ',' ? 1 : 0)).trim();
  const second = clean.slice(splitAt + 1).trim();
  return second ? [first, second] : [first];
}

function buildDecorSvg(decorHost) {
  if (!decorHost) return;
  decorHost.textContent = '';
  const svg = createSvgEl('svg', {
    viewBox: '0 0 1000 1000',
    preserveAspectRatio: 'none',
  });
  const g = createSvgEl('g', {
    stroke: 'var(--c-primary)',
    'stroke-opacity': '0.09',
    'stroke-width': '2',
    fill: 'none',
  });
  const coords = [
    [820, 120, 910, 190],
    [910, 190, 860, 280],
    [910, 190, 960, 270],
    [820, 120, 750, 200],
  ];
  for (const [x1, y1, x2, y2] of coords) {
    g.appendChild(createSvgEl('line', { x1, y1, x2, y2 }));
  }
  for (const [cx, cy] of [
    [820, 120],
    [910, 190],
    [860, 280],
    [960, 270],
    [750, 200],
  ]) {
    g.appendChild(
      createSvgEl('circle', {
        cx,
        cy,
        r: '8',
        fill: 'var(--c-primary)',
        'fill-opacity': '0.14',
      }),
    );
  }
  svg.appendChild(g);
  decorHost.appendChild(svg);
}

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'AlgoConceptIntro');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const props = ctx.props || {};
  const lang = ctx.lang === 'en' ? 'en' : 'vi';
  const isWide = ctx.format === '16:9';

  const badgeWrap = section.querySelector('[data-badge-wrap]');
  if (badgeWrap && !props.categoryBadge) {
    badgeWrap.style.display = 'none';
  }
  const goalWrap = section.querySelector('[data-goal-wrap]');
  if (goalWrap && !props.goalNote) {
    goalWrap.style.display = 'none';
  }

  buildDecorSvg(section.querySelector('[data-concept-decor]'));

  const editorialEl = section.querySelector('.concept-editorial');
  const flowCard = section.querySelector('[data-flow-card]');

  if (editorialEl) {
    tl.animate(
      editorialEl,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  let pulseRing = null;
  let signalIn = null;
  let signalOut = null;
  let conn1 = null;
  let conn2 = null;

  if (flowCard) {
    flowCard.textContent = '';
    tl.animate(
      flowCard,
      [
        { opacity: 0, transform: 'translate3d(0, 28px, 0) scale(0.97)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { delay: 140, duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );

    const vw = isWide ? 760 : 880;
    const vh = isWide ? 500 : 292;
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${vw} ${vh}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    const monoFamily = "var(--f-mono, 'Cascadia Mono', 'Consolas', 'Be Vietnam Pro', monospace)";
    const headingFamily = "var(--f-heading), sans-serif";

    const inLabel = lang === 'en' ? 'INPUT' : 'ĐẦU VÀO (INPUT)';
    const algoLabel = lang === 'en' ? 'ALGORITHM' : 'THUẬT TOÁN';
    const outLabel = lang === 'en' ? 'OUTPUT' : 'KẾT QUẢ (OUTPUT)';

    const inputRaw = props.inputExample || (lang === 'en' ? 'Structured input N' : 'Dữ liệu đầu vào N');
    const outputRaw = props.outputExample || (lang === 'en' ? 'Verified output' : 'Kết quả tối ưu');

    if (isWide) {
      // Vertical 3-tier pipeline inside 760x500 card
      const boxW = 680;
      const boxX = 40;

      // Input Box (top)
      const inBox = createSvgEl('rect', {
        x: boxX,
        y: 16,
        width: boxW,
        height: 132,
        rx: 20,
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-primary)',
        'stroke-opacity': '0.35',
        'stroke-width': '2.5',
      });
      svg.appendChild(inBox);

      svg.appendChild(
        createSvgEl(
          'text',
          {
            x: boxX + 26,
            y: 50,
            fill: 'var(--c-primary)',
            'font-family': headingFamily,
            'font-size': '21',
            'font-weight': '800',
            'letter-spacing': '1.2',
          },
          inLabel,
        ),
      );

      const inLines = splitMonoLines(inputRaw, 38);
      inLines.forEach((ln, idx) => {
        const tEl = createSvgEl(
          'text',
          {
            x: boxX + 26,
            y: inLines.length > 1 ? 86 + idx * 34 : 102,
            fill: 'var(--c-text)',
            'font-family': monoFamily,
            'font-size': inLines.length > 1 ? '26' : '29',
            'font-weight': '700',
          },
          ln,
        );
        fitSvgTextBox(tEl, ln, boxW - 52, inLines.length > 1 ? 26 : 29, true);
        svg.appendChild(tEl);
      });

      // Connector 1
      conn1 = createSvgEl('line', {
        x1: vw / 2,
        y1: 148,
        x2: vw / 2,
        y2: 204,
        stroke: 'var(--c-primary)',
        'stroke-width': '4',
        'stroke-linecap': 'round',
        pathLength: '100',
        'stroke-dasharray': '100',
        'stroke-dashoffset': '0',
      });
      svg.appendChild(conn1);

      // Algo Core Box (middle)
      pulseRing = createSvgEl('rect', {
        x: 160,
        y: 202,
        width: 440,
        height: 96,
        rx: 48,
        fill: 'none',
        stroke: 'var(--c-primary)',
        'stroke-width': '3',
        'stroke-opacity': '0.35',
      });
      svg.appendChild(pulseRing);

      svg.appendChild(
        createSvgEl('rect', {
          x: 170,
          y: 210,
          width: 420,
          height: 80,
          rx: 40,
          fill: 'var(--c-primary)',
        }),
      );

      const coreTitle = createSvgEl(
        'text',
        {
          x: vw / 2,
          y: 259,
          'text-anchor': 'middle',
          fill: 'var(--c-on-primary)',
          'font-family': headingFamily,
          'font-size': '27',
          'font-weight': '800',
          'letter-spacing': '1',
        },
        `⚡ ${algoLabel}`,
      );
      svg.appendChild(coreTitle);

      // Connector 2 + arrowhead
      conn2 = createSvgEl('line', {
        x1: vw / 2,
        y1: 292,
        x2: vw / 2,
        y2: 348,
        stroke: 'var(--c-primary)',
        'stroke-width': '4',
        'stroke-linecap': 'round',
        pathLength: '100',
        'stroke-dasharray': '100',
        'stroke-dashoffset': '0',
      });
      svg.appendChild(conn2);
      svg.appendChild(
        createSvgEl('polygon', {
          points: `${vw / 2 - 10},340 ${vw / 2 + 10},340 ${vw / 2},356`,
          fill: 'var(--c-primary)',
        }),
      );

      // Output Box (bottom)
      svg.appendChild(
        createSvgEl('rect', {
          x: boxX,
          y: 356,
          width: boxW,
          height: 128,
          rx: 20,
          fill: 'var(--c-bg-2)',
          stroke: 'var(--c-accent)',
          'stroke-width': '3',
        }),
      );

      svg.appendChild(
        createSvgEl(
          'text',
          {
            x: boxX + 26,
            y: 390,
            fill: 'var(--c-accent)',
            'font-family': headingFamily,
            'font-size': '21',
            'font-weight': '800',
            'letter-spacing': '1.2',
          },
          outLabel,
        ),
      );

      const outLines = splitMonoLines(outputRaw, 38);
      outLines.forEach((ln, idx) => {
        const tEl = createSvgEl(
          'text',
          {
            x: boxX + 26,
            y: outLines.length > 1 ? 426 + idx * 33 : 442,
            fill: 'var(--c-text)',
            'font-family': monoFamily,
            'font-size': outLines.length > 1 ? '26' : '30',
            'font-weight': '800',
          },
          ln,
        );
        fitSvgTextBox(tEl, ln, boxW - 52, outLines.length > 1 ? 26 : 30, true);
        svg.appendChild(tEl);
      });

      signalIn = createSvgEl('circle', {
        cx: vw / 2,
        cy: 176,
        r: '7',
        fill: 'var(--c-accent)',
      });
      signalOut = createSvgEl('circle', {
        cx: vw / 2,
        cy: 320,
        r: '7',
        fill: 'var(--c-accent)',
      });
      svg.appendChild(signalIn);
      svg.appendChild(signalOut);
    } else {
      // Compact 880x292 layout for 9:16: Input row -> Core pill -> Output row
      const rowX = 16;
      const rowW = 848;

      // Top Input Card
      svg.appendChild(
        createSvgEl('rect', {
          x: rowX,
          y: 8,
          width: rowW,
          height: 92,
          rx: 18,
          fill: 'var(--c-bg-2)',
          stroke: 'var(--c-primary)',
          'stroke-opacity': '0.35',
          'stroke-width': '2.5',
        }),
      );
      svg.appendChild(
        createSvgEl(
          'text',
          {
            x: rowX + 22,
            y: 38,
            fill: 'var(--c-primary)',
            'font-family': headingFamily,
            'font-size': '20',
            'font-weight': '800',
            'letter-spacing': '1',
          },
          inLabel,
        ),
      );
      const inT = createSvgEl(
        'text',
        {
          x: rowX + 22,
          y: 77,
          fill: 'var(--c-text)',
          'font-family': monoFamily,
          'font-size': '27',
          'font-weight': '700',
        },
        inputRaw,
      );
      fitSvgTextBox(inT, inputRaw, rowW - 44, 27, true);
      svg.appendChild(inT);

      // Connectors & Core Pill in middle
      conn1 = createSvgEl('line', {
        x1: vw / 2,
        y1: 100,
        x2: vw / 2,
        y2: 122,
        stroke: 'var(--c-primary)',
        'stroke-width': '4',
      });
      svg.appendChild(conn1);

      pulseRing = createSvgEl('rect', {
        x: 244,
        y: 118,
        width: 392,
        height: 56,
        rx: 28,
        fill: 'none',
        stroke: 'var(--c-primary)',
        'stroke-width': '2.5',
        'stroke-opacity': '0.35',
      });
      svg.appendChild(pulseRing);

      svg.appendChild(
        createSvgEl('rect', {
          x: 252,
          y: 122,
          width: 376,
          height: 48,
          rx: 24,
          fill: 'var(--c-primary)',
        }),
      );
      svg.appendChild(
        createSvgEl(
          'text',
          {
            x: vw / 2,
            y: 154,
            'text-anchor': 'middle',
            fill: 'var(--c-on-primary)',
            'font-family': headingFamily,
            'font-size': '23',
            'font-weight': '800',
          },
          `⚡ ${algoLabel}`,
        ),
      );

      conn2 = createSvgEl('line', {
        x1: vw / 2,
        y1: 170,
        x2: vw / 2,
        y2: 192,
        stroke: 'var(--c-primary)',
        'stroke-width': '4',
      });
      svg.appendChild(conn2);

      // Bottom Output Card
      svg.appendChild(
        createSvgEl('rect', {
          x: rowX,
          y: 192,
          width: rowW,
          height: 92,
          rx: 18,
          fill: 'var(--c-bg-2)',
          stroke: 'var(--c-accent)',
          'stroke-width': '3',
        }),
      );
      svg.appendChild(
        createSvgEl(
          'text',
          {
            x: rowX + 22,
            y: 222,
            fill: 'var(--c-accent)',
            'font-family': headingFamily,
            'font-size': '20',
            'font-weight': '800',
            'letter-spacing': '1',
          },
          outLabel,
        ),
      );
      const outT = createSvgEl(
        'text',
        {
          x: rowX + 22,
          y: 262,
          fill: 'var(--c-text)',
          'font-family': monoFamily,
          'font-size': '28',
          'font-weight': '800',
        },
        outputRaw,
      );
      fitSvgTextBox(outT, outputRaw, rowW - 44, 28, true);
      svg.appendChild(outT);
    }

    flowCard.appendChild(svg);
  }

  tl.onSeek((localT) => {
    const p1 = easeOutCubic(clamp01((localT - 0.25) / 0.45));
    const p2 = easeOutCubic(clamp01((localT - 0.55) / 0.45));
    if (conn1 && isWide) {
      conn1.setAttribute('stroke-dashoffset', String(((1 - p1) * 100).toFixed(1)));
    }
    if (conn2 && isWide) {
      conn2.setAttribute('stroke-dashoffset', String(((1 - p2) * 100).toFixed(1)));
    }
    if (signalIn && isWide) {
      const y = 152 + ((localT * 1.4) % 1) * 48;
      signalIn.setAttribute('cy', y.toFixed(1));
      signalIn.setAttribute('opacity', p1 > 0.2 ? '0.9' : '0');
    }
    if (signalOut && isWide) {
      const y = 296 + (((localT + 0.35) * 1.4) % 1) * 48;
      signalOut.setAttribute('cy', y.toFixed(1));
      signalOut.setAttribute('opacity', p2 > 0.2 ? '0.9' : '0');
    }
    if (pulseRing) {
      const wave = 0.22 + 0.24 * Math.sin(localT * Math.PI * 2);
      pulseRing.setAttribute('stroke-opacity', wave.toFixed(3));
    }
  });
}

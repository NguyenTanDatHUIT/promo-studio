import {
  appendHighlightedSvgTspans,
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

const LANG_FILE_NAMES = {
  python: 'solution.py',
  javascript: 'solution.js',
  typescript: 'solution.ts',
  cpp: 'solution.cpp',
  java: 'Solution.java',
  pseudo: 'algorithm.pseudo',
};

const LANG_LABELS = {
  python: 'PYTHON',
  javascript: 'JAVASCRIPT',
  typescript: 'TYPESCRIPT',
  cpp: 'C++',
  java: 'JAVA',
  pseudo: 'PSEUDOCODE',
};

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'AlgoCodeTrace');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const props = ctx.props || {};
  const lang = ctx.lang === 'en' ? 'en' : 'vi';
  const isWide = ctx.format === '16:9';
  const codeLang = String(props.language || 'python').toLowerCase();

  const codeLines = Array.isArray(props.codeLines) && props.codeLines.length >= 3
    ? props.codeLines.slice(0, 14).map((l) => String(l ?? ''))
    : ['def solve(arr):', '    return len(arr)', '# fallback'];

  const steps = Array.isArray(props.steps) && props.steps.length > 0
    ? props.steps.slice(0, 8)
    : [{ activeLines: [1], note: props.title || '' }];

  const titleEl = section.querySelector('.algo-code-title');
  const stageEl = section.querySelector('[data-code-stage]');
  const noteCardEl = section.querySelector('.algo-code-note-card');
  const noteEl = section.querySelector('[data-code-note]');

  if (noteEl) {
    noteEl.textContent = formatTraceStepPresentation(
      steps,
      0,
      steps[0]?.note ?? '',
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
  if (noteCardEl) {
    tl.animate(
      noteCardEl,
      [
        { opacity: 0, transform: 'translate3d(0, 20px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { delay: 160, duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }

  const vw = isWide ? 1680 : 912;
  const vh = isWide ? 540 : 740;
  const lineCount = codeLines.length;
  const maxChars = Math.max(20, ...codeLines.map((l) => l.length));

  const monoFamily = "var(--f-mono, 'Cascadia Mono', 'Consolas', 'Be Vietnam Pro', monospace)";
  const headingFamily = "var(--f-heading), sans-serif";

  const hasAnyVars = steps.some((s) => Array.isArray(s?.vars) && s.vars.length > 0);

  // IDE pane vs Watch Variables pane coordinates (expand IDE to full stage when no vars)
  const ideX = 0;
  const ideY = 0;
  const ideW = hasAnyVars ? (isWide ? 1146 : vw) : vw;
  const ideH = hasAnyVars ? (isWide ? vh : 532) : vh;

  const watchX = isWide ? 1168 : 0;
  const watchY = isWide ? 0 : 548;
  const watchW = isWide ? vw - 1168 : vw;
  const watchH = isWide ? vh : vh - 548;

  const headerH = 52;
  const gutterW = isWide ? 78 : 68;
  const codePadTop = 12;
  const codeBodyH = ideH - headerH - codePadTop * 2;
  const maxRowH = hasAnyVars ? 42 : isWide ? 54 : 58;
  const rowH = Math.min(maxRowH, Math.floor(codeBodyH / lineCount));
  const codeStartY = headerH + Math.floor((ideH - headerH - rowH * lineCount) / 2);

  const availCodeTextW = ideW - gutterW - 24;
  const minCharsFloor = hasAnyVars ? 36 : 28;
  const charFitSize = Math.floor(availCodeTextW / (Math.max(minCharsFloor, maxChars) * 0.61));
  const rowFitSize = Math.floor(rowH * 0.72);
  const maxCodeFont = hasAnyVars ? (isWide ? 25 : 23) : isWide ? 32 : 28;
  const codeFontSize = Math.max(18, Math.min(maxCodeFont, charFitSize, rowFitSize));

  let stepBadgeText = null;
  let highlightsLayer = null;
  let watchItemsLayer = null;
  const lineNumEls = [];

  if (stageEl) {
    stageEl.textContent = '';
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${vw} ${vh}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    // ---- IDE Window Background & Chrome ----
    svg.appendChild(
      createSvgEl('rect', {
        x: ideX + 1.5,
        y: ideY + 1.5,
        width: ideW - 3,
        height: ideH - 3,
        rx: 22,
        fill: '#0d1321',
        stroke: 'var(--c-primary)',
        'stroke-opacity': '0.45',
        'stroke-width': '2.5',
      }),
    );

    // Header strip
    svg.appendChild(
      createSvgEl('path', {
        d: `M ${ideX + 22} ${ideY + 2} H ${ideX + ideW - 22} Q ${ideX + ideW - 2} ${ideY + 2} ${ideX + ideW - 2} ${ideY + 22} V ${ideY + headerH} H ${ideX + 2} V ${ideY + 22} Q ${ideX + 2} ${ideY + 2} ${ideX + 22} ${ideY + 2} Z`,
        fill: '#172033',
      }),
    );

    // 3 Window Dots
    const dotColors = ['#ff5f56', '#ffbd2e', '#27c93f'];
    dotColors.forEach((col, di) => {
      svg.appendChild(
        createSvgEl('circle', {
          cx: ideX + 28 + di * 22,
          cy: ideY + headerH / 2,
          r: '7',
          fill: col,
        }),
      );
    });

    // File name tab
    svg.appendChild(
      createSvgEl(
        'text',
        {
          x: ideX + 104,
          y: ideY + 33,
          fill: '#cbd5e1',
          'font-family': monoFamily,
          'font-size': '19',
          'font-weight': '600',
        },
        LANG_FILE_NAMES[codeLang] || 'solution.py',
      ),
    );

    // Language badge + Step badge on right of IDE header
    const langLabel = LANG_LABELS[codeLang] || codeLang.toUpperCase();
    const langBadgeW = Math.max(116, langLabel.length * 13 + 30);
    const stepBadgeW = 152;
    const stepBadgeX = ideX + ideW - stepBadgeW - 16;
    const langBadgeX = stepBadgeX - langBadgeW - 10;

    svg.appendChild(
      createSvgEl('rect', {
        x: langBadgeX,
        y: ideY + 10,
        width: langBadgeW,
        height: 32,
        rx: 16,
        fill: 'var(--c-primary)',
      }),
    );
    svg.appendChild(
      createSvgEl(
        'text',
        {
          x: langBadgeX + langBadgeW / 2,
          y: ideY + 32,
          'text-anchor': 'middle',
          fill: 'var(--c-on-primary)',
          'font-family': headingFamily,
          'font-size': '17',
          'font-weight': '800',
          'letter-spacing': '0.8',
        },
        langLabel,
      ),
    );

    svg.appendChild(
      createSvgEl('rect', {
        x: stepBadgeX,
        y: ideY + 10,
        width: stepBadgeW,
        height: 32,
        rx: 16,
        fill: '#24324d',
      }),
    );
    stepBadgeText = createSvgEl(
      'text',
      {
        x: stepBadgeX + stepBadgeW / 2,
        y: ideY + 32,
        'text-anchor': 'middle',
        fill: '#f8fafc',
        'font-family': headingFamily,
        'font-size': '17',
        'font-weight': '800',
      },
      '',
    );
    svg.appendChild(stepBadgeText);

    // Gutter divider
    svg.appendChild(
      createSvgEl('line', {
        x1: ideX + gutterW,
        y1: ideY + headerH,
        x2: ideX + gutterW,
        y2: ideY + ideH - 2,
        stroke: '#26344f',
        'stroke-width': '1.5',
      }),
    );

    // Active-line highlight layer (drawn behind code text)
    highlightsLayer = createSvgEl('g');
    svg.appendChild(highlightsLayer);

    // Numbered syntax-tokenized code lines
    const codeTextLayer = createSvgEl('g');
    for (let i = 0; i < lineCount; i += 1) {
      const yTop = codeStartY + i * rowH;
      const baselineY = yTop + rowH * 0.72;

      const lnEl = createSvgEl(
        'text',
        {
          x: ideX + gutterW - 14,
          y: baselineY,
          'text-anchor': 'end',
          fill: '#64748b',
          'font-family': monoFamily,
          'font-size': String(Math.max(16, codeFontSize - 2)),
          'font-weight': '700',
        },
        String(i + 1).padStart(2, '0'),
      );
      codeTextLayer.appendChild(lnEl);
      lineNumEls.push(lnEl);

      const lineEl = createSvgEl('text', {
        x: ideX + gutterW + 16,
        y: baselineY,
        'font-family': monoFamily,
        'font-size': String(codeFontSize),
        'font-weight': '500',
      });
      appendHighlightedSvgTspans(lineEl, codeLines[i], codeLang);
      fitSvgTextBox(lineEl, codeLines[i], availCodeTextW, codeFontSize, true);
      codeTextLayer.appendChild(lineEl);
    }
    svg.appendChild(codeTextLayer);

    // ---- Watch Variables Debugger Panel (omitted when no step defines vars) ----
    if (hasAnyVars) {
      svg.appendChild(
        createSvgEl('rect', {
          x: watchX + 1.5,
          y: watchY + 1.5,
          width: watchW - 3,
          height: watchH - 3,
          rx: 22,
          fill: '#111827',
          stroke: 'var(--c-primary)',
          'stroke-opacity': '0.45',
          'stroke-width': '2.5',
        }),
      );

      const watchHeaderH = isWide ? 52 : 44;
      svg.appendChild(
        createSvgEl('path', {
          d: `M ${watchX + 22} ${watchY + 2} H ${watchX + watchW - 22} Q ${watchX + watchW - 2} ${watchY + 2} ${watchX + watchW - 2} ${watchY + 22} V ${watchY + watchHeaderH} H ${watchX + 2} V ${watchY + 22} Q ${watchX + 2} ${watchY + 2} ${watchX + 22} ${watchY + 2} Z`,
          fill: '#1b263b',
        }),
      );

      svg.appendChild(
        createSvgEl(
          'text',
          {
            x: watchX + 24,
            y: watchY + (isWide ? 33 : 29),
            fill: '#38bdf8',
            'font-family': headingFamily,
            'font-size': isWide ? '19' : '18',
            'font-weight': '800',
            'letter-spacing': '1',
          },
          lang === 'en' ? 'WATCH VARIABLES' : 'BIẾN THEO DÕI (WATCH)',
        ),
      );

      watchItemsLayer = createSvgEl('g');
      svg.appendChild(watchItemsLayer);
    }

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
    const enterEase = easeOutCubic(clamp01(stepProgress * 3.4));

    const stepPres = formatTraceStepPresentation(steps, stepIdx, step.note ?? '', lang);

    if (noteEl) {
      noteEl.textContent = stepPres.cleanText;
    }

    if (stepBadgeText) {
      stepBadgeText.textContent = stepPres.badgeLabel;
    }

    const activeSet = new Set(
      (Array.isArray(step.activeLines) ? step.activeLines : [])
        .map((n) => Math.floor(Number(n)))
        .filter((n) => n >= 1 && n <= lineCount),
    );

    const prevFirstLine =
      prevStep && Array.isArray(prevStep.activeLines) && prevStep.activeLines.length > 0
        ? Math.max(1, Math.min(lineCount, Math.floor(Number(prevStep.activeLines[0]))))
        : null;

    if (highlightsLayer) {
      highlightsLayer.textContent = '';
      for (const lineNo of activeSet) {
        let drawY = codeStartY + (lineNo - 1) * rowH;
        if (activeSet.size === 1 && prevFirstLine && prevFirstLine !== lineNo) {
          const prevY = codeStartY + (prevFirstLine - 1) * rowH;
          drawY = prevY + (drawY - prevY) * enterEase;
        }

        highlightsLayer.appendChild(
          createSvgEl('rect', {
            x: ideX + 3,
            y: drawY,
            width: ideW - 6,
            height: rowH,
            fill: '#38bdf8',
            'fill-opacity': '0.18',
          }),
        );
        highlightsLayer.appendChild(
          createSvgEl('rect', {
            x: ideX + 3,
            y: drawY + 2,
            width: 6,
            height: Math.max(8, rowH - 4),
            rx: 3,
            fill: '#fbbf24',
          }),
        );
        highlightsLayer.appendChild(
          createSvgEl(
            'text',
            {
              x: ideX + 16,
              y: drawY + rowH * 0.72,
              fill: '#fbbf24',
              'font-family': monoFamily,
              'font-size': String(Math.max(14, codeFontSize - 5)),
              'font-weight': '800',
            },
            '▶',
          ),
        );
      }
    }

    for (let i = 0; i < lineNumEls.length; i += 1) {
      const isAct = activeSet.has(i + 1);
      lineNumEls[i].setAttribute('fill', isAct ? '#fbbf24' : '#64748b');
    }

    // Render Watch Variables
    if (watchItemsLayer) {
      watchItemsLayer.textContent = '';
      const vars = Array.isArray(step.vars) ? step.vars.slice(0, 5) : [];
      const prevVals = new Map();
      if (prevStep && Array.isArray(prevStep.vars)) {
        for (const pv of prevStep.vars) {
          if (pv && pv.name) prevVals.set(String(pv.name), String(pv.value ?? ''));
        }
      }

      if (vars.length === 0) {
        const emptyMsg = lang === 'en' ? 'No locals watched' : 'Chưa có biến theo dõi';
        watchItemsLayer.appendChild(
          createSvgEl(
            'text',
            {
              x: watchX + watchW / 2,
              y: watchY + watchH / 2 + 16,
              'text-anchor': 'middle',
              fill: '#94a3b8',
              'font-family': monoFamily,
              'font-size': '21',
            },
            emptyMsg,
          ),
        );
      } else if (isWide) {
        const cardX = watchX + 18;
        const cardW = watchW - 36;
        const startY = watchY + 66;
        const cardH = 78;
        const gapY = 12;

        vars.forEach((v, vi) => {
          const cy = startY + vi * (cardH + gapY);
          const vName = String(v.name ?? '');
          const vVal = String(v.value ?? '');
          const changed = prevStep !== null && prevVals.get(vName) !== vVal;

          watchItemsLayer.appendChild(
            createSvgEl('rect', {
              x: cardX,
              y: cy,
              width: cardW,
              height: cardH,
              rx: 14,
              fill: changed ? '#1e293b' : '#162032',
              stroke: changed ? '#fbbf24' : '#2b3b55',
              'stroke-width': changed ? '2.5' : '1.5',
            }),
          );

          const nameEl = createSvgEl(
            'text',
            {
              x: cardX + 18,
              y: cy + 31,
              fill: '#7dd3fc',
              'font-family': monoFamily,
              'font-size': '20',
              'font-weight': '700',
            },
            vName,
          );
          fitSvgTextBox(nameEl, vName, cardW * 0.48, 20, true);
          watchItemsLayer.appendChild(nameEl);

          const valEl = createSvgEl(
            'text',
            {
              x: cardX + cardW - 18,
              y: cy + 56,
              'text-anchor': 'end',
              fill: changed ? '#fde68a' : '#f8fafc',
              'font-family': monoFamily,
              'font-size': '25',
              'font-weight': '800',
            },
            `= ${vVal}`,
          );
          fitSvgTextBox(valEl, `= ${vVal}`, cardW - 36, 25, true);
          watchItemsLayer.appendChild(valEl);
        });
      } else {
        // 9:16 compact multi-chip grid (up to 3 cols x 2 rows inside 912 x 136 body)
        const cols = vars.length <= 2 ? 2 : 3;
        const padX = 16;
        const gapX = 12;
        const gapY = 10;
        const chipW = Math.floor((watchW - padX * 2 - gapX * (cols - 1)) / cols);
        const chipH = vars.length <= 3 ? 112 : 58;
        const startY = watchY + 54;

        vars.forEach((v, vi) => {
          const col = vi % cols;
          const row = Math.floor(vi / cols);
          const cx = padX + col * (chipW + gapX);
          const cy = startY + row * (chipH + gapY);
          const vName = String(v.name ?? '');
          const vVal = String(v.value ?? '');
          const changed = prevStep !== null && prevVals.get(vName) !== vVal;

          watchItemsLayer.appendChild(
            createSvgEl('rect', {
              x: cx,
              y: cy,
              width: chipW,
              height: chipH,
              rx: 12,
              fill: changed ? '#1e293b' : '#162032',
              stroke: changed ? '#fbbf24' : '#2b3b55',
              'stroke-width': changed ? '2.5' : '1.5',
            }),
          );

          if (vars.length <= 3) {
            const nEl = createSvgEl(
              'text',
              {
                x: cx + 14,
                y: cy + 38,
                fill: '#7dd3fc',
                'font-family': monoFamily,
                'font-size': '20',
                'font-weight': '700',
              },
              vName,
            );
            fitSvgTextBox(nEl, vName, chipW - 28, 20, true);
            watchItemsLayer.appendChild(nEl);

            const vEl = createSvgEl(
              'text',
              {
                x: cx + 14,
                y: cy + 84,
                fill: changed ? '#fde68a' : '#f8fafc',
                'font-family': monoFamily,
                'font-size': '25',
                'font-weight': '800',
              },
              `= ${vVal}`,
            );
            fitSvgTextBox(vEl, `= ${vVal}`, chipW - 28, 25, true);
            watchItemsLayer.appendChild(vEl);
          } else {
            const pairStr = `${vName} = ${vVal}`;
            const pEl = createSvgEl(
              'text',
              {
                x: cx + chipW / 2,
                y: cy + 37,
                'text-anchor': 'middle',
                fill: changed ? '#fde68a' : '#f8fafc',
                'font-family': monoFamily,
                'font-size': '21',
                'font-weight': '700',
              },
              pairStr,
            );
            fitSvgTextBox(pEl, pairStr, chipW - 20, 21, true);
            watchItemsLayer.appendChild(pEl);
          }
        });
      }
    }
  });
}

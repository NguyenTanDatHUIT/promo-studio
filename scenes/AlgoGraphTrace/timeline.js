import {
  createSvgEl,
  fitSvgTextBox,
  formatTraceStepPresentation,
  resolveStepProgress,
} from '../_shared/code-highlight.js';
import {
  attachSceneTransition,
  populateSceneSlots,
  resolveSceneRoot,
} from '../_shared/timeline.js';

function resolveNodeVisual(state) {
  switch (state) {
    case 'current':
      return {
        fill: 'var(--c-primary)',
        stroke: 'var(--c-accent)',
        strokeWidth: '5',
        dash: '',
        textFill: 'var(--c-on-primary)',
        halo: true,
      };
    case 'path':
      return {
        fill: 'var(--c-primary)',
        stroke: 'var(--c-accent)',
        strokeWidth: '5',
        dash: '',
        textFill: 'var(--c-on-primary)',
        halo: true,
      };
    case 'frontier':
      return {
        fill: 'var(--c-surface)',
        stroke: 'var(--c-accent)',
        strokeWidth: '4.5',
        dash: '7 4',
        textFill: 'var(--c-text)',
        halo: false,
      };
    case 'visited':
      return {
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-primary)',
        strokeWidth: '3.5',
        dash: '',
        textFill: 'var(--c-primary)',
        halo: false,
      };
    default:
      return {
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-muted)',
        strokeWidth: '2.5',
        dash: '',
        textFill: 'var(--c-text)',
        halo: false,
      };
  }
}

function resolveEdgeVisual(state) {
  switch (state) {
    case 'path':
      return {
        stroke: 'var(--c-primary)',
        width: '6.5',
        opacity: '1',
        dash: '',
        glow: true,
      };
    case 'relaxed':
      return {
        stroke: 'var(--c-accent)',
        width: '5.5',
        opacity: '1',
        dash: '',
        glow: true,
      };
    case 'active':
      return {
        stroke: 'var(--c-accent)',
        width: '5',
        opacity: '0.95',
        dash: '9 5',
        glow: false,
      };
    default:
      return {
        stroke: 'var(--c-muted)',
        width: '3',
        opacity: '0.45',
        dash: '',
        glow: false,
      };
  }
}

export function build(tl, ctx) {
  const section = resolveSceneRoot(ctx, 'AlgoGraphTrace');
  if (!section) return;

  populateSceneSlots(section, ctx.props, ctx.assets);
  attachSceneTransition(tl, section, ctx.transitionIn);

  const props = ctx.props || {};
  const lang = ctx.lang === 'en' ? 'en' : 'vi';
  const isWide = ctx.format === '16:9';
  const directed = Boolean(props.directed);

  const nodes = Array.isArray(props.nodes) && props.nodes.length >= 2
    ? props.nodes.slice(0, 9)
    : [
        { id: 'A', label: 'A', x: 25, y: 50 },
        { id: 'B', label: 'B', x: 75, y: 50 },
      ];
  const edges = Array.isArray(props.edges) ? props.edges.slice(0, 16) : [];
  const steps = Array.isArray(props.steps) && props.steps.length > 0
    ? props.steps.slice(0, 8)
    : [{ caption: props.title || '' }];

  const hasAux =
    Boolean(props.auxTitle) ||
    steps.some((s) => Array.isArray(s?.auxItems) && s.auxItems.length > 0);

  const titleEl = section.querySelector('.algo-graph-title');
  const stageEl = section.querySelector('[data-graph-stage]');
  const captionCardEl = section.querySelector('.algo-graph-caption-card');
  const captionEl = section.querySelector('[data-graph-caption]');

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
  const vh = isWide ? 508 : 708;

  const monoFamily = "var(--f-mono, 'Cascadia Mono', 'Consolas', 'Be Vietnam Pro', monospace)";
  const headingFamily = "var(--f-heading), sans-serif";

  // Graph coordinate area
  const graphLeft = 24;
  const graphRight = isWide && hasAux ? 1170 : vw - 24;
  const graphTop = 68;
  const graphBottom = !isWide && hasAux ? 548 : vh - 46;
  const nodeR = nodes.length >= 8 ? 31 : 35;

  const nodeMap = new Map();
  for (const n of nodes) {
    const nx = graphLeft + (Math.max(8, Math.min(92, Number(n.x) || 50)) / 100) * (graphRight - graphLeft);
    const ny = graphTop + (Math.max(10, Math.min(90, Number(n.y) || 50)) / 100) * (graphBottom - graphTop);
    nodeMap.set(String(n.id), { raw: n, cx: nx, cy: ny });
  }

  // Detect bidirectional edge pairs so opposing edges offset cleanly
  const edgePairSet = new Set(edges.map((e) => `${e.from}->${e.to}`));

  let stepBadgeText = null;
  let auxItemsLayer = null;
  const edgeRefs = [];
  const nodeRefs = [];

  if (stageEl) {
    stageEl.textContent = '';
    const svg = createSvgEl('svg', {
      viewBox: `0 0 ${vw} ${vh}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    // Top Header: Step pill + State legend
    const stepPillW = isWide ? 196 : 176;
    svg.appendChild(
      createSvgEl('rect', {
        x: 16,
        y: 12,
        width: stepPillW,
        height: 44,
        rx: 22,
        fill: 'var(--c-primary)',
      }),
    );
    stepBadgeText = createSvgEl(
      'text',
      {
        x: 16 + stepPillW / 2,
        y: 41,
        'text-anchor': 'middle',
        fill: 'var(--c-on-primary)',
        'font-family': headingFamily,
        'font-size': isWide ? '21' : '19',
        'font-weight': '800',
      },
      '',
    );
    svg.appendChild(stepBadgeText);

    const legend =
      lang === 'en'
        ? [
            { label: 'Current / Path', fill: 'var(--c-primary)', stroke: 'var(--c-accent)' },
            { label: 'Frontier', fill: 'var(--c-surface)', stroke: 'var(--c-accent)', dash: '5 3' },
            { label: 'Visited', fill: 'var(--c-bg-2)', stroke: 'var(--c-primary)' },
          ]
        : [
            { label: isWide ? 'Đang xét / Đường đi' : 'Đang xét', fill: 'var(--c-primary)', stroke: 'var(--c-accent)' },
            { label: 'Kề (Frontier)', fill: 'var(--c-surface)', stroke: 'var(--c-accent)', dash: '5 3' },
            { label: 'Đã thăm', fill: 'var(--c-bg-2)', stroke: 'var(--c-primary)' },
          ];

    const legStart = isWide ? 240 : 216;
    const legGap = isWide ? 268 : 222;
    legend.forEach((lg, li) => {
      const lx = legStart + li * legGap;
      const g = createSvgEl('g');
      const cAttrs = {
        cx: lx + 10,
        cy: 34,
        r: '9',
        fill: lg.fill,
        stroke: lg.stroke,
        'stroke-width': '3',
      };
      if (lg.dash) cAttrs['stroke-dasharray'] = lg.dash;
      g.appendChild(createSvgEl('circle', cAttrs));
      g.appendChild(
        createSvgEl(
          'text',
          {
            x: lx + 26,
            y: 40,
            fill: 'var(--c-muted)',
            'font-family': headingFamily,
            'font-size': isWide ? '19' : '18',
            'font-weight': '700',
          },
          lg.label,
        ),
      );
      svg.appendChild(g);
    });

    // ---- Edges Layer ----
    const edgesLayer = createSvgEl('g');
    for (const edge of edges) {
      const u = nodeMap.get(String(edge.from));
      const v = nodeMap.get(String(edge.to));
      if (!u || !v) continue;

      const dx = v.cx - u.cx;
      const dy = v.cy - u.cy;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / dist;
      const uy = dy / dist;

      const hasReverse = directed && edgePairSet.has(`${edge.to}->${edge.from}`);
      const perpOffset = hasReverse ? 12 : 0;
      const nx = -uy * perpOffset;
      const ny = ux * perpOffset;

      const startPad = nodeR + 3;
      const endPad = nodeR + (directed ? 16 : 3);
      const x1 = u.cx + ux * startPad + nx;
      const y1 = u.cy + uy * startPad + ny;
      const x2 = v.cx - ux * endPad + nx;
      const y2 = v.cy - uy * endPad + ny;

      const glowLine = createSvgEl('line', {
        x1,
        y1,
        x2,
        y2,
        stroke: 'var(--c-accent)',
        'stroke-width': '13',
        'stroke-linecap': 'round',
        opacity: '0',
      });
      edgesLayer.appendChild(glowLine);

      const mainLine = createSvgEl('line', {
        x1,
        y1,
        x2,
        y2,
        stroke: 'var(--c-muted)',
        'stroke-width': '3',
        'stroke-linecap': 'round',
        opacity: '0.45',
      });
      edgesLayer.appendChild(mainLine);

      let arrowPoly = null;
      if (directed) {
        const tipX = v.cx - ux * (nodeR + 3) + nx;
        const tipY = v.cy - uy * (nodeR + 3) + ny;
        const baseX = tipX - ux * 15;
        const baseY = tipY - uy * 15;
        const wingX = -uy * 7.5;
        const wingY = ux * 7.5;
        arrowPoly = createSvgEl('polygon', {
          points: `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(baseX + wingX).toFixed(1)},${(baseY + wingY).toFixed(1)} ${(baseX - wingX).toFixed(1)},${(baseY - wingY).toFixed(1)}`,
          fill: 'var(--c-muted)',
          opacity: '0.65',
        });
        edgesLayer.appendChild(arrowPoly);
      }

      let weightRect = null;
      if (edge.weight !== undefined && String(edge.weight).trim() !== '') {
        const wStr = String(edge.weight).trim();
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const wW = Math.max(38, wStr.length * 14 + 20);
        const wH = 30;
        weightRect = createSvgEl('rect', {
          x: mx - wW / 2,
          y: my - wH / 2,
          width: wW,
          height: wH,
          rx: 10,
          fill: 'var(--c-surface)',
          stroke: 'var(--c-muted)',
          'stroke-width': '2',
        });
        const weightText = createSvgEl(
          'text',
          {
            x: mx,
            y: my + 7,
            'text-anchor': 'middle',
            fill: 'var(--c-text)',
            'font-family': monoFamily,
            'font-size': '19',
            'font-weight': '800',
          },
          wStr,
        );
        fitSvgTextBox(weightText, wStr, wW - 10, 19, true);
        edgesLayer.appendChild(weightRect);
        edgesLayer.appendChild(weightText);
      }

      edgeRefs.push({
        from: String(edge.from),
        to: String(edge.to),
        glowLine,
        mainLine,
        arrowPoly,
        weightRect,
      });
    }
    svg.appendChild(edgesLayer);

    // ---- Nodes Layer ----
    const nodesLayer = createSvgEl('g');
    for (const [id, info] of nodeMap.entries()) {
      const g = createSvgEl('g');

      const haloEl = createSvgEl('circle', {
        cx: info.cx,
        cy: info.cy,
        r: String(nodeR + 9),
        fill: 'none',
        stroke: 'var(--c-accent)',
        'stroke-width': '3.5',
        opacity: '0',
      });
      g.appendChild(haloEl);

      const circleEl = createSvgEl('circle', {
        cx: info.cx,
        cy: info.cy,
        r: String(nodeR),
        fill: 'var(--c-bg-2)',
        stroke: 'var(--c-muted)',
        'stroke-width': '2.5',
      });
      g.appendChild(circleEl);

      const labelStr = String(info.raw.label ?? id);
      const labelFont = labelStr.length >= 4 ? 20 : 25;
      const labelEl = createSvgEl(
        'text',
        {
          x: info.cx,
          y: info.cy + labelFont * 0.35,
          'text-anchor': 'middle',
          fill: 'var(--c-text)',
          'font-family': headingFamily,
          'font-size': String(labelFont),
          'font-weight': '800',
        },
        labelStr,
      );
      fitSvgTextBox(labelEl, labelStr, nodeR * 1.65, labelFont, false);
      g.appendChild(labelEl);

      // Sublabel pill beneath node
      const subW = 96;
      const subH = 28;
      const subY = info.cy + nodeR + 8;
      const subRect = createSvgEl('rect', {
        x: info.cx - subW / 2,
        y: subY,
        width: subW,
        height: subH,
        rx: 14,
        fill: 'var(--c-surface)',
        stroke: 'var(--c-primary)',
        'stroke-opacity': '0.45',
        'stroke-width': '1.8',
        opacity: '0',
      });
      const subText = createSvgEl(
        'text',
        {
          x: info.cx,
          y: subY + 20,
          'text-anchor': 'middle',
          fill: 'var(--c-text)',
          'font-family': monoFamily,
          'font-size': '18',
          'font-weight': '700',
          opacity: '0',
        },
        '',
      );
      g.appendChild(subRect);
      g.appendChild(subText);

      nodesLayer.appendChild(g);
      nodeRefs.push({
        id,
        defaultSublabel: info.raw.sublabel ? String(info.raw.sublabel) : '',
        cx: info.cx,
        haloEl,
        circleEl,
        labelEl,
        subRect,
        subText,
      });
    }
    svg.appendChild(nodesLayer);

    // ---- Auxiliary Panel (Queue / Stack / Dist) ----
    if (hasAux) {
      const auxTitleStr = String(
        props.auxTitle || (lang === 'en' ? 'Queue / Frontier' : 'Hàng đợi / Trạng thái'),
      );
      if (isWide) {
        const ax = 1204;
        const ay = 12;
        const aw = vw - ax - 14;
        const ah = vh - 24;
        svg.appendChild(
          createSvgEl('rect', {
            x: ax,
            y: ay,
            width: aw,
            height: ah,
            rx: 20,
            fill: 'var(--c-bg-2)',
            stroke: 'var(--c-primary)',
            'stroke-opacity': '0.32',
            'stroke-width': '2',
          }),
        );
        const hdrEl = createSvgEl(
          'text',
          {
            x: ax + 22,
            y: ay + 40,
            fill: 'var(--c-primary)',
            'font-family': headingFamily,
            'font-size': '21',
            'font-weight': '800',
            'letter-spacing': '0.8',
          },
          auxTitleStr.toUpperCase(),
        );
        fitSvgTextBox(hdrEl, auxTitleStr.toUpperCase(), aw - 44, 21, false);
        svg.appendChild(hdrEl);
      } else {
        const ax = 16;
        const ay = 588;
        const aw = vw - 32;
        const ah = 108;
        svg.appendChild(
          createSvgEl('rect', {
            x: ax,
            y: ay,
            width: aw,
            height: ah,
            rx: 18,
            fill: 'var(--c-bg-2)',
            stroke: 'var(--c-primary)',
            'stroke-opacity': '0.32',
            'stroke-width': '2',
          }),
        );
        const hdrEl = createSvgEl(
          'text',
          {
            x: ax + 20,
            y: ay + 32,
            fill: 'var(--c-primary)',
            'font-family': headingFamily,
            'font-size': '19',
            'font-weight': '800',
          },
          auxTitleStr.toUpperCase(),
        );
        fitSvgTextBox(hdrEl, auxTitleStr.toUpperCase(), aw - 40, 19, false);
        svg.appendChild(hdrEl);
      }

      auxItemsLayer = createSvgEl('g');
      svg.appendChild(auxItemsLayer);
    }

    stageEl.appendChild(svg);
  }

  tl.onSeek((localT) => {
    const { index: stepIdx } = resolveStepProgress(
      steps.length,
      localT,
      tl.duration,
      ctx.lineTimings,
    );
    const step = steps[stepIdx] || steps[0] || {};

    const stepPres = formatTraceStepPresentation(steps, stepIdx, step.caption ?? '', lang);

    if (captionEl) {
      captionEl.textContent = stepPres.cleanText;
    }

    if (stepBadgeText) {
      stepBadgeText.textContent = stepPres.badgeLabel;
    }

    // Active edge lookup
    const activeEdgeMap = new Map();
    if (Array.isArray(step.activeEdges)) {
      for (const ae of step.activeEdges) {
        if (!ae) continue;
        const st = ae.state || 'active';
        activeEdgeMap.set(`${ae.from}->${ae.to}`, st);
        if (!directed) {
          activeEdgeMap.set(`${ae.to}->${ae.from}`, st);
        }
      }
    }

    for (const er of edgeRefs) {
      const st = activeEdgeMap.get(`${er.from}->${er.to}`) || 'default';
      const vis = resolveEdgeVisual(st);
      er.mainLine.setAttribute('stroke', vis.stroke);
      er.mainLine.setAttribute('stroke-width', vis.width);
      er.mainLine.setAttribute('opacity', vis.opacity);
      if (vis.dash) {
        er.mainLine.setAttribute('stroke-dasharray', vis.dash);
      } else if (typeof er.mainLine.removeAttribute === 'function') {
        er.mainLine.removeAttribute('stroke-dasharray');
      }
      er.glowLine.setAttribute('opacity', vis.glow ? '0.24' : '0');
      if (er.arrowPoly) {
        er.arrowPoly.setAttribute('fill', vis.stroke);
        er.arrowPoly.setAttribute('opacity', st === 'default' ? '0.65' : '1');
      }
      if (er.weightRect) {
        er.weightRect.setAttribute('stroke', vis.stroke);
      }
    }

    const nodeStates = step.nodeStates && typeof step.nodeStates === 'object' ? step.nodeStates : {};
    const nodeSubs = step.nodeSublabels && typeof step.nodeSublabels === 'object' ? step.nodeSublabels : {};

    for (const nr of nodeRefs) {
      const st = nodeStates[nr.id] || 'default';
      const vis = resolveNodeVisual(st);
      nr.circleEl.setAttribute('fill', vis.fill);
      nr.circleEl.setAttribute('stroke', vis.stroke);
      nr.circleEl.setAttribute('stroke-width', vis.strokeWidth);
      if (vis.dash) {
        nr.circleEl.setAttribute('stroke-dasharray', vis.dash);
      } else if (typeof nr.circleEl.removeAttribute === 'function') {
        nr.circleEl.removeAttribute('stroke-dasharray');
      }
      nr.labelEl.setAttribute('fill', vis.textFill);

      if (vis.halo) {
        const pulse = 0.45 + 0.32 * Math.sin(localT * Math.PI * 3);
        nr.haloEl.setAttribute('opacity', pulse.toFixed(2));
      } else {
        nr.haloEl.setAttribute('opacity', '0');
      }

      const subStr =
        nodeSubs[nr.id] !== undefined ? String(nodeSubs[nr.id]) : nr.defaultSublabel;
      if (subStr) {
        const subW = Math.max(76, Math.min(136, subStr.length * 12 + 26));
        nr.subRect.setAttribute('x', String(nr.cx - subW / 2));
        nr.subRect.setAttribute('width', String(subW));
        nr.subRect.setAttribute('opacity', '1');
        nr.subText.setAttribute('opacity', '1');
        nr.subText.textContent = subStr;
        fitSvgTextBox(nr.subText, subStr, subW - 14, 18, true);
      } else {
        nr.subRect.setAttribute('opacity', '0');
        nr.subText.setAttribute('opacity', '0');
        nr.subText.textContent = '';
      }
    }

    if (auxItemsLayer && hasAux) {
      auxItemsLayer.textContent = '';
      const auxItems = Array.isArray(step.auxItems) ? step.auxItems.slice(0, 8) : [];
      if (auxItems.length === 0) {
        const emptyLabel = lang === 'en' ? '(empty)' : '(trống)';
        auxItemsLayer.appendChild(
          createSvgEl(
            'text',
            {
              x: isWide ? 1228 : 36,
              y: isWide ? 96 : 666,
              fill: 'var(--c-muted)',
              'font-family': monoFamily,
              'font-size': '20',
            },
            emptyLabel,
          ),
        );
      } else if (isWide) {
        const ax = 1222;
        const aw = vw - 1204 - 14 - 36;
        const cols = auxItems.length > 5 ? 2 : 1;
        const chipW = cols === 2 ? Math.floor((aw - 12) / 2) : aw;
        const chipH = cols === 2 ? 64 : 68;
        const gapY = 12;

        auxItems.forEach((item, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const cx = ax + col * (chipW + 12);
          const cy = 68 + row * (chipH + gapY);
          const isHead = idx === 0;

          auxItemsLayer.appendChild(
            createSvgEl('rect', {
              x: cx,
              y: cy,
              width: chipW,
              height: chipH,
              rx: 14,
              fill: isHead ? 'var(--c-primary)' : 'var(--c-surface)',
              stroke: isHead ? 'var(--c-primary)' : 'var(--c-muted)',
              'stroke-opacity': isHead ? '1' : '0.4',
              'stroke-width': '2',
            }),
          );
          const tEl = createSvgEl(
            'text',
            {
              x: cx + chipW / 2,
              y: cy + chipH / 2 + 8,
              'text-anchor': 'middle',
              fill: isHead ? 'var(--c-on-primary)' : 'var(--c-text)',
              'font-family': monoFamily,
              'font-size': '22',
              'font-weight': '800',
            },
            String(item),
          );
          fitSvgTextBox(tEl, String(item), chipW - 22, 22, true);
          auxItemsLayer.appendChild(tEl);
        });
      } else {
        // 9:16 horizontal/grid strip inside y=632..688
        const ax = 32;
        const aw = vw - 64;
        const count = auxItems.length;
        const gapX = 10;
        const chipW = Math.min(200, Math.floor((aw - gapX * (count - 1)) / count));
        const chipH = 44;
        const cy = 636;

        auxItems.forEach((item, idx) => {
          const cx = ax + idx * (chipW + gapX);
          const isHead = idx === 0;
          auxItemsLayer.appendChild(
            createSvgEl('rect', {
              x: cx,
              y: cy,
              width: chipW,
              height: chipH,
              rx: 12,
              fill: isHead ? 'var(--c-primary)' : 'var(--c-surface)',
              stroke: isHead ? 'var(--c-primary)' : 'var(--c-muted)',
              'stroke-opacity': isHead ? '1' : '0.4',
              'stroke-width': '2',
            }),
          );
          const tEl = createSvgEl(
            'text',
            {
              x: cx + chipW / 2,
              y: cy + 29,
              'text-anchor': 'middle',
              fill: isHead ? 'var(--c-on-primary)' : 'var(--c-text)',
              'font-family': monoFamily,
              'font-size': count >= 6 ? '17' : '20',
              'font-weight': '800',
            },
            String(item),
          );
          fitSvgTextBox(tEl, String(item), chipW - 14, count >= 6 ? 17 : 20, true);
          auxItemsLayer.appendChild(tEl);
        });
      }
    }
  });
}

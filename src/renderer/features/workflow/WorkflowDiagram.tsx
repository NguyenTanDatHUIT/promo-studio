import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { NodeId, NodeState } from '@shared/schemas/common';
import { WORKFLOW_NODES } from '@shared/workflow';
import { Button } from '../../components';
import { useT } from '../../i18n';
import { WORKFLOW_LANE_KEYS, WORKFLOW_NODE_KEYS, WORKFLOW_STATE_KEYS } from '../../i18n/keys';
import {
  computeWorkflowGeometry,
  type EdgeSegment,
  type LaneLabelPos,
} from './diagramGeometry';
import type { ActiveLoopEdge, NodeVisualState } from './workflowHydration';

const NODE_ICONS: Record<NodeId, string> = {
  ingest: '↓',
  strategy: '✦',
  script: '✎',
  script_review: '⚖',
  script_approval: '✋',
  storyboard: '▦',
  storyboard_review: '⚖',
  storyboard_approval: '✋',
  voice: '♪',
  align: '≋',
  compose: '◧',
  render: '▶',
  visual_qa: '◉',
  done: '★',
};

export interface WorkflowDiagramProps {
  nodes: Record<NodeId, NodeVisualState>;
  activeLoops: ActiveLoopEdge[];
  selectedNodeId: NodeId | null;
  onSelectNode: (nodeId: NodeId) => void;
}

export function WorkflowDiagram({
  nodes,
  activeLoops,
  selectedNodeId,
  onSelectNode,
}: WorkflowDiagramProps) {
  const { t } = useT();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Partial<Record<NodeId, HTMLButtonElement | null>>>({});

  const [narrow, setNarrow] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [docHidden, setDocHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [edges, setEdges] = useState<EdgeSegment[]>([]);
  const [svgBounds, setSvgBounds] = useState({ w: 900, h: 320 });
  const [lanePositions, setLanePositions] = useState<LaneLabelPos[]>([]);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    const onVisibility = () => setDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const recomputeGeometry = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const geom = computeWorkflowGeometry(
      canvas,
      nodeRefs.current,
      nodes,
      activeLoops,
      (attempt) => t('workflow.loopLabel', { n: attempt }),
    );
    setEdges(geom.edges);
    setLanePositions(geom.lanePositions);
    setSvgBounds(geom.svgBounds);
  }, [activeLoops, nodes, t]);

  useLayoutEffect(() => {
    recomputeGeometry();
  }, [narrow, recomputeGeometry]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? window.innerWidth;
      setNarrow(width < 880 || window.innerWidth < 1100);
      recomputeGeometry();
    });
    ro.observe(vp);
    return () => ro.disconnect();
  }, [recomputeGeometry]);

  useEffect(() => {
    if (dragRef.current.active) return;
    const runningMeta = WORKFLOW_NODES.find((m) => nodes[m.id].state === 'running');
    if (!runningMeta) return;
    const el = nodeRefs.current[runningMeta.id];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [nodes]);

  const handleNodeKeyDown = (idx: number, event: KeyboardEvent<HTMLButtonElement>) => {
    let targetIdx: number | null = null;
    if (event.key === 'ArrowRight') targetIdx = Math.min(WORKFLOW_NODES.length - 1, idx + 1);
    else if (event.key === 'ArrowLeft') targetIdx = Math.max(0, idx - 1);
    else if (event.key === 'ArrowDown') {
      targetIdx = Math.min(WORKFLOW_NODES.length - 1, idx + (narrow ? 2 : 7));
    } else if (event.key === 'ArrowUp') {
      targetIdx = Math.max(0, idx - (narrow ? 2 : 7));
    }

    if (targetIdx !== null) {
      event.preventDefault();
      const targetMeta = WORKFLOW_NODES[targetIdx];
      if (targetMeta) {
        nodeRefs.current[targetMeta.id]?.focus();
      }
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (event.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (event.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const renderNodeButton = (meta: (typeof WORKFLOW_NODES)[number], idx: number) => {
    const info = nodes[meta.id];
    const st: NodeState = info.state;
    const stateLabel = t(WORKFLOW_STATE_KEYS[st]);
    const nodeName = t(WORKFLOW_NODE_KEYS[meta.id]);
    const attemptLabel =
      info.attempts > 1 ? t('workflow.attempt', { n: info.attempts, max: 3 }) : '';
    const subText = info.message || attemptLabel || stateLabel;
    const detailParts: string[] = [];
    if (subText !== stateLabel) detailParts.push(stateLabel);
    if (attemptLabel && !subText.includes(attemptLabel)) detailParts.push(attemptLabel);
    const pct = info.progress !== undefined ? Math.round(info.progress * 100) : 0;
    const iconChar =
      st === 'done' ? '✓' : st === 'error' ? '!' : st === 'skipped' ? '–' : NODE_ICONS[meta.id];

    return (
      <button
        key={meta.id}
        ref={(el) => {
          nodeRefs.current[meta.id] = el;
        }}
        type="button"
        data-node-id={meta.id}
        data-node-state={st}
        className={[
          'wf-node',
          `wf-node--${st}`,
          meta.isGate ? 'wf-node--gate' : '',
          selectedNodeId === meta.id ? 'wf-node--selected' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label={t('workflow.nodeLabel', {
          name: nodeName,
          state: subText,
          detail: detailParts.length > 0 ? `, ${detailParts.join(', ')}` : '',
        })}
        title={`${nodeName} — ${subText}`}
        onClick={() => onSelectNode(meta.id)}
        onKeyDown={(e) => handleNodeKeyDown(idx, e)}
      >
        <span className="wf-node__top">
          <span className="wf-node__icon" aria-hidden="true">
            {iconChar}
          </span>
          {' '}
          <span>{nodeName}</span>
        </span>
        {' '}
        <span className="wf-node__sub">{subText}</span>
        <span className="wf-node__pg" aria-hidden="true">
          <span
            className={`wf-node__pg-fill ${
              st === 'running' && info.progress === undefined
                ? 'wf-node__pg-fill--indeterminate'
                : ''
            }`.trim()}
            style={
              st === 'running' && info.progress === undefined
                ? undefined
                : { width: `${pct}%` }
            }
          />
        </span>
      </button>
    );
  };

  const legendStates: ReadonlyArray<NodeState> = ['running', 'done', 'waiting', 'error', 'skipped'];

  return (
    <div className={`wf-stage-shell ${docHidden ? 'wf-stage-shell--paused' : ''}`.trim()}>
      <div className="wf-stage-toolbar">
        <div className="row-wrap">
          <span className="field__hint">{t('workflow.title')}</span>
          <div className="wf-legend" aria-hidden="true">
            {legendStates.map((st) => (
              <span key={st} className={`wf-legend__item wf-legend__item--${st}`}>
                <span className="wf-legend__dot" />
                <span>{t(WORKFLOW_STATE_KEYS[st])}</span>
              </span>
            ))}
          </div>
        </div>
        <div className="row">
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('workflow.zoomOut')}
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
          >
            <span aria-hidden="true">−</span>
          </Button>
          <span className="field__hint tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('workflow.zoomIn')}
            onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
          >
            <span aria-hidden="true">+</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            {t('workflow.center')}
          </Button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="wf-stage-viewport"
        tabIndex={0}
        aria-label={t('workflow.title')}
        onWheel={(event) => {
          if (event.ctrlKey) {
            event.preventDefault();
            const delta = event.deltaY < 0 ? 0.1 : -0.1;
            setZoom((z) => Math.min(1.4, Math.max(0.7, Number((z + delta).toFixed(2)))));
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          ref={canvasRef}
          className={`wf-stage-canvas ${narrow ? 'wf-stage-canvas--narrow' : ''}`.trim()}
          style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
        >
          <svg
            className="wf-edges"
            width={svgBounds.w}
            height={svgBounds.h}
            aria-hidden="true"
          >
            {edges.map((edge, idx) => (
              <path key={idx} d={edge.d} className={edge.className} />
            ))}
          </svg>

          {edges.map((edge, idx) =>
            edge.label && edge.labelX !== undefined && edge.labelY !== undefined ? (
              <span
                key={`lbl-${idx}`}
                className="wf-loop-badge"
                style={{ left: edge.labelX, top: edge.labelY, transform: 'translate(-50%, -50%)' }}
              >
                {edge.label}
              </span>
            ) : null,
          )}

          {lanePositions.map((lp) => (
            <div
              key={lp.lane}
              className="wf-lane-label"
              style={{ left: lp.left, top: lp.top }}
            >
              {t(WORKFLOW_LANE_KEYS[lp.lane])}
            </div>
          ))}

          <div className="wf-row">
            {WORKFLOW_NODES.slice(0, 7).map((meta, idx) => renderNodeButton(meta, idx))}
          </div>
          <div className="wf-row">
            {WORKFLOW_NODES.slice(7).map((meta, idx) => renderNodeButton(meta, idx + 7))}
          </div>
        </div>
      </div>

      <ol className="sr-only" aria-live="polite">
        {WORKFLOW_NODES.map((meta) => (
          <li key={meta.id}>
            {t(WORKFLOW_NODE_KEYS[meta.id])}: {t(WORKFLOW_STATE_KEYS[nodes[meta.id].state])}
          </li>
        ))}
      </ol>
    </div>
  );
}

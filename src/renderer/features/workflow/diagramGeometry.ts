import type { NodeId } from '@shared/schemas/common';
import { WORKFLOW_NODES, type WorkflowLane } from '@shared/workflow';
import type { ActiveLoopEdge, NodeVisualState } from './workflowHydration';

export interface EdgeSegment {
  d: string;
  className: string;
  label?: string;
  labelX?: number;
  labelY?: number;
}

export interface LaneLabelPos {
  lane: WorkflowLane;
  left: number;
  top: number;
}

const LANE_START_NODES: ReadonlyArray<{ lane: WorkflowLane; nodeId: NodeId }> = [
  { lane: 'prepare', nodeId: 'ingest' },
  { lane: 'script', nodeId: 'script' },
  { lane: 'scenes', nodeId: 'storyboard' },
  { lane: 'production', nodeId: 'voice' },
];

export function computeWorkflowGeometry(
  canvas: HTMLElement,
  nodeRefs: Partial<Record<NodeId, HTMLButtonElement | null>>,
  nodes: Record<NodeId, NodeVisualState>,
  activeLoops: ActiveLoopEdge[],
  formatLoopLabel: (attempt: number) => string,
): { edges: EdgeSegment[]; lanePositions: LaneLabelPos[]; svgBounds: { w: number; h: number } } {
  const box = (id: NodeId) => {
    const el = nodeRefs[id];
    if (!el) return null;
    let x = 0;
    let y = 0;
    let cur: HTMLElement | null = el;
    while (cur && cur !== canvas) {
      x += cur.offsetLeft;
      y += cur.offsetTop;
      cur = cur.offsetParent as HTMLElement | null;
    }
    return {
      l: x,
      r: x + el.offsetWidth,
      t: y,
      b: y + el.offsetHeight,
      cx: x + el.offsetWidth / 2,
      cy: y + el.offsetHeight / 2,
    };
  };

  const edges: EdgeSegment[] = [];
  for (let i = 0; i < WORKFLOW_NODES.length - 1; i++) {
    const currMeta = WORKFLOW_NODES[i]!;
    const nextMeta = WORKFLOW_NODES[i + 1]!;
    const sa = nodes[currMeta.id].state;
    const sb = nodes[nextMeta.id].state;
    if (sa === 'skipped' || (sb === 'skipped' && i + 1 < WORKFLOW_NODES.length - 1)) {
      continue;
    }
    const a = box(currMeta.id);
    const b = box(nextMeta.id);
    if (!a || !b) continue;

    let cls = 'wf-edge';
    if (sa === 'done' && (sb === 'done' || sb === 'skipped')) cls = 'wf-edge wf-edge--done';
    if (sa === 'done' && (sb === 'running' || sb === 'waiting')) {
      cls = 'wf-edge wf-edge--active';
    }

    const sameRow = Math.abs(a.cy - b.cy) < 20 && b.l >= a.r - 4;
    const d = sameRow
      ? `M ${a.r} ${a.cy} L ${b.l} ${b.cy}`
      : `M ${a.cx} ${a.b} C ${a.cx} ${a.b + 36}, ${b.cx} ${b.t - 36}, ${b.cx} ${b.t}`;
    edges.push({ d, className: cls });
  }

  if (nodes.storyboard_approval.state === 'skipped') {
    const a = box('storyboard_review');
    const b = box('voice');
    if (a && b) {
      const sa = nodes.storyboard_review.state;
      const sb = nodes.voice.state;
      let cls = 'wf-edge';
      if (sa === 'done' && sb === 'done') cls = 'wf-edge wf-edge--done';
      if (sa === 'done' && sb === 'running') cls = 'wf-edge wf-edge--active';
      edges.push({
        d: `M ${a.cx} ${a.b} C ${a.cx} ${a.b + 42}, ${b.cx} ${b.t - 42}, ${b.cx} ${b.t}`,
        className: cls,
      });
    }
  }

  const staticLoops: Array<{ from: NodeId; to: NodeId; lift: number }> = [
    { from: 'script_review', to: 'script', lift: 32 },
    { from: 'script_approval', to: 'script', lift: 50 },
    { from: 'storyboard_review', to: 'storyboard', lift: 32 },
  ];

  for (const lp of staticLoops) {
    const a = box(lp.from);
    const b = box(lp.to);
    if (!a || !b) continue;
    const active = activeLoops.find((item) => item.from === lp.from && item.to === lp.to);
    edges.push({
      d: `M ${a.cx} ${a.t} C ${a.cx} ${a.t - lp.lift}, ${b.cx} ${b.t - lp.lift}, ${b.cx} ${b.t}`,
      className: active ? 'wf-edge wf-edge--loop wf-edge--loop-on' : 'wf-edge wf-edge--loop',
      label: active ? formatLoopLabel(active.attempt) : undefined,
      labelX: active ? (a.cx + b.cx) / 2 : undefined,
      labelY: active ? Math.min(a.t, b.t) - lp.lift + 4 : undefined,
    });
  }

  const lanePositions: LaneLabelPos[] = [];
  for (const entry of LANE_START_NODES) {
    const b = box(entry.nodeId);
    if (b) {
      lanePositions.push({ lane: entry.lane, left: b.l, top: b.t - 24 });
    }
  }

  return {
    edges,
    lanePositions,
    svgBounds: { w: canvas.scrollWidth, h: canvas.scrollHeight },
  };
}

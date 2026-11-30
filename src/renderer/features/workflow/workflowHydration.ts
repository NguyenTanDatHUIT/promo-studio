import type { ArtifactSummary, NodeRunSummary, ProjectOpenResult } from '@shared/ipc-contract';
import type { NodeId, NodeState } from '@shared/schemas/common';
import { WORKFLOW_NODES, type WorkflowEvent } from '@shared/workflow';

export interface NodeVisualState {
  id: NodeId;
  state: NodeState;
  message?: string;
  progress?: number;
  attempts: number;
  errorCode?: string | null;
  startedAt?: number | null;
  endedAt?: number | null;
}

export interface WorkflowLogEntry {
  node: NodeId;
  level: 'info' | 'warn' | 'error';
  text: string;
  at: number;
}

export interface WorkflowArtifactEntry {
  node: NodeId;
  kind: 'brief' | 'script' | 'storyboard' | 'audio' | 'still' | 'video';
  ref: string;
}

export interface ActiveLoopEdge {
  from: NodeId;
  to: NodeId;
  attempt: number;
}

export interface HydratedWorkflow {
  nodes: Record<NodeId, NodeVisualState>;
  logs: WorkflowLogEntry[];
  eventArtifacts: WorkflowArtifactEntry[];
  persistedArtifacts: ArtifactSummary[];
  nodeRunsByNode: Record<NodeId, NodeRunSummary[]>;
  activeLoops: ActiveLoopEdge[];
  activeNodeId: NodeId | null;
  doneCount: number;
  waitingNode: 'script_approval' | 'storyboard_approval' | null;
  isRunning: boolean;
  isInterrupted: boolean;
  hasRenders: boolean;
  startedAt: number | null;
}

const NODE_ORDER = new Map<NodeId, number>(WORKFLOW_NODES.map((n) => [n.id, n.order]));

export function hydrateWorkflowState(
  snapshot: ProjectOpenResult | null,
  liveEvents: WorkflowEvent[],
  reviewStoryboard: boolean,
): HydratedWorkflow {
  const nodes = {} as Record<NodeId, NodeVisualState>;
  const nodeRunsByNode = {} as Record<NodeId, NodeRunSummary[]>;

  for (const meta of WORKFLOW_NODES) {
    nodes[meta.id] = {
      id: meta.id,
      state: 'idle',
      attempts: 0,
    };
    nodeRunsByNode[meta.id] = [];
  }

  if (snapshot) {
    for (const run of snapshot.nodeRuns) {
      nodeRunsByNode[run.node].push(run);
      const curr = nodes[run.node];
      if (run.attempt >= curr.attempts) {
        curr.state = run.state;
        curr.attempts = run.attempt;
        curr.errorCode = run.errorCode;
        curr.startedAt = run.startedAt;
        curr.endedAt = run.endedAt;
      }
    }
  }

  const allEvents: WorkflowEvent[] = [
    ...(snapshot?.events.map((e) => e.event) ?? []),
    ...liveEvents,
  ];

  const logs: WorkflowLogEntry[] = [];
  const eventArtifacts: WorkflowArtifactEntry[] = [];
  const activeLoopMap = new Map<string, ActiveLoopEdge>();
  let waitingNode: 'script_approval' | 'storyboard_approval' | null = null;
  let startedAt: number | null = null;

  for (const ev of allEvents) {
    if (ev.type === 'node') {
      const curr = nodes[ev.node];
      if (ev.state === 'running' && curr.state !== 'running') {
        curr.attempts = Math.max(1, curr.attempts + (curr.attempts === 0 ? 1 : 0));
      }
      curr.state = ev.state;
      if (ev.message !== undefined) curr.message = ev.message;
      if (ev.progress !== undefined) curr.progress = ev.progress;
      if (startedAt === null || ev.at < startedAt) startedAt = ev.at;

      if (ev.state === 'waiting' && (ev.node === 'script_approval' || ev.node === 'storyboard_approval')) {
        waitingNode = ev.node;
      } else if (ev.node === waitingNode && ev.state !== 'waiting') {
        waitingNode = null;
      }
    } else if (ev.type === 'log') {
      logs.push({ node: ev.node, level: ev.level, text: ev.text, at: ev.at });
    } else if (ev.type === 'artifact') {
      eventArtifacts.push({ node: ev.node, kind: ev.kind, ref: ev.ref });
    } else if (ev.type === 'gate') {
      if (nodes[ev.node].state === 'waiting') {
        waitingNode = ev.node;
      }
    } else if (ev.type === 'edge') {
      const fromOrder = NODE_ORDER.get(ev.from) ?? 0;
      const toOrder = NODE_ORDER.get(ev.to) ?? 0;
      if (fromOrder > toOrder) {
        const key = `${ev.from}->${ev.to}`;
        if (ev.active) {
          activeLoopMap.set(key, {
            from: ev.from,
            to: ev.to,
            attempt: Math.max(2, nodes[ev.to].attempts + 1),
          });
        } else {
          activeLoopMap.delete(key);
        }
      }
    }
  }

  if (!reviewStoryboard && nodes.storyboard_approval.state === 'idle') {
    nodes.storyboard_approval.state = 'skipped';
  }

  if (!waitingNode) {
    if (nodes.script_approval.state === 'waiting') waitingNode = 'script_approval';
    else if (nodes.storyboard_approval.state === 'waiting') waitingNode = 'storyboard_approval';
  }

  let activeNodeId: NodeId | null = null;
  for (const meta of WORKFLOW_NODES) {
    if (nodes[meta.id].state === 'running') {
      activeNodeId = meta.id;
      break;
    }
  }
  if (!activeNodeId && waitingNode) activeNodeId = waitingNode;
  if (!activeNodeId) {
    for (const meta of WORKFLOW_NODES) {
      if (nodes[meta.id].state === 'error') {
        activeNodeId = meta.id;
        break;
      }
    }
  }
  if (!activeNodeId && snapshot?.project.currentNode) {
    activeNodeId = snapshot.project.currentNode;
  }

  let doneCount = 0;
  let isRunning = false;
  let isInterrupted = false;

  for (const meta of WORKFLOW_NODES) {
    const st = nodes[meta.id];
    if (st.state === 'done' || st.state === 'skipped') doneCount++;
    if (st.state === 'running') isRunning = true;
    if (st.state === 'error' && st.errorCode === 'INTERRUPTED') isInterrupted = true;
  }

  if (!isInterrupted && snapshot?.project.status === 'error') {
    const hasInterruptLog = logs.some((l) => l.text.includes('INTERRUPTED'));
    if (hasInterruptLog) isInterrupted = true;
  }

  return {
    nodes,
    logs,
    eventArtifacts,
    persistedArtifacts: snapshot?.artifacts ?? [],
    nodeRunsByNode,
    activeLoops: [...activeLoopMap.values()],
    activeNodeId,
    doneCount,
    waitingNode,
    isRunning,
    isInterrupted,
    hasRenders: (snapshot?.renders.length ?? 0) > 0,
    startedAt,
  };
}

import { z } from 'zod';
import { NodeId, NodeState } from './schemas/common';

export type WorkflowLane = 'prepare' | 'script' | 'scenes' | 'production';
export type WorkflowNodeKind = 'auto' | 'agent' | 'human' | 'terminal';

export interface WorkflowNodeMeta {
  id: NodeId;
  order: number;
  lane: WorkflowLane;
  kind: WorkflowNodeKind;
  isGate: boolean;
  canDisableGate: boolean;
}

export const WORKFLOW_NODES: readonly WorkflowNodeMeta[] = [
  { id: 'ingest', order: 1, lane: 'prepare', kind: 'auto', isGate: false, canDisableGate: false },
  { id: 'strategy', order: 2, lane: 'prepare', kind: 'agent', isGate: false, canDisableGate: false },
  { id: 'script', order: 3, lane: 'script', kind: 'agent', isGate: false, canDisableGate: false },
  { id: 'script_review', order: 4, lane: 'script', kind: 'agent', isGate: false, canDisableGate: false },
  { id: 'script_approval', order: 5, lane: 'script', kind: 'human', isGate: true, canDisableGate: false },
  { id: 'storyboard', order: 6, lane: 'scenes', kind: 'agent', isGate: false, canDisableGate: false },
  { id: 'storyboard_review', order: 7, lane: 'scenes', kind: 'agent', isGate: false, canDisableGate: false },
  { id: 'storyboard_approval', order: 8, lane: 'scenes', kind: 'human', isGate: true, canDisableGate: true },
  { id: 'voice', order: 9, lane: 'production', kind: 'auto', isGate: false, canDisableGate: false },
  { id: 'align', order: 10, lane: 'production', kind: 'auto', isGate: false, canDisableGate: false },
  { id: 'compose', order: 11, lane: 'production', kind: 'auto', isGate: false, canDisableGate: false },
  { id: 'render', order: 12, lane: 'production', kind: 'auto', isGate: false, canDisableGate: false },
  { id: 'visual_qa', order: 13, lane: 'production', kind: 'agent', isGate: false, canDisableGate: false },
  { id: 'done', order: 14, lane: 'production', kind: 'terminal', isGate: false, canDisableGate: false },
] as const;

export const WorkflowEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('node'),
    projectId: z.string(),
    node: NodeId,
    state: NodeState,
    at: z.number(),
    message: z.string().optional(),
    progress: z.number().min(0).max(1).optional(),
  }),
  z.object({
    type: z.literal('edge'),
    projectId: z.string(),
    from: NodeId,
    to: NodeId,
    active: z.boolean(),
  }),
  z.object({
    type: z.literal('log'),
    projectId: z.string(),
    node: NodeId,
    level: z.enum(['info', 'warn', 'error']),
    text: z.string(),
    at: z.number(),
  }),
  z.object({
    type: z.literal('artifact'),
    projectId: z.string(),
    node: NodeId,
    kind: z.enum(['brief', 'script', 'storyboard', 'audio', 'still', 'video']),
    ref: z.string(),
  }),
  z.object({
    type: z.literal('gate'),
    projectId: z.string(),
    node: z.enum(['script_approval', 'storyboard_approval']),
    version: z.number().int(),
  }),
]);

export type WorkflowEvent = z.infer<typeof WorkflowEventSchema>;

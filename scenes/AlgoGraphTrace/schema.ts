import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'AlgoGraphTrace' as const;

export const DURATION_BOUNDS = {
  minSec: 4,
  maxSec: 20,
} as const;

export const SLOT_LIMITS = {
  title: 48,
  nodeId: 8,
  nodeLabel: 10,
  nodeSublabel: 12,
  edgeWeight: 8,
  auxTitle: 20,
  auxItem: 14,
  stepCaption: 72,
} as const;

export const GraphNodeStateSchema = z.enum([
  'default',
  'current',
  'frontier',
  'visited',
  'path',
]);

export const GraphEdgeStateSchema = z.enum(['active', 'path', 'relaxed']);

export const GraphNodeSchema = z.object({
  id: graphemeString(SLOT_LIMITS.nodeId),
  label: graphemeString(SLOT_LIMITS.nodeLabel),
  x: z.number().min(10).max(90),
  y: z.number().min(12).max(88),
  sublabel: graphemeString(SLOT_LIMITS.nodeSublabel, 0).optional(),
});

export const GraphEdgeSchema = z.object({
  from: graphemeString(SLOT_LIMITS.nodeId),
  to: graphemeString(SLOT_LIMITS.nodeId),
  weight: graphemeString(SLOT_LIMITS.edgeWeight, 0).optional(),
});

export const GraphActiveEdgeSchema = z.object({
  from: graphemeString(SLOT_LIMITS.nodeId),
  to: graphemeString(SLOT_LIMITS.nodeId),
  state: GraphEdgeStateSchema.optional(),
});

export const GraphTraceStepSchema = z.object({
  caption: graphemeString(SLOT_LIMITS.stepCaption),
  nodeStates: z.record(z.string(), GraphNodeStateSchema).optional(),
  nodeSublabels: z.record(z.string(), graphemeString(SLOT_LIMITS.nodeSublabel, 0)).optional(),
  activeEdges: z.array(GraphActiveEdgeSchema).max(16).optional(),
  auxItems: z.array(graphemeString(SLOT_LIMITS.auxItem)).max(8).optional(),
});

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title),
  directed: z.boolean().default(false),
  nodes: z.array(GraphNodeSchema).min(2).max(9),
  edges: z.array(GraphEdgeSchema).min(1).max(16),
  auxTitle: graphemeString(SLOT_LIMITS.auxTitle, 0).optional(),
  steps: z.array(GraphTraceStepSchema).min(1).max(8),
});

export type AlgoGraphTraceProps = z.infer<typeof PropsSchema>;

export const SAMPLES: {
  vi: AlgoGraphTraceProps;
  en: AlgoGraphTraceProps;
  stressVi: AlgoGraphTraceProps;
} = {
  vi: {
    title: 'Thuật toán Dijkstra tìm đường ngắn nhất',
    directed: true,
    nodes: [
      { id: 'A', label: 'A', x: 16, y: 48, sublabel: 'd=0' },
      { id: 'B', label: 'B', x: 46, y: 22, sublabel: 'd=∞' },
      { id: 'C', label: 'C', x: 46, y: 76, sublabel: 'd=∞' },
      { id: 'D', label: 'D', x: 82, y: 48, sublabel: 'd=∞' },
    ],
    edges: [
      { from: 'A', to: 'B', weight: '4' },
      { from: 'A', to: 'C', weight: '2' },
      { from: 'C', to: 'B', weight: '1' },
      { from: 'B', to: 'D', weight: '5' },
      { from: 'C', to: 'D', weight: '8' },
    ],
    auxTitle: 'Min-Heap (PQ)',
    steps: [
      {
        caption: 'Từ đỉnh nguồn A (d=0), cập nhật khoảng cách đến B (4) và C (2)',
        nodeStates: { A: 'current', B: 'frontier', C: 'frontier', D: 'default' },
        nodeSublabels: { A: 'd=0', B: 'd=4', C: 'd=2', D: 'd=∞' },
        activeEdges: [
          { from: 'A', to: 'B', state: 'relaxed' },
          { from: 'A', to: 'C', state: 'relaxed' },
        ],
        auxItems: ['(2, C)', '(4, B)'],
      },
      {
        caption: 'Lấy C (d=2) nhỏ nhất, nới lỏng cạnh C → B giảm d[B] từ 4 xuống 3!',
        nodeStates: { A: 'visited', C: 'current', B: 'frontier', D: 'frontier' },
        nodeSublabels: { A: 'd=0', B: 'd=3', C: 'd=2', D: 'd=10' },
        activeEdges: [
          { from: 'C', to: 'B', state: 'relaxed' },
          { from: 'C', to: 'D', state: 'active' },
        ],
        auxItems: ['(3, B)', '(10, D)'],
      },
      {
        caption: 'Từ B (d=3) cập nhật D = 8: Đường ngắn nhất A → C → B → D hoàn tất!',
        nodeStates: { A: 'path', C: 'path', B: 'path', D: 'path' },
        nodeSublabels: { A: 'd=0', B: 'd=3', C: 'd=2', D: 'd=8' },
        activeEdges: [
          { from: 'A', to: 'C', state: 'path' },
          { from: 'C', to: 'B', state: 'path' },
          { from: 'B', to: 'D', state: 'path' },
        ],
        auxItems: ['Xong: d[D]=8'],
      },
    ],
  },
  en: {
    title: "Dijkstra's Shortest Path Trace",
    directed: true,
    nodes: [
      { id: 'A', label: 'A', x: 16, y: 48, sublabel: 'd=0' },
      { id: 'B', label: 'B', x: 46, y: 22, sublabel: 'd=∞' },
      { id: 'C', label: 'C', x: 46, y: 76, sublabel: 'd=∞' },
      { id: 'D', label: 'D', x: 82, y: 48, sublabel: 'd=∞' },
    ],
    edges: [
      { from: 'A', to: 'B', weight: '4' },
      { from: 'A', to: 'C', weight: '2' },
      { from: 'C', to: 'B', weight: '1' },
      { from: 'B', to: 'D', weight: '5' },
      { from: 'C', to: 'D', weight: '8' },
    ],
    auxTitle: 'Min-Heap (PQ)',
    steps: [
      {
        caption: 'Start at source A (d=0), relax neighbors B (d=4) and C (d=2)',
        nodeStates: { A: 'current', B: 'frontier', C: 'frontier', D: 'default' },
        nodeSublabels: { A: 'd=0', B: 'd=4', C: 'd=2', D: 'd=∞' },
        activeEdges: [
          { from: 'A', to: 'B', state: 'relaxed' },
          { from: 'A', to: 'C', state: 'relaxed' },
        ],
        auxItems: ['(2, C)', '(4, B)'],
      },
      {
        caption: 'Pop C (d=2) and relax edge C → B, improving d[B] from 4 to 3',
        nodeStates: { A: 'visited', C: 'current', B: 'frontier', D: 'frontier' },
        nodeSublabels: { A: 'd=0', B: 'd=3', C: 'd=2', D: 'd=10' },
        activeEdges: [
          { from: 'C', to: 'B', state: 'relaxed' },
          { from: 'C', to: 'D', state: 'active' },
        ],
        auxItems: ['(3, B)', '(10, D)'],
      },
      {
        caption: 'Pop B (d=3), relax B → D to 8: optimal path A → C → B → D!',
        nodeStates: { A: 'path', C: 'path', B: 'path', D: 'path' },
        nodeSublabels: { A: 'd=0', B: 'd=3', C: 'd=2', D: 'd=8' },
        activeEdges: [
          { from: 'A', to: 'C', state: 'path' },
          { from: 'C', to: 'B', state: 'path' },
          { from: 'B', to: 'D', state: 'path' },
        ],
        auxItems: ['Done: d[D]=8'],
      },
    ],
  },
  stressVi: {
    title: 'Duyệt đồ thị theo chiều rộng BFS trên 8 đỉnh',
    directed: false,
    nodes: [
      { id: 'S', label: 'S', x: 14, y: 50, sublabel: 'bậc 0' },
      { id: 'N1', label: 'V1', x: 36, y: 20, sublabel: 'bậc 1' },
      { id: 'N2', label: 'V2', x: 36, y: 50, sublabel: 'bậc 1' },
      { id: 'N3', label: 'V3', x: 36, y: 80, sublabel: 'bậc 1' },
      { id: 'N4', label: 'V4', x: 62, y: 24, sublabel: 'bậc 2' },
      { id: 'N5', label: 'V5', x: 62, y: 56, sublabel: 'bậc 2' },
      { id: 'N6', label: 'V6', x: 62, y: 84, sublabel: 'bậc 2' },
      { id: 'T', label: 'Đích', x: 86, y: 50, sublabel: 'bậc 3' },
    ],
    edges: [
      { from: 'S', to: 'N1' },
      { from: 'S', to: 'N2' },
      { from: 'S', to: 'N3' },
      { from: 'N1', to: 'N4' },
      { from: 'N2', to: 'N4' },
      { from: 'N2', to: 'N5' },
      { from: 'N3', to: 'N6' },
      { from: 'N4', to: 'T' },
      { from: 'N5', to: 'T' },
      { from: 'N6', to: 'T' },
    ],
    auxTitle: 'Hàng đợi Queue',
    steps: [
      {
        caption: 'Đưa đỉnh xuất phát S vào hàng đợi và mở rộng toàn bộ lớp kề bậc 1',
        nodeStates: { S: 'current', N1: 'frontier', N2: 'frontier', N3: 'frontier' },
        activeEdges: [
          { from: 'S', to: 'N1', state: 'active' },
          { from: 'S', to: 'N2', state: 'active' },
          { from: 'S', to: 'N3', state: 'active' },
        ],
        auxItems: ['V1 (bậc 1)', 'V2 (bậc 1)', 'V3 (bậc 1)'],
      },
      {
        caption: 'Duyệt hết lớp bậc 1 để đẩy các đỉnh bậc 2 chưa thăm vào cuối Queue',
        nodeStates: {
          S: 'visited',
          N1: 'visited',
          N2: 'current',
          N3: 'visited',
          N4: 'frontier',
          N5: 'frontier',
          N6: 'frontier',
        },
        activeEdges: [
          { from: 'N2', to: 'N4', state: 'active' },
          { from: 'N2', to: 'N5', state: 'active' },
          { from: 'N3', to: 'N6', state: 'active' },
        ],
        auxItems: ['V4 (bậc 2)', 'V5 (bậc 2)', 'V6 (bậc 2)', 'Đích (chờ)'],
      },
      {
        caption: 'Chạm đỉnh Đích ở lớp bậc 3, truy vết đường đi ít cạnh nhất từ S!',
        nodeStates: {
          S: 'path',
          N1: 'visited',
          N2: 'path',
          N3: 'visited',
          N4: 'path',
          N5: 'visited',
          N6: 'visited',
          T: 'path',
        },
        activeEdges: [
          { from: 'S', to: 'N2', state: 'path' },
          { from: 'N2', to: 'N4', state: 'path' },
          { from: 'N4', to: 'T', state: 'path' },
        ],
        auxItems: ['S → V2 → V4', '→ Đích (3)'],
      },
    ],
  },
};

export interface AlgoGraphTraceMeta extends SceneMeta {
  durationSec: number;
  samples: typeof SAMPLES;
}

export const SCENE_META: AlgoGraphTraceMeta = {
  id: SCENE_ID,
  name: 'Algorithm Graph Trace',
  purpose: 'Visualize directed or undirected graph/tree traversals, edge weights, node distances, and Queue/Stack frontier state.',
  whenToUse: 'Use for BFS, DFS, Dijkstra, Bellman-Ford, Topological Sort, Minimum Spanning Tree, or Binary Tree traversals.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  durationSec: 8,
  slotLimits: SLOT_LIMITS,
  samples: SAMPLES,
};

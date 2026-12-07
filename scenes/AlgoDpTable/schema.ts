import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'AlgoDpTable' as const;

export const DURATION_BOUNDS = {
  minSec: 4,
  maxSec: 20,
} as const;

export const SLOT_LIMITS = {
  title: 48,
  formula: 64,
  colHeader: 8,
  rowHeader: 10,
  cellValue: 8,
  stepCaption: 72,
} as const;

export const DpHighlightRoleSchema = z.enum(['target', 'source', 'done']);

export const DpHighlightSchema = z.object({
  r: z.number().int().min(0).max(5),
  c: z.number().int().min(0).max(7),
  role: DpHighlightRoleSchema.optional(),
});

export const DpTraceStepSchema = z.object({
  caption: graphemeString(SLOT_LIMITS.stepCaption),
  cells: z
    .array(z.array(graphemeString(SLOT_LIMITS.cellValue, 0)).min(1).max(8))
    .min(1)
    .max(6),
  highlights: z.array(DpHighlightSchema).max(48).optional(),
});

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title),
  formula: graphemeString(SLOT_LIMITS.formula, 0).optional(),
  colHeaders: z.array(graphemeString(SLOT_LIMITS.colHeader)).min(2).max(8),
  rowHeaders: z.array(graphemeString(SLOT_LIMITS.rowHeader)).min(1).max(6),
  steps: z.array(DpTraceStepSchema).min(1).max(8),
});

export type AlgoDpTableProps = z.infer<typeof PropsSchema>;

export const SAMPLES: {
  vi: AlgoDpTableProps;
  en: AlgoDpTableProps;
  stressVi: AlgoDpTableProps;
} = {
  vi: {
    title: 'Quy hoạch động: Leo cầu thang (Climbing Stairs)',
    formula: 'dp[i] = dp[i - 1] + dp[i - 2]',
    colHeaders: ['i=0', 'i=1', 'i=2', 'i=3', 'i=4', 'i=5'],
    rowHeaders: ['dp[i]'],
    steps: [
      {
        caption: 'Khởi tạo trường hợp cơ sở: dp[0] = 1 và dp[1] = 1 cách',
        cells: [['1', '1', '—', '—', '—', '—']],
        highlights: [
          { r: 0, c: 0, role: 'done' },
          { r: 0, c: 1, role: 'done' },
        ],
      },
      {
        caption: 'Tính dp[3] bằng tổng hai trạng thái liền trước: 2 + 1 = 3',
        cells: [['1', '1', '2', '3', '—', '—']],
        highlights: [
          { r: 0, c: 1, role: 'source' },
          { r: 0, c: 2, role: 'source' },
          { r: 0, c: 3, role: 'target' },
        ],
      },
      {
        caption: 'Hoàn tất dp[5] = dp[4] + dp[3] = 5 + 3 = 8 cách leo tối ưu!',
        cells: [['1', '1', '2', '3', '5', '8']],
        highlights: [
          { r: 0, c: 3, role: 'source' },
          { r: 0, c: 4, role: 'source' },
          { r: 0, c: 5, role: 'target' },
        ],
      },
    ],
  },
  en: {
    title: 'Dynamic Programming: Climbing Stairs',
    formula: 'dp[i] = dp[i - 1] + dp[i - 2]',
    colHeaders: ['i=0', 'i=1', 'i=2', 'i=3', 'i=4', 'i=5'],
    rowHeaders: ['dp[i]'],
    steps: [
      {
        caption: 'Initialize base cases: dp[0] = 1 and dp[1] = 1 distinct way',
        cells: [['1', '1', '—', '—', '—', '—']],
        highlights: [
          { r: 0, c: 0, role: 'done' },
          { r: 0, c: 1, role: 'done' },
        ],
      },
      {
        caption: 'Compute dp[3] from previous two states: dp[2] + dp[1] = 3',
        cells: [['1', '1', '2', '3', '—', '—']],
        highlights: [
          { r: 0, c: 1, role: 'source' },
          { r: 0, c: 2, role: 'source' },
          { r: 0, c: 3, role: 'target' },
        ],
      },
      {
        caption: 'Reach target dp[5] = dp[4] + dp[3] = 5 + 3 = 8 total ways!',
        cells: [['1', '1', '2', '3', '5', '8']],
        highlights: [
          { r: 0, c: 3, role: 'source' },
          { r: 0, c: 4, role: 'source' },
          { r: 0, c: 5, role: 'target' },
        ],
      },
    ],
  },
  stressVi: {
    title: 'Bảng QHĐ 2 chiều: Bài toán cái túi 0/1 Knapsack',
    formula: 'dp[i][w] = max(dp[i-1][w], val[i] + dp[i-1][w-wt])',
    colHeaders: ['w=0', 'w=1', 'w=2', 'w=3', 'w=4', 'w=5', 'w=6'],
    rowHeaders: ['i=0 (∅)', 'Vật 1', 'Vật 2', 'Vật 3', 'Vật 4'],
    steps: [
      {
        caption: 'Hàng cơ sở i=0 và cột sức chứa w=0 đều nhận giá trị khởi tạo bằng 0',
        cells: [
          ['0', '0', '0', '0', '0', '0', '0'],
          ['0', '2', '2', '2', '2', '2', '2'],
          ['0', '—', '—', '—', '—', '—', '—'],
          ['0', '—', '—', '—', '—', '—', '—'],
          ['0', '—', '—', '—', '—', '—', '—'],
        ],
        highlights: [
          { r: 0, c: 0, role: 'done' },
          { r: 1, c: 1, role: 'target' },
        ],
      },
      {
        caption: 'Xét Vật 3 (nặng 3, giá trị 6) tại w=5: chọn max(5, 6 + 2) = 8',
        cells: [
          ['0', '0', '0', '0', '0', '0', '0'],
          ['0', '2', '2', '2', '2', '2', '2'],
          ['0', '2', '3', '5', '5', '5', '5'],
          ['0', '2', '3', '6', '8', '8', '—'],
          ['0', '—', '—', '—', '—', '—', '—'],
        ],
        highlights: [
          { r: 2, c: 5, role: 'source' },
          { r: 2, c: 2, role: 'source' },
          { r: 3, c: 5, role: 'target' },
        ],
      },
      {
        caption: 'Ô góc phải dưới dp[4][6] = 11 là tổng giá trị lớn nhất đạt được!',
        cells: [
          ['0', '0', '0', '0', '0', '0', '0'],
          ['0', '2', '2', '2', '2', '2', '2'],
          ['0', '2', '3', '5', '5', '5', '5'],
          ['0', '2', '3', '6', '8', '8', '9'],
          ['0', '2', '3', '6', '8', '10', '11'],
        ],
        highlights: [
          { r: 3, c: 6, role: 'source' },
          { r: 3, c: 2, role: 'source' },
          { r: 4, c: 6, role: 'target' },
        ],
      },
    ],
  },
};

export interface AlgoDpTableMeta extends SceneMeta {
  durationSec: number;
  samples: typeof SAMPLES;
}

export const SCENE_META: AlgoDpTableMeta = {
  id: SCENE_ID,
  name: 'Algorithm DP & Hash Table',
  purpose: 'Visualize 1D/2D Dynamic Programming or Hash tables with recurrence formula, source-to-target transitions, and cell states.',
  whenToUse: 'Use for Fibonacci, Climbing Stairs, Coin Change, Knapsack, LCS, Edit Distance, or Hash Map state tables.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  durationSec: 8,
  slotLimits: SLOT_LIMITS,
  samples: SAMPLES,
};

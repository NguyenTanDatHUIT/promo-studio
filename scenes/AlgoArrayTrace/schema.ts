import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'AlgoArrayTrace' as const;

export const DURATION_BOUNDS = {
  minSec: 4,
  maxSec: 18,
} as const;

export const SLOT_LIMITS = {
  title: 48,
  itemLabel: 8,
  targetLabel: 32,
  stepCaption: 72,
  pointerName: 10,
  statusBadge: 28,
} as const;

export const ArrayCellStateSchema = z.enum([
  'default',
  'active',
  'compare',
  'swap',
  'sorted',
  'eliminated',
  'found',
]);

export const ArrayItemSchema = z.object({
  label: graphemeString(SLOT_LIMITS.itemLabel),
  value: z.number().finite().optional(),
});

export const ArrayPointerSchema = z.object({
  index: z.number().int().min(0).max(9),
  name: graphemeString(SLOT_LIMITS.pointerName),
});

export const ArrayTraceStepSchema = z.object({
  caption: graphemeString(SLOT_LIMITS.stepCaption),
  values: z.array(graphemeString(SLOT_LIMITS.itemLabel)).max(10).optional(),
  states: z.array(ArrayCellStateSchema).max(10).optional(),
  pointers: z.array(ArrayPointerSchema).max(8).optional(),
  statusBadge: graphemeString(SLOT_LIMITS.statusBadge, 0).optional(),
});

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title),
  items: z.array(ArrayItemSchema).min(2).max(10),
  targetLabel: graphemeString(SLOT_LIMITS.targetLabel, 0).optional(),
  steps: z.array(ArrayTraceStepSchema).min(1).max(8),
});

export type AlgoArrayTraceProps = z.infer<typeof PropsSchema>;

export const SAMPLES: {
  vi: AlgoArrayTraceProps;
  en: AlgoArrayTraceProps;
  stressVi: AlgoArrayTraceProps;
} = {
  vi: {
    title: 'Mô phỏng Tìm kiếm Nhị phân',
    items: [
      { label: '2', value: 2 },
      { label: '5', value: 5 },
      { label: '8', value: 8 },
      { label: '12', value: 12 },
      { label: '16', value: 16 },
      { label: '23', value: 23 },
      { label: '38', value: 38 },
    ],
    targetLabel: 'target = 23',
    steps: [
      {
        caption: 'Khởi tạo L = 0, R = 6, xét phần tử giữa mid = 3 (giá trị 12)',
        states: ['default', 'default', 'default', 'compare', 'default', 'default', 'default'],
        pointers: [
          { index: 0, name: 'L' },
          { index: 3, name: 'mid' },
          { index: 6, name: 'R' },
        ],
        statusBadge: '12 < 23 → dịch L',
      },
      {
        caption: 'Loại nửa trái, cập nhật L = 4 và tính mid = 5 (giá trị 23)',
        states: ['eliminated', 'eliminated', 'eliminated', 'eliminated', 'default', 'compare', 'default'],
        pointers: [
          { index: 4, name: 'L' },
          { index: 5, name: 'mid' },
          { index: 6, name: 'R' },
        ],
        statusBadge: 'Xét arr[5] = 23',
      },
      {
        caption: 'arr[5] == 23 khớp hoàn toàn, trả về kết quả index = 5!',
        states: ['eliminated', 'eliminated', 'eliminated', 'eliminated', 'eliminated', 'found', 'eliminated'],
        pointers: [{ index: 5, name: 'mid' }],
        statusBadge: 'Tìm thấy tại 5',
      },
    ],
  },
  en: {
    title: 'Binary Search Step-by-Step Trace',
    items: [
      { label: '2', value: 2 },
      { label: '5', value: 5 },
      { label: '8', value: 8 },
      { label: '12', value: 12 },
      { label: '16', value: 16 },
      { label: '23', value: 23 },
      { label: '38', value: 38 },
    ],
    targetLabel: 'target = 23',
    steps: [
      {
        caption: 'Initialize L = 0, R = 6 and inspect mid = 3 (arr[3] = 12)',
        states: ['default', 'default', 'default', 'compare', 'default', 'default', 'default'],
        pointers: [
          { index: 0, name: 'L' },
          { index: 3, name: 'mid' },
          { index: 6, name: 'R' },
        ],
        statusBadge: '12 < 23 → move L',
      },
      {
        caption: 'Discard left half, advance L = 4, new mid = 5 (arr[5] = 23)',
        states: ['eliminated', 'eliminated', 'eliminated', 'eliminated', 'default', 'compare', 'default'],
        pointers: [
          { index: 4, name: 'L' },
          { index: 5, name: 'mid' },
          { index: 6, name: 'R' },
        ],
        statusBadge: 'Check arr[5]',
      },
      {
        caption: 'Match found at index 5 in just two comparisons!',
        states: ['eliminated', 'eliminated', 'eliminated', 'eliminated', 'eliminated', 'found', 'eliminated'],
        pointers: [{ index: 5, name: 'mid' }],
        statusBadge: 'Found index = 5',
      },
    ],
  },
  stressVi: {
    title: 'Phân hoạch QuickSort với 10 phần tử liên tiếp',
    items: [
      { label: '42', value: 42 },
      { label: '15', value: 15 },
      { label: '88', value: 88 },
      { label: '27', value: 27 },
      { label: '64', value: 64 },
      { label: '19', value: 19 },
      { label: '95', value: 95 },
      { label: '33', value: 33 },
      { label: '71', value: 71 },
      { label: '50', value: 50 },
    ],
    targetLabel: 'pivot = 50 (cuối mảng)',
    steps: [
      {
        caption: 'Chọn chốt pivot = 50 ở chỉ số 9, quét con trỏ j từ đầu mảng',
        states: ['compare', 'active', 'default', 'default', 'default', 'default', 'default', 'default', 'default', 'found'],
        pointers: [
          { index: 0, name: 'i' },
          { index: 1, name: 'j' },
          { index: 9, name: 'pivot' },
        ],
        statusBadge: 'So sánh với chốt 50',
      },
      {
        caption: 'Hoán đổi phần tử nhỏ hơn 50 về vùng bên trái của vách ngăn i',
        values: ['42', '15', '27', '88', '64', '19', '95', '33', '71', '50'],
        states: ['sorted', 'sorted', 'swap', 'swap', 'default', 'active', 'default', 'default', 'default', 'found'],
        pointers: [
          { index: 2, name: 'i' },
          { index: 3, name: 'j' },
          { index: 9, name: 'pivot' },
        ],
        statusBadge: 'Hoán đổi 88 ↔ 27',
      },
      {
        caption: 'Đặt chốt 50 về đúng vị trí chuẩn tại chỉ số 5 sau khi phân hoạch',
        values: ['42', '15', '27', '19', '33', '50', '95', '88', '71', '64'],
        states: ['eliminated', 'eliminated', 'eliminated', 'eliminated', 'eliminated', 'found', 'default', 'default', 'default', 'default'],
        pointers: [
          { index: 5, name: 'pivot' },
          { index: 5, name: 'i' },
        ],
        statusBadge: 'Chốt cố định tại 5',
      },
    ],
  },
};

export interface AlgoArrayTraceMeta extends SceneMeta {
  durationSec: number;
  samples: typeof SAMPLES;
}

export const SCENE_META: AlgoArrayTraceMeta = {
  id: SCENE_ID,
  name: 'Algorithm Array Trace',
  purpose: 'Visualize indexed array cells, proportional value bars, pointer movements, and cell state transitions step by step.',
  whenToUse: 'Use for Binary Search, Two Pointers, Sliding Window, Sorting (QuickSort, MergeSort, BubbleSort), or prefix arrays.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  durationSec: 8,
  slotLimits: SLOT_LIMITS,
  samples: SAMPLES,
};

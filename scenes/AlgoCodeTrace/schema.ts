import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'AlgoCodeTrace' as const;

export const DURATION_BOUNDS = {
  minSec: 4,
  maxSec: 20,
} as const;

export const SLOT_LIMITS = {
  title: 48,
  codeLine: 64,
  stepNote: 72,
  varName: 16,
  varValue: 24,
} as const;

export const CodeLanguageSchema = z.enum([
  'python',
  'javascript',
  'typescript',
  'cpp',
  'java',
  'pseudo',
]);

export const CodeWatchVarSchema = z.object({
  name: graphemeString(SLOT_LIMITS.varName),
  value: graphemeString(SLOT_LIMITS.varValue),
});

export const CodeTraceStepSchema = z.object({
  activeLines: z.array(z.number().int().min(1).max(14)).min(0).max(14),
  note: graphemeString(SLOT_LIMITS.stepNote),
  vars: z.array(CodeWatchVarSchema).max(5).optional(),
});

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title),
  language: CodeLanguageSchema.default('python'),
  codeLines: z.array(graphemeString(SLOT_LIMITS.codeLine, 0)).min(3).max(14),
  steps: z.array(CodeTraceStepSchema).min(1).max(8),
});

export type AlgoCodeTraceProps = z.infer<typeof PropsSchema>;

export const SAMPLES: {
  vi: AlgoCodeTraceProps;
  en: AlgoCodeTraceProps;
  stressVi: AlgoCodeTraceProps;
} = {
  vi: {
    title: 'Mã nguồn Python: Binary Search',
    language: 'python',
    codeLines: [
      'def binary_search(arr, target):',
      '    left, right = 0, len(arr) - 1',
      '    while left <= right:',
      '        mid = (left + right) // 2',
      '        if arr[mid] == target:',
      '            return mid',
      '        elif arr[mid] < target:',
      '            left = mid + 1',
      '        else:',
      '            right = mid - 1',
      '    return -1',
    ],
    steps: [
      {
        activeLines: [2],
        note: 'Khởi tạo hai biên tìm kiếm bao trọn mảng từ 0 đến 6',
        vars: [
          { name: 'left', value: '0' },
          { name: 'right', value: '6' },
          { name: 'target', value: '23' },
        ],
      },
      {
        activeLines: [4, 7, 8],
        note: 'Tại mid = 3, arr[3] = 12 nhỏ hơn 23 nên dịch left lên 4',
        vars: [
          { name: 'left', value: '4' },
          { name: 'right', value: '6' },
          { name: 'mid', value: '3' },
          { name: 'arr[mid]', value: '12' },
        ],
      },
      {
        activeLines: [4, 5, 6],
        note: 'Tính lại mid = 5, arr[5] == 23 khớp đích, trả về 5!',
        vars: [
          { name: 'left', value: '4' },
          { name: 'right', value: '6' },
          { name: 'mid', value: '5' },
          { name: 'arr[mid]', value: '23' },
        ],
      },
    ],
  },
  en: {
    title: 'Python Implementation: Binary Search',
    language: 'python',
    codeLines: [
      'def binary_search(arr, target):',
      '    left, right = 0, len(arr) - 1',
      '    while left <= right:',
      '        mid = (left + right) // 2',
      '        if arr[mid] == target:',
      '            return mid',
      '        elif arr[mid] < target:',
      '            left = mid + 1',
      '        else:',
      '            right = mid - 1',
      '    return -1',
    ],
    steps: [
      {
        activeLines: [2],
        note: 'Set initial bounds across the full sorted array [0..6]',
        vars: [
          { name: 'left', value: '0' },
          { name: 'right', value: '6' },
          { name: 'target', value: '23' },
        ],
      },
      {
        activeLines: [4, 7, 8],
        note: 'arr[3] is 12 < 23, so advance left to mid + 1 = 4',
        vars: [
          { name: 'left', value: '4' },
          { name: 'right', value: '6' },
          { name: 'mid', value: '3' },
          { name: 'arr[mid]', value: '12' },
        ],
      },
      {
        activeLines: [4, 5, 6],
        note: 'New mid is 5 where arr[5] == 23; return index 5!',
        vars: [
          { name: 'left', value: '4' },
          { name: 'right', value: '6' },
          { name: 'mid', value: '5' },
          { name: 'arr[mid]', value: '23' },
        ],
      },
    ],
  },
  stressVi: {
    title: 'Cài đặt đầy đủ hàm phân hoạch Lomuto 14 dòng',
    language: 'typescript',
    codeLines: [
      'function partition(arr: number[], lo: number, hi: number) {',
      '  const pivotValue = arr[hi]; // chọn phần tử cuối làm chốt',
      '  let storeIndex = lo;',
      '  for (let scanIdx = lo; scanIdx < hi; scanIdx += 1) {',
      '    if (arr[scanIdx] <= pivotValue) {',
      '      const tempSwap = arr[storeIndex];',
      '      arr[storeIndex] = arr[scanIdx];',
      '      arr[scanIdx] = tempSwap;',
      '      storeIndex += 1;',
      '    }',
      '  }',
      '  [arr[storeIndex], arr[hi]] = [arr[hi], arr[storeIndex]];',
      '  return storeIndex;',
      '}',
    ],
    steps: [
      {
        activeLines: [2, 3],
        note: 'Gán chốt pivotValue ở cuối đoạn và đặt vách ngăn tại đầu đoạn',
        vars: [
          { name: 'lo', value: '0' },
          { name: 'hi', value: '9' },
          { name: 'pivotValue', value: '50' },
          { name: 'storeIndex', value: '0' },
          { name: 'scanIdx', value: '—' },
        ],
      },
      {
        activeLines: [4, 5, 6, 7, 8, 9],
        note: 'Phần tử nhỏ hơn hoặc bằng 50 được hoán đổi ngay về bên trái',
        vars: [
          { name: 'lo', value: '0' },
          { name: 'hi', value: '9' },
          { name: 'pivotValue', value: '50' },
          { name: 'storeIndex', value: '3' },
          { name: 'arr[scanIdx]', value: '27 <= 50' },
        ],
      },
      {
        activeLines: [12, 13],
        note: 'Đưa chốt về đúng vị trí storeIndex = 5 và trả về chỉ số chốt',
        vars: [
          { name: 'lo', value: '0' },
          { name: 'hi', value: '9' },
          { name: 'pivotValue', value: '50' },
          { name: 'storeIndex', value: '5' },
          { name: 'return', value: '5 (fixed)' },
        ],
      },
    ],
  },
};

export interface AlgoCodeTraceMeta extends SceneMeta {
  durationSec: number;
  samples: typeof SAMPLES;
}

export const SCENE_META: AlgoCodeTraceMeta = {
  id: SCENE_ID,
  name: 'Algorithm Code Trace',
  purpose: 'Step through syntax-highlighted source code with animated active-line highlights and live Watch Variables.',
  whenToUse: 'Use to connect visual algorithm intuition to clean Python, TypeScript, C++, Java, or pseudocode implementation.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  durationSec: 8,
  slotLimits: SLOT_LIMITS,
  samples: SAMPLES,
};

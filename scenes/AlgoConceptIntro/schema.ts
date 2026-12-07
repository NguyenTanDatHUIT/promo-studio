import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'AlgoConceptIntro' as const;

export const DURATION_BOUNDS = {
  minSec: 3,
  maxSec: 8,
} as const;

export const SLOT_LIMITS = {
  title: 56,
  subtitle: 90,
  categoryBadge: 28,
  inputExample: 48,
  outputExample: 48,
  goalNote: 64,
} as const;

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title),
  subtitle: graphemeString(SLOT_LIMITS.subtitle, 0).optional(),
  categoryBadge: graphemeString(SLOT_LIMITS.categoryBadge, 0).optional(),
  inputExample: graphemeString(SLOT_LIMITS.inputExample, 0).optional(),
  outputExample: graphemeString(SLOT_LIMITS.outputExample, 0).optional(),
  goalNote: graphemeString(SLOT_LIMITS.goalNote, 0).optional(),
});

export type AlgoConceptIntroProps = z.infer<typeof PropsSchema>;

export const SAMPLES: {
  vi: AlgoConceptIntroProps;
  en: AlgoConceptIntroProps;
  stressVi: AlgoConceptIntroProps;
} = {
  vi: {
    title: 'Thuật toán Tìm kiếm Nhị phân (Binary Search)',
    subtitle: 'Chia đôi mảng đã sắp xếp ở mỗi bước để tìm đích cực nhanh',
    categoryBadge: 'DSA • Tìm kiếm',
    inputExample: 'arr = [2, 5, 8, 12, 16], target = 12',
    outputExample: 'index = 3 (tìm thấy sau 2 bước)',
    goalNote: 'Giảm số phép so sánh từ O(n) xuống O(log n)',
  },
  en: {
    title: 'Binary Search on a Sorted Array',
    subtitle: 'Halve the search interval on every comparison to locate the target fast',
    categoryBadge: 'DSA • Binary Search',
    inputExample: 'arr = [2, 5, 8, 12, 16], target = 12',
    outputExample: 'index = 3',
    goalNote: 'Cuts lookup time from linear O(n) down to O(log n)',
  },
  stressVi: {
    title: 'Tìm kiếm nhị phân trên tập dữ liệu lớn đã sắp xếp',
    subtitle: 'Loại bỏ chính xác một nửa không gian tìm kiếm sau mỗi lần so sánh phần tử giữa',
    categoryBadge: 'CTDL & GT • Chia để trị',
    inputExample: 'arr = [3, 7, 11, 18, 24, 31, 45], x = 31',
    outputExample: 'vị trí index = 5 (khớp chính xác)',
    goalNote: 'Điều kiện tiên quyết: Mảng đầu vào bắt buộc đã sắp xếp',
  },
};

export interface AlgoConceptIntroMeta extends SceneMeta {
  durationSec: number;
  samples: typeof SAMPLES;
}

export const SCENE_META: AlgoConceptIntroMeta = {
  id: SCENE_ID,
  name: 'Algorithm Concept Intro',
  purpose: 'Introduce an IT algorithm problem statement, category badge, and Input -> Algorithm -> Output contract.',
  whenToUse: 'Use as the opening scene or concept overview of an algorithm teaching video.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  durationSec: 5,
  slotLimits: SLOT_LIMITS,
  samples: SAMPLES,
};

import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'AlgoComplexitySummary' as const;

export const DURATION_BOUNDS = {
  minSec: 4,
  maxSec: 12,
} as const;

export const SLOT_LIMITS = {
  title: 48,
  algorithmName: 36,
  timeComplexity: 24,
  spaceComplexity: 24,
  takeaway: 64,
} as const;

export const BigOCurveSchema = z.enum([
  'O(1)',
  'O(log n)',
  'O(n)',
  'O(n log n)',
  'O(n^2)',
]);

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title),
  algorithmName: graphemeString(SLOT_LIMITS.algorithmName),
  timeComplexity: graphemeString(SLOT_LIMITS.timeComplexity),
  spaceComplexity: graphemeString(SLOT_LIMITS.spaceComplexity),
  curveHighlight: BigOCurveSchema.default('O(log n)'),
  takeaways: z.array(graphemeString(SLOT_LIMITS.takeaway)).min(2).max(4),
});

export type AlgoComplexitySummaryProps = z.infer<typeof PropsSchema>;

export const SAMPLES: {
  vi: AlgoComplexitySummaryProps;
  en: AlgoComplexitySummaryProps;
  stressVi: AlgoComplexitySummaryProps;
} = {
  vi: {
    title: 'Tổng kết Độ phức tạp Big-O',
    algorithmName: 'Binary Search (Vòng lặp)',
    timeComplexity: 'O(log n)',
    spaceComplexity: 'O(1)',
    curveHighlight: 'O(log n)',
    takeaways: [
      'Với 1 triệu phần tử, chỉ cần tối đa khoảng 20 phép so sánh',
      'Bắt buộc mảng đầu vào đã được sắp xếp trước khi tra cứu',
      'Ưu tiên bản vòng lặp để tiết kiệm bộ nhớ ngăn xếp O(1)',
    ],
  },
  en: {
    title: 'Big-O Complexity & Key Takeaways',
    algorithmName: 'Iterative Binary Search',
    timeComplexity: 'O(log n)',
    spaceComplexity: 'O(1)',
    curveHighlight: 'O(log n)',
    takeaways: [
      '1,000,000 sorted items require at most ~20 comparisons',
      'Requires random-access memory and pre-sorted input data',
      'Iterative form avoids recursion call-stack overhead',
    ],
  },
  stressVi: {
    title: 'Đánh giá hiệu năng thực tế trên hệ thống lớn',
    algorithmName: 'Quy hoạch động Cái túi 0/1',
    timeComplexity: 'O(n × W)',
    spaceComplexity: 'O(W) tối ưu',
    curveHighlight: 'O(n^2)',
    takeaways: [
      'Độ phức tạp giả đa thức phụ thuộc trực tiếp vào giới hạn W',
      'Có thể nén mảng 2 chiều xuống 1 chiều khi duyệt ngược w',
      'Không phù hợp nếu sức chứa W lên tới hàng tỷ đơn vị lớn',
      'Luôn kiểm tra tràn số nguyên 64-bit khi cộng dồn giá trị',
    ],
  },
};

export interface AlgoComplexitySummaryMeta extends SceneMeta {
  durationSec: number;
  samples: typeof SAMPLES;
}

export const SCENE_META: AlgoComplexitySummaryMeta = {
  id: SCENE_ID,
  name: 'Algorithm Complexity Summary',
  purpose: 'Summarize Time & Space Big-O complexity with animated growth curves and practical engineering takeaways.',
  whenToUse: 'Use as the closing summary scene of an algorithm teaching video to consolidate Big-O performance and real-world caveats.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  durationSec: 6,
  slotLimits: SLOT_LIMITS,
  samples: SAMPLES,
};

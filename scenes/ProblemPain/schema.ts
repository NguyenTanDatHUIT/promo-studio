import { z } from 'zod';
import {
  graphemeString,
  ProductStagePropsShape,
  type SceneMeta,
} from '../_shared/schemaHelpers';

export const SCENE_ID = 'ProblemPain' as const;

export const DURATION_BOUNDS = { minSec: 3, maxSec: 6 } as const;

export const SLOT_LIMITS = {
  title: 40,
  point: 36,
  maxPoints: 3,
} as const;

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title),
  points: z.array(graphemeString(SLOT_LIMITS.point)).min(1).max(SLOT_LIMITS.maxPoints),
  icons: z.array(z.string().min(1).max(32)).max(SLOT_LIMITS.maxPoints).optional(),
  ...ProductStagePropsShape,
});

export type ProblemPainProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Problem Pain',
  purpose: 'Nêu 1–3 nỗi đau thường gặp để tạo đồng cảm.',
  whenToUse: 'Ngay sau HookTitle khi cần chỉ ra bất tiện mà khách hàng đang gặp.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: { ...SLOT_LIMITS },
  productSupport: {
    supportsProductImage: true,
    props: ['productAssetId', 'productAssetIds', 'productPlacement', 'productFit'],
    placements: ['inset', 'side', 'hero', 'backdrop'],
    defaultPlacement: 'inset',
    supportsMultiImage: true,
    note: 'Có thể đặt ảnh sản phẩm làm nền mờ (backdrop) hoặc góc giải pháp (inset/side) cuối cảnh.',
  },
};

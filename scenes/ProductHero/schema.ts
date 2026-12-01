import { z } from 'zod';
import {
  graphemeString,
  ProductStagePropsShape,
  type SceneMeta,
} from '../_shared/schemaHelpers';

export const SCENE_ID = 'ProductHero' as const;

export const DURATION_BOUNDS = { minSec: 3, maxSec: 6 } as const;

export const SLOT_LIMITS = {
  productName: 28,
  tagline: 44,
  badge: 16,
} as const;

export const PropsSchema = z
  .object({
    productName: graphemeString(SLOT_LIMITS.productName),
    tagline: graphemeString(SLOT_LIMITS.tagline).optional(),
    assetId: z.string().min(1).optional(),
    badge: graphemeString(SLOT_LIMITS.badge).optional(),
    ...ProductStagePropsShape,
  })
  .refine(
    (v) =>
      Boolean(
        v.productAssetId ||
          (Array.isArray(v.productAssetIds) && v.productAssetIds.length > 0) ||
          v.assetId,
      ),
    { message: 'ProductHero requires productAssetId, productAssetIds, or assetId' },
  );

export type ProductHeroProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Product Hero',
  purpose: 'Giới thiệu sản phẩm nổi bật với ảnh lớn và thông điệp ngắn.',
  whenToUse: 'Khi ra mắt sản phẩm chính ở đoạn giải pháp.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: { ...SLOT_LIMITS },
  productSupport: {
    supportsProductImage: true,
    props: ['productAssetId', 'productAssetIds', 'productPlacement', 'productFit', 'assetId'],
    placements: ['hero', 'side', 'inset', 'backdrop'],
    defaultPlacement: 'hero',
    supportsMultiImage: true,
    note: '9:16: vùng ảnh ≥ 45% chiều cao (tránh đáy 380px và phụ đề 62–80%); 16:9: ≥ 50% chiều rộng.',
  },
};

import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'ProductHero' as const;

export const DURATION_BOUNDS = { minSec: 3, maxSec: 6 } as const;

export const SLOT_LIMITS = {
  productName: 28,
  tagline: 44,
  badge: 16,
} as const;

export const PropsSchema = z.object({
  productName: graphemeString(SLOT_LIMITS.productName),
  tagline: graphemeString(SLOT_LIMITS.tagline).optional(),
  assetId: z.string().min(1),
  badge: graphemeString(SLOT_LIMITS.badge).optional(),
});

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
};

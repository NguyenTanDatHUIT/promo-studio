import { z } from 'zod';
import {
  graphemeString,
  ProductStagePropsShape,
  type SceneMeta,
} from '../_shared/schemaHelpers';

export const SCENE_ID = 'PricingOffer' as const;

export const DURATION_BOUNDS = {
  minSec: 3,
  maxSec: 6,
} as const;

export const SLOT_LIMITS = {
  price: 16,
  oldPrice: 16,
  discountBadge: 12,
  note: 40,
  includeItem: 28,
} as const;

export const PropsSchema = z.object({
  price: graphemeString(SLOT_LIMITS.price),
  oldPrice: graphemeString(SLOT_LIMITS.oldPrice, 0).optional(),
  discountBadge: graphemeString(SLOT_LIMITS.discountBadge, 0).optional(),
  note: graphemeString(SLOT_LIMITS.note, 0).optional(),
  includes: z.array(graphemeString(SLOT_LIMITS.includeItem)).max(3).optional(),
  ...ProductStagePropsShape,
});

export type PricingOfferProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Pricing & Offer',
  purpose: 'Show verified product price, original price strike-through, discount badge, and key perks.',
  whenToUse: 'Use only when offer.price or discount exists in verified facts. Never invent prices or fake countdowns.',
  requiredFacts: ['offer.price'],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: SLOT_LIMITS,
  productSupport: {
    supportsProductImage: true,
    props: ['productAssetId', 'productAssetIds', 'productPlacement', 'productFit'],
    placements: ['hero', 'side', 'inset', 'backdrop'],
    defaultPlacement: 'side',
    supportsMultiImage: true,
    note: 'Hiển thị sản phẩm cạnh bảng giá (16:9) hoặc phía trên bảng giá (9:16).',
  },
};

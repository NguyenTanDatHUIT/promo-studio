import { z } from 'zod';
import {
  graphemeString,
  ProductStagePropsShape,
  type SceneMeta,
} from '../_shared/schemaHelpers';

export const SCENE_ID = 'CtaEndcard' as const;

export const DURATION_BOUNDS = {
  minSec: 3,
  maxSec: 6,
} as const;

export const SLOT_LIMITS = {
  cta: 32,
  contact: 40,
  badge: 16,
} as const;

export const PropsSchema = z.object({
  cta: graphemeString(SLOT_LIMITS.cta),
  contact: graphemeString(SLOT_LIMITS.contact, 0).optional(),
  logoAssetId: z.string().optional(),
  qrAssetId: z.string().optional(),
  badge: graphemeString(SLOT_LIMITS.badge, 0).optional(),
  ...ProductStagePropsShape,
});

export type CtaEndcardProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'CTA Endcard',
  purpose: 'Closing call-to-action card with contact info, optional logo, badge, QR code, and product visual.',
  whenToUse: 'Always use as the final scene of the video.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: SLOT_LIMITS,
  productSupport: {
    supportsProductImage: true,
    props: ['productAssetId', 'productAssetIds', 'productPlacement', 'productFit'],
    placements: ['hero', 'side', 'inset', 'backdrop'],
    defaultPlacement: 'side',
    supportsMultiImage: true,
    note: 'Hiển thị ảnh sản phẩm cùng nút CTA, logo và thông tin liên hệ.',
  },
};

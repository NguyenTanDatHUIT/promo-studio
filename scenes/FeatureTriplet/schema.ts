import { z } from 'zod';
import {
  graphemeString,
  ProductStagePropsShape,
  type SceneMeta,
} from '../_shared/schemaHelpers';

export const SCENE_ID = 'FeatureTriplet' as const;

export const DURATION_BOUNDS = { minSec: 4, maxSec: 7 } as const;

export const SLOT_LIMITS = {
  title: 32,
  itemLabel: 24,
  itemDetail: 40,
  minItems: 2,
  maxItems: 3,
} as const;

export const FeatureItemSchema = z.object({
  label: graphemeString(SLOT_LIMITS.itemLabel),
  detail: graphemeString(SLOT_LIMITS.itemDetail).optional(),
  icon: z.string().min(1).max(32),
});

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title).optional(),
  items: z.array(FeatureItemSchema).min(SLOT_LIMITS.minItems).max(SLOT_LIMITS.maxItems),
  ...ProductStagePropsShape,
});

export type FeatureTripletProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Feature Triplet',
  purpose: 'Trình bày 2–3 điểm nổi bật của sản phẩm kèm biểu tượng.',
  whenToUse: 'Khi liệt kê lợi ích hoặc tính năng chính một cách súc tích.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: { ...SLOT_LIMITS },
  productSupport: {
    supportsProductImage: true,
    props: ['productAssetId', 'productAssetIds', 'productPlacement', 'productFit'],
    placements: ['hero', 'side', 'inset', 'backdrop'],
    defaultPlacement: 'side',
    supportsMultiImage: true,
    note: '9:16: ảnh sản phẩm phía trên, 2–3 thẻ tính năng bên dưới; 16:9: ảnh bên trái, thẻ tính năng bên phải.',
  },
};

import { z } from 'zod';
import {
  graphemeString,
  ProductStagePropsShape,
  type SceneMeta,
} from '../_shared/schemaHelpers';

export const SCENE_ID = 'StepsHowItWorks' as const;

export const DURATION_BOUNDS = {
  minSec: 4,
  maxSec: 8,
} as const;

export const SLOT_LIMITS = {
  title: 32,
  label: 28,
  detail: 40,
} as const;

export const StepItemSchema = z.object({
  label: graphemeString(SLOT_LIMITS.label),
  detail: graphemeString(SLOT_LIMITS.detail, 0).optional(),
});

export const PropsSchema = z.object({
  title: graphemeString(SLOT_LIMITS.title, 0).optional(),
  steps: z.array(StepItemSchema).min(2).max(4),
  ...ProductStagePropsShape,
});

export type StepsHowItWorksProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Steps How It Works',
  purpose: 'Explain a 2–4 step process clearly with numbered badges and a progress connector.',
  whenToUse: 'Use to explain installation, ordering, onboarding, or how the product works.',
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
    note: '9:16: ảnh sản phẩm ở nửa trên, các bước phía dưới; 16:9: ảnh bên trái, các bước bên phải.',
  },
};

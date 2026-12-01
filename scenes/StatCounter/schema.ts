import { z } from 'zod';
import {
  countGraphemes,
  graphemeString,
  ProductStagePropsShape,
  type SceneMeta,
} from '../_shared/schemaHelpers';

export const SCENE_ID = 'StatCounter' as const;

export const DURATION_BOUNDS = {
  minSec: 3,
  maxSec: 5,
} as const;

export const SLOT_LIMITS = {
  value: 10,
  suffix: 8,
  label: 40,
} as const;

export const PropsSchema = z.object({
  value: z.union([
    z.number().refine((n) => Number.isFinite(n) && countGraphemes(String(n)) <= SLOT_LIMITS.value, {
      message: `SLOT_OVERFLOW: exceeds ${SLOT_LIMITS.value} grapheme limit`,
    }),
    graphemeString(SLOT_LIMITS.value),
  ]),
  suffix: graphemeString(SLOT_LIMITS.suffix, 0).optional(),
  label: graphemeString(SLOT_LIMITS.label),
  from: z.number().finite().optional(),
  ...ProductStagePropsShape,
});

export type StatCounterProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Stat Counter',
  purpose: 'Highlight one verified metric or milestone with an animated count-up.',
  whenToUse: 'Use only when a verified number exists in project facts.',
  requiredFacts: ['stat'],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: SLOT_LIMITS,
  productSupport: {
    supportsProductImage: true,
    props: ['productAssetId', 'productAssetIds', 'productPlacement', 'productFit'],
    placements: ['hero', 'side', 'inset', 'backdrop'],
    defaultPlacement: 'side',
    supportsMultiImage: true,
    note: 'Hiển thị sản phẩm bên cạnh (16:9) hoặc phía trên/dưới thẻ số liệu (9:16).',
  },
};

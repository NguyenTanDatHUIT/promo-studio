import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'HookTitle' as const;

export const DURATION_BOUNDS = { minSec: 2, maxSec: 4 } as const;

export const SLOT_LIMITS = {
  headline: 48,
  headlineMaxWords: 8,
  kicker: 28,
} as const;

export const PropsSchema = z.object({
  headline: graphemeString(SLOT_LIMITS.headline).refine(
    (val) => val.trim().split(/\s+/).filter(Boolean).length <= SLOT_LIMITS.headlineMaxWords,
    { message: `SLOT_OVERFLOW: headline exceeds ${SLOT_LIMITS.headlineMaxWords} words` },
  ),
  kicker: graphemeString(SLOT_LIMITS.kicker).optional(),
  emphasisWords: z.array(z.string().max(24)).max(4).optional(),
  assetId: z.string().min(1).optional(),
});

export type HookTitleProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Hook Title',
  purpose: 'Mở đầu gây chú ý trong 2-4 giây đầu tiên.',
  whenToUse: 'Luôn là cảnh đầu tiên để nêu vấn đề hoặc lợi ích nổi bật nhất.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: { ...SLOT_LIMITS },
};

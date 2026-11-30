import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'Testimonial' as const;

export const DURATION_BOUNDS = {
  minSec: 4,
  maxSec: 7,
} as const;

export const SLOT_LIMITS = {
  quote: 120,
  author: 32,
  role: 32,
} as const;

export const PropsSchema = z.object({
  quote: graphemeString(SLOT_LIMITS.quote),
  author: graphemeString(SLOT_LIMITS.author),
  role: graphemeString(SLOT_LIMITS.role, 0).optional(),
  avatarAssetId: z.string().optional(),
});

export type TestimonialProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Testimonial',
  purpose: 'Display a verified customer quote with attribution.',
  whenToUse: 'Use only when the user provided a real testimonial and permission to show it.',
  requiredFacts: ['testimonial'],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: SLOT_LIMITS,
};

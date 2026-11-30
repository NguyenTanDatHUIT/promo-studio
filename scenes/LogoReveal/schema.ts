import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'LogoReveal' as const;

export const DURATION_BOUNDS = {
  minSec: 2,
  maxSec: 4,
} as const;

export const SLOT_LIMITS = {
  tagline: 44,
} as const;

export const PropsSchema = z.object({
  logoAssetId: z.string().min(1),
  tagline: graphemeString(SLOT_LIMITS.tagline, 0).optional(),
});

export type LogoRevealProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Logo Reveal',
  purpose: 'Showcase the brand logo with a radial glow and optional tagline.',
  whenToUse: 'Use as an opening brand sting or closing brand lockup when a logo asset exists.',
  requiredFacts: ['brand.logo'],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: SLOT_LIMITS,
};

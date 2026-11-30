import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'BeforeAfter' as const;

export const DURATION_BOUNDS = { minSec: 3, maxSec: 6 } as const;

export const SLOT_LIMITS = {
  beforeLabel: 16,
  afterLabel: 16,
  caption: 40,
} as const;

export const PropsSchema = z.object({
  beforeLabel: graphemeString(SLOT_LIMITS.beforeLabel),
  afterLabel: graphemeString(SLOT_LIMITS.afterLabel),
  beforeAssetId: z.string().min(1),
  afterAssetId: z.string().min(1),
  caption: graphemeString(SLOT_LIMITS.caption).optional(),
});

export type BeforeAfterProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Before / After',
  purpose: 'So sánh trực quan hai trạng thái trước và sau khi dùng sản phẩm.',
  whenToUse: 'Chỉ dùng khi người dùng cung cấp hai ảnh thật hoặc hai trạng thái thật.',
  requiredFacts: ['two_real_states_or_images'],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: { ...SLOT_LIMITS },
};

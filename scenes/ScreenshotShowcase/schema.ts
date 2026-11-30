import { z } from 'zod';
import { graphemeString, type SceneMeta } from '../_shared/schemaHelpers';

export const SCENE_ID = 'ScreenshotShowcase' as const;

export const DURATION_BOUNDS = { minSec: 4, maxSec: 7 } as const;

export const SLOT_LIMITS = {
  caption: 44,
} as const;

export const HighlightRectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().gt(0).max(1),
  h: z.number().gt(0).max(1),
});

export const PropsSchema = z.object({
  assetId: z.string().min(1),
  caption: graphemeString(SLOT_LIMITS.caption).optional(),
  device: z.enum(['browser', 'phone', 'none']).default('browser'),
  highlight: HighlightRectSchema.optional(),
});

export type ScreenshotShowcaseProps = z.infer<typeof PropsSchema>;

export const SCENE_META: SceneMeta = {
  id: SCENE_ID,
  name: 'Screenshot Showcase',
  purpose: 'Hiển thị ảnh chụp trang web hoặc ứng dụng trong khung thiết bị cuộn nhẹ.',
  whenToUse: 'Khi cần trình diễn giao diện trang đích, báo giá hoặc ứng dụng.',
  requiredFacts: [],
  minSec: DURATION_BOUNDS.minSec,
  maxSec: DURATION_BOUNDS.maxSec,
  slotLimits: { ...SLOT_LIMITS },
};

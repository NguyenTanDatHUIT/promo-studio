import { z } from 'zod';
import type { SceneTypeId } from '../../src/shared/schemas/script-storyboard';

const graphemeSegmenter = new Intl.Segmenter('vi', { granularity: 'grapheme' });

/**
 * Counts Unicode grapheme clusters (matching user-perceived characters including
 * Vietnamese combining/precomposed diacritics and emojis).
 */
export function countGraphemes(text: string): number {
  let count = 0;
  for (const _ of graphemeSegmenter.segment(text)) {
    count++;
  }
  return count;
}

export function graphemeString(maxGraphemes: number, minGraphemes = 1) {
  return z
    .string()
    .refine((val) => countGraphemes(val.trim()) >= minGraphemes, {
      message: `Must contain at least ${minGraphemes} character(s)`,
    })
    .refine((val) => countGraphemes(val.trim()) <= maxGraphemes, {
      message: `SLOT_OVERFLOW: exceeds ${maxGraphemes} grapheme limit`,
    });
}

export interface SceneMeta {
  id: SceneTypeId;
  name: string;
  purpose: string;
  whenToUse: string;
  requiredFacts: string[];
  minSec: number;
  maxSec: number;
  slotLimits: Record<string, number>;
}

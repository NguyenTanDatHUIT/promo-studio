import type { SceneTypeId, Storyboard, StoryboardScene } from '@shared/schemas/script-storyboard';

const segmenter = new Intl.Segmenter('vi', { granularity: 'grapheme' });

export interface SceneOverflowField {
  field: string;
  used: number;
  max: number;
}

export interface StoryboardOverflowEntry {
  sceneIndex: number;
  sceneId: string;
  sceneType: SceneTypeId;
  fields: SceneOverflowField[];
}

export function countGraphemes(text: string): number {
  let count = 0;
  for (const _ of segmenter.segment(text)) {
    count++;
  }
  return count;
}

export const SCENE_SLOT_LIMITS: Record<SceneTypeId, Record<string, number>> = {
  HookTitle: { headline: 48, kicker: 28 },
  ProblemPain: { title: 40, points: 36 },
  ProductHero: { productName: 28, tagline: 44, badge: 16 },
  FeatureTriplet: { title: 32, label: 24, detail: 40 },
  BeforeAfter: { beforeLabel: 16, afterLabel: 16, caption: 40 },
  ScreenshotShowcase: { caption: 44 },
  StatCounter: { value: 10, suffix: 8, label: 40 },
  Testimonial: { quote: 120, author: 32, role: 32 },
  PricingOffer: { price: 16, oldPrice: 16, discountBadge: 12, note: 40, includes: 28 },
  StepsHowItWorks: { title: 32, label: 28, detail: 40 },
  LogoReveal: { tagline: 44 },
  CtaEndcard: { cta: 32, contact: 40, badge: 16 },
  AlgoConceptIntro: {
    title: 56,
    subtitle: 90,
    categoryBadge: 28,
    inputExample: 48,
    outputExample: 48,
    goalNote: 64,
  },
  AlgoArrayTrace: {
    title: 48,
    targetLabel: 32,
    label: 8,
    caption: 72,
    statusBadge: 28,
  },
  AlgoCodeTrace: {
    title: 48,
    codeLines: 64,
    note: 72,
  },
  AlgoGraphTrace: {
    title: 48,
    auxTitle: 20,
    id: 8,
    label: 10,
    sublabel: 12,
    from: 8,
    to: 8,
    weight: 8,
    caption: 72,
  },
  AlgoDpTable: {
    title: 48,
    formula: 64,
    colHeaders: 8,
    rowHeaders: 10,
    caption: 72,
  },
  AlgoComplexitySummary: {
    title: 48,
    algorithmName: 36,
    timeComplexity: 24,
    spaceComplexity: 24,
    takeaways: 64,
  },
};

const ASSET_KEYS = new Set([
  'assetId',
  'productAssetId',
  'productAssetIds',
  'productPlacement',
  'productFit',
  'noProductReason',
  'productOptOutReason',
  'beforeAssetId',
  'afterAssetId',
  'avatarAssetId',
  'logoAssetId',
  'qrAssetId',
]);

export function isAssetPropKey(key: string): boolean {
  return ASSET_KEYS.has(key);
}

export function getSlotLimit(sceneType: SceneTypeId, key: string): number | null {
  return SCENE_SLOT_LIMITS[sceneType]?.[key] ?? null;
}

export function getSceneOverflowFields(scene: StoryboardScene): SceneOverflowField[] {
  const fields: SceneOverflowField[] = [];
  for (const [key, val] of Object.entries(scene.props)) {
    if (isAssetPropKey(key)) continue;
    const limit = getSlotLimit(scene.sceneType, key);
    if (typeof val === 'string' && limit !== null) {
      const used = countGraphemes(val.trim());
      if (used > limit) {
        fields.push({ field: key, used, max: limit });
      }
    }
    if (Array.isArray(val)) {
      val.forEach((item, itemIdx) => {
        if (typeof item === 'string' && limit !== null) {
          const used = countGraphemes(item.trim());
          if (used > limit) {
            fields.push({ field: `${key} #${itemIdx + 1}`, used, max: limit });
          }
        } else if (item && typeof item === 'object') {
          for (const [subKey, subVal] of Object.entries(item as Record<string, unknown>)) {
            const subLimit = getSlotLimit(scene.sceneType, subKey);
            if (typeof subVal === 'string' && subLimit !== null) {
              const used = countGraphemes(subVal.trim());
              if (used > subLimit) {
                fields.push({ field: `${subKey} #${itemIdx + 1}`, used, max: subLimit });
              }
            }
          }
        }
      });
    }
  }
  return fields;
}

export function hasSceneOverflow(scene: StoryboardScene): boolean {
  return getSceneOverflowFields(scene).length > 0;
}

export function getStoryboardOverflows(board: Storyboard): StoryboardOverflowEntry[] {
  const entries: StoryboardOverflowEntry[] = [];
  board.scenes.forEach((scene, sceneIndex) => {
    const fields = getSceneOverflowFields(scene);
    if (fields.length > 0) {
      entries.push({
        sceneIndex,
        sceneId: scene.id,
        sceneType: scene.sceneType,
        fields,
      });
    }
  });
  return entries;
}

export function formatStoryboardOverflowDetails(overflows: readonly StoryboardOverflowEntry[]): string {
  return overflows
    .map(
      (entry) =>
        `#${entry.sceneIndex + 1} (${entry.sceneType}): ${entry.fields
          .map((f) => `${f.field} (${f.used}/${f.max})`)
          .join(', ')}`,
    )
    .join('; ');
}

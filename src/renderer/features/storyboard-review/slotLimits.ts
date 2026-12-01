import type { SceneTypeId, StoryboardScene } from '@shared/schemas/script-storyboard';

const segmenter = new Intl.Segmenter('vi', { granularity: 'grapheme' });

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
  return SCENE_SLOT_LIMITS[sceneType][key] ?? null;
}

export function hasSceneOverflow(scene: StoryboardScene): boolean {
  for (const [key, val] of Object.entries(scene.props)) {
    if (isAssetPropKey(key)) continue;
    const limit = getSlotLimit(scene.sceneType, key);
    if (typeof val === 'string' && limit !== null && countGraphemes(val.trim()) > limit) {
      return true;
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && limit !== null && countGraphemes(item.trim()) > limit) {
          return true;
        }
        if (item && typeof item === 'object') {
          for (const [subKey, subVal] of Object.entries(item as Record<string, unknown>)) {
            const subLimit = getSlotLimit(scene.sceneType, subKey);
            if (
              typeof subVal === 'string' &&
              subLimit !== null &&
              countGraphemes(subVal.trim()) > subLimit
            ) {
              return true;
            }
          }
        }
      }
    }
  }
  return false;
}

import type { StoryboardAssetPreview } from '@shared/ipc-contract';
import type { SceneTypeId, StoryboardScene } from '@shared/schemas/script-storyboard';
import { PRODUCT_PLACEMENTS, type ProductPlacement } from '../../i18n/keys';

export const ALGO_SCENES = new Set<SceneTypeId>([
  'AlgoConceptIntro',
  'AlgoArrayTrace',
  'AlgoCodeTrace',
  'AlgoGraphTrace',
  'AlgoDpTable',
  'AlgoComplexitySummary',
]);

const NON_PRODUCT_STAGE_SCENES = new Set<SceneTypeId>([
  'LogoReveal',
  'Testimonial',
  'BeforeAfter',
  'ScreenshotShowcase',
  ...ALGO_SCENES,
]);

export function usesProductStage(sceneType: SceneTypeId): boolean {
  return !NON_PRODUCT_STAGE_SCENES.has(sceneType);
}

/**
 * Extracts ordered, unique product asset IDs referenced by a storyboard scene.
 */
export function getSceneProductAssetIds(
  scene: StoryboardScene,
  assets?: StoryboardAssetPreview[],
): string[] {
  if (ALGO_SCENES.has(scene.sceneType)) {
    return [];
  }
  const hasCatalog = Boolean(assets && assets.length > 0);
  const productSet = new Set(
    (assets ?? []).filter((a) => a.kind === 'product_image').map((a) => a.id),
  );
  const isProductId = (id: string): boolean => (hasCatalog ? productSet.has(id) : true);

  const ordered: string[] = [];
  const pushIfProduct = (val: unknown, requireStrictProductProp = false) => {
    if (typeof val !== 'string') return;
    const trimmed = val.trim();
    if (!trimmed) return;
    if (requireStrictProductProp || isProductId(trimmed)) {
      if (!ordered.includes(trimmed)) ordered.push(trimmed);
    }
  };

  pushIfProduct(scene.props.productAssetId, !hasCatalog);
  if (Array.isArray(scene.props.productAssetIds)) {
    for (const item of scene.props.productAssetIds) {
      pushIfProduct(item, !hasCatalog);
    }
  }
  if (scene.sceneType !== 'ScreenshotShowcase') {
    pushIfProduct(scene.props.assetId, !hasCatalog && scene.sceneType === 'ProductHero');
  }
  for (const id of scene.assetIds) {
    if (hasCatalog && productSet.has(id) && !ordered.includes(id)) {
      ordered.push(id);
    }
  }

  return ordered;
}

/**
 * Resolves the active `productPlacement` for a scene, falling back to a sensible default by sceneType.
 */
export function getEffectiveProductPlacement(scene: StoryboardScene): ProductPlacement {
  const raw = scene.props.productPlacement;
  if (typeof raw === 'string' && (PRODUCT_PLACEMENTS as readonly string[]).includes(raw)) {
    return raw as ProductPlacement;
  }
  if (scene.sceneType === 'ProblemPain') return 'backdrop';
  if (
    scene.sceneType === 'PricingOffer' ||
    scene.sceneType === 'FeatureTriplet' ||
    scene.sceneType === 'CtaEndcard'
  ) {
    return 'side';
  }
  if (scene.sceneType === 'StatCounter') return 'inset';
  return 'hero';
}

export function supportsProductPlacementSelector(
  scene: StoryboardScene,
  productAssetIds: string[],
): boolean {
  return productAssetIds.length > 0 && !NON_PRODUCT_STAGE_SCENES.has(scene.sceneType);
}

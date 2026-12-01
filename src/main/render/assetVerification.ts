import type { Page } from 'playwright-core';
import { AppError } from '../../shared/errors';

export interface PageAssetFailure {
  scene: string;
  assetId: string;
  reason: 'empty_src' | 'broken_image';
  src: string;
}

export interface InspectPageAssetsOptions {
  /** Also check `<img>` elements without `data-asset` (used by gallery verification). */
  checkAllImgs?: boolean;
}

/**
 * Inspects rendered `<img data-asset>` (and optionally all `<img>`) elements after page load.
 * Unused optional template slots hidden via `display: none` with no configured prop are skipped.
 */
export async function inspectPageAssets(
  page: Page,
  opts: InspectPageAssetsOptions = {},
): Promise<PageAssetFailure[]> {
  const checkAllImgs = Boolean(opts.checkAllImgs);

  return page.evaluate(async ({ checkAll }) => {
    const decodeWaiters = Array.from(document.querySelectorAll<HTMLImageElement>('img'))
      .filter((img) => Boolean(img.getAttribute('src')?.trim()) && !img.complete)
      .map((img) =>
        typeof img.decode === 'function'
          ? img.decode().catch(() => undefined)
          : new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            }),
      );
    if (decodeWaiters.length > 0) {
      await Promise.allSettled(decodeWaiters);
    }

    const propsBySceneId: Record<string, Record<string, unknown>> = {};
    let fallbackGalleryProps: Record<string, unknown> | null = null;

    const sceneDataEl = document.getElementById('scene-data');
    if (sceneDataEl?.textContent) {
      try {
        const parsed = JSON.parse(sceneDataEl.textContent) as {
          scenes?: Array<{ id?: string; props?: Record<string, unknown> }>;
        };
        for (const s of parsed.scenes ?? []) {
          if (s.id && s.props) {
            propsBySceneId[s.id] = s.props;
          }
        }
      } catch {
        // ignore malformed json
      }
    }

    const galleryDataEl = document.getElementById('gallery-data');
    if (galleryDataEl?.textContent) {
      try {
        const parsed = JSON.parse(galleryDataEl.textContent) as {
          props?: Record<string, unknown>;
        };
        fallbackGalleryProps = parsed.props ?? null;
      } catch {
        // ignore malformed json
      }
    }

    const selector = checkAll ? 'img' : 'img[data-asset]';
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(selector));
    const failures: PageAssetFailure[] = [];

    for (const img of imgs) {
      const sceneEl = img.closest('[data-scene-id]') ?? img.closest('[data-scene]');
      const scene =
        sceneEl?.getAttribute('data-scene-id') ??
        sceneEl?.getAttribute('data-scene') ??
        'unknown';
      const dataAssetAttr = img.getAttribute('data-asset') ?? '';
      const sceneProps = propsBySceneId[scene] ?? fallbackGalleryProps;
      const rawProp = dataAssetAttr && sceneProps ? sceneProps[dataAssetAttr] : undefined;
      const configuredId =
        typeof rawProp === 'string' && rawProp.trim().length > 0 ? rawProp.trim() : '';
      const assetId = configuredId || dataAssetAttr || img.className || 'image';
      const src = (img.getAttribute('src') ?? '').trim();

      let hiddenByDisplayNone = false;
      let cur: Element | null = img;
      while (cur) {
        if (cur instanceof HTMLElement) {
          if (cur.style.display === 'none' || getComputedStyle(cur).display === 'none') {
            hiddenByDisplayNone = true;
            break;
          }
        }
        cur = cur.parentElement;
      }

      const isUnusedOptionalSlot =
        !src &&
        !configuredId &&
        !img.hasAttribute('data-product-img') &&
        hiddenByDisplayNone;

      if (isUnusedOptionalSlot) {
        continue;
      }

      if (!src) {
        failures.push({ scene, assetId, reason: 'empty_src', src });
        continue;
      }

      if (!img.complete || img.naturalWidth === 0) {
        failures.push({ scene, assetId, reason: 'broken_image', src });
      }
    }

    return failures;
  }, { checkAll: checkAllImgs });
}

/**
 * Throws `AppError('ASSET_NOT_LOADED', { scene, assetId })` if any expected `<img>` failed to load.
 */
export async function assertPageAssetsLoaded(
  page: Page,
  opts: InspectPageAssetsOptions = {},
): Promise<void> {
  const failures = await inspectPageAssets(page, opts);
  if (failures.length > 0) {
    const first = failures[0]!;
    throw new AppError('ASSET_NOT_LOADED', {
      scene: first.scene,
      assetId: first.assetId,
    });
  }
}

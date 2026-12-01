import type { Page } from 'playwright-core';
import type { ProductImageMetric, StillCaptureMetadata } from './RenderEngine';

/**
 * Measures visible `[data-product-img]` DOM elements in active scenes
 * relative to the viewport frame area (`frameWidth * frameHeight`).
 */
export async function measureProductImagesOnPage(
  page: Page,
  frameWidth: number,
  frameHeight: number,
): Promise<StillCaptureMetadata> {
  return page.evaluate(
    ({ width, height }) => {
      const frameArea = Math.max(1, width * height);
      const sceneNodes = Array.from(document.querySelectorAll<HTMLElement>('[data-scene]'));
      const activeScenes =
        sceneNodes.length > 0
          ? sceneNodes.filter((el) => {
              const st = getComputedStyle(el);
              return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) >= 0.05;
            })
          : [document.body];

      const seen = new Set<HTMLElement>();
      const productImages: ProductImageMetric[] = [];
      let totalArea = 0;

      for (const sceneEl of activeScenes) {
        const sceneId =
          sceneEl.getAttribute('data-scene-id') ??
          sceneEl.getAttribute('data-scene') ??
          'unknown';
        const candidates = Array.from(sceneEl.querySelectorAll<HTMLElement>('[data-product-img]'));
        for (const el of candidates) {
          if (seen.has(el)) continue;
          seen.add(el);

          let visible = true;
          let cur: HTMLElement | null = el;
          while (cur) {
            const st = getComputedStyle(cur);
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) {
              visible = false;
              break;
            }
            if (cur === sceneEl) break;
            cur = cur.parentElement;
          }
          if (!visible) continue;

          const rect = el.getBoundingClientRect();
          const clippedLeft = Math.max(0, rect.left);
          const clippedRight = Math.min(width, rect.right);
          const clippedTop = Math.max(0, rect.top);
          const clippedBottom = Math.min(height, rect.bottom);
          const clippedW = Math.max(0, clippedRight - clippedLeft);
          const clippedH = Math.max(0, clippedBottom - clippedTop);
          const area = clippedW * clippedH;
          if (area <= 0) continue;

          const imgEl =
            el instanceof HTMLImageElement ? el : el.querySelector<HTMLImageElement>('img');
          const assetId =
            el.getAttribute('data-asset') ?? imgEl?.getAttribute('data-asset') ?? '';

          totalArea += area;
          productImages.push({
            sceneId,
            assetId,
            width: Math.round(clippedW),
            height: Math.round(clippedH),
            area: Math.round(area),
            areaRatio: Number((area / frameArea).toFixed(4)),
            naturalWidth: imgEl?.naturalWidth ?? 0,
            naturalHeight: imgEl?.naturalHeight ?? 0,
          });
        }
      }

      return {
        productAreaRatio: Number(Math.min(1, totalArea / frameArea).toFixed(4)),
        productImages,
      };
    },
    { width: frameWidth, height: frameHeight },
  );
}

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { AspectRatio } from '@shared/schemas';
import type { Page } from 'playwright-core';
import { contrastRatio } from '../ingest/brandKit';
import { resolveProjectPath } from '../util/paths';
import { assertPageAssetsLoaded } from './assetVerification';
import { measureProductImagesOnPage } from './productMetrics';
import type {
  ComposedProject,
  ProductImageMetric,
  RenderEngine,
  StillCaptureMetadata,
} from './RenderEngine';

export { assertPageAssetsLoaded, measureProductImagesOnPage };
export type { ProductImageMetric, StillCaptureMetadata };

export interface SceneTimingTarget {
  sceneId: string;
  tSec: number;
}

export interface CapturedStill {
  sceneId: string;
  path: string;
  productAreaRatio: number;
  productImages: ProductImageMetric[];
}

export interface TextViolation {
  selector: string;
  text: string;
  kind: 'overflow_x' | 'overflow_y' | 'font_too_small' | 'outside_safe_area' | 'low_contrast';
  detail: string;
}

export interface StageDomInspection {
  fontsCheckHeading: boolean;
  fontsCheckBody: boolean;
  violations: TextViolation[];
  checkedElements: number;
  productAreaRatio: number;
  productImages: ProductImageMetric[];
}

const SAFE_BOUNDS: Record<
  AspectRatio,
  { minX: number; maxX: number; minY: number; maxY: number; minFontPx: number }
> = {
  '9:16': { minX: 64, maxX: 1080 - 64, minY: 150, maxY: 1920 - 380, minFontPx: 56 },
  '16:9': { minX: 96, maxX: 1920 - 96, minY: 96, maxY: 1080 - 96, minFontPx: 40 },
};

function rgbStringToHex(raw: string): string | null {
  const match = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!match) return null;
  const alpha = match[4] !== undefined ? Number(match[4]) : 1;
  if (alpha <= 0.05) return null;
  const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(match[1]!)}${toHex(match[2]!)}${toHex(match[3]!)}`;
}

export async function captureSceneStills(
  engine: RenderEngine,
  composed: ComposedProject,
  scenes: SceneTimingTarget[],
  projectDir: string,
): Promise<CapturedStill[]> {
  const stillsDir = resolveProjectPath(projectDir, path.join('stills', composed.hash));
  mkdirSync(stillsDir, { recursive: true });

  const formatSlug = composed.format.replace(':', 'x');
  const targets = scenes.map((scene) => ({
    sceneId: scene.sceneId,
    tSec: scene.tSec,
    outPath: resolveProjectPath(stillsDir, `${scene.sceneId}-${formatSlug}.png`),
  }));

  if (typeof engine.stillsBatch === 'function') {
    return engine.stillsBatch(composed, targets, composed.format);
  }

  const results: CapturedStill[] = [];

  for (const target of targets) {
    const meta = await engine.still(
      composed,
      { sceneId: target.sceneId, tSec: target.tSec, format: composed.format },
      target.outPath,
    );
    results.push({
      sceneId: target.sceneId,
      path: target.outPath,
      productAreaRatio: meta?.productAreaRatio ?? 0,
      productImages: meta?.productImages ?? [],
    });
  }

  return results;
}

export async function inspectComposedDom(
  page: Page,
  format: AspectRatio,
  fallbackBgHex: string,
): Promise<StageDomInspection> {
  await assertPageAssetsLoaded(page);
  const bounds = SAFE_BOUNDS[format];

  const rawResult = await page.evaluate((cfg) => {
    const rootStyle = getComputedStyle(document.documentElement);
    const headingFont = rootStyle.getPropertyValue('--f-heading').trim();
    const bodyFont = rootStyle.getPropertyValue('--f-body').trim();
    const themeBg = rootStyle.getPropertyValue('--c-bg').trim();

    const fontsCheckHeading = headingFont
      ? document.fonts.check(`700 48px ${headingFont}`)
      : false;
    const fontsCheckBody = bodyFont ? document.fonts.check(`400 32px ${bodyFont}`) : false;

    const activeScenes = Array.from(document.querySelectorAll<HTMLElement>('[data-scene]')).filter(
      (el) => {
        const st = getComputedStyle(el);
        return st.visibility !== 'hidden' && st.display !== 'none';
      },
    );

    const inspected: Array<{
      selector: string;
      text: string;
      fontSize: number;
      scrollWidth: number;
      clientWidth: number;
      scrollHeight: number;
      clientHeight: number;
      rect: { left: number; right: number; top: number; bottom: number };
      color: string;
      bgColor: string | null;
      isInline: boolean;
      isWordSpan: boolean;
    }> = [];

    for (const sceneEl of activeScenes) {
      const candidates = Array.from(sceneEl.querySelectorAll<HTMLElement>('*'));
      for (const el of candidates) {
        if (el.closest('svg') || el.closest('[aria-hidden="true"]')) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) {
          continue;
        }

        const directText = Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent?.trim() ?? '')
          .join(' ')
          .trim();

        const isSlot = el.hasAttribute('data-slot');
        if (!directText && !(isSlot && el.textContent?.trim())) continue;

        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;

        let bgColor: string | null = null;
        let cur: HTMLElement | null = el;
        while (cur) {
          const bg = getComputedStyle(cur).backgroundColor;
          const m = bg.match(/rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*([\d.]+))?\s*\)/i);
          if (m) {
            const alpha = m[1] !== undefined ? Number(m[1]) : 1;
            if (alpha >= 0.6) {
              bgColor = bg;
              break;
            }
          }
          cur = cur.parentElement;
        }

        const isWordSpan = el.classList.contains('hook-word') || el.tagName === 'SPAN';
        const selector =
          el.getAttribute('data-slot') ||
          el.className ||
          el.tagName.toLowerCase();

        inspected.push({
          selector: String(selector),
          text: (el.textContent ?? '').trim().slice(0, 60),
          fontSize: parseFloat(st.fontSize) || 0,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          rect: {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
          },
          color: st.color,
          bgColor,
          isInline: st.display === 'inline',
          isWordSpan,
        });
      }
    }

    return {
      fontsCheckHeading,
      fontsCheckBody,
      themeBg: themeBg || cfg.fallbackBgHex,
      inspected,
    };
  }, { fallbackBgHex });

  const violations: TextViolation[] = [];
  const tol = 4;

  for (const item of rawResult.inspected) {
    if (!item.isInline && item.clientWidth > 0 && item.scrollWidth > item.clientWidth + tol) {
      violations.push({
        selector: item.selector,
        text: item.text,
        kind: 'overflow_x',
        detail: `scrollWidth=${item.scrollWidth} > clientWidth=${item.clientWidth}`,
      });
    }

    if (!item.isInline && item.clientHeight > 0 && item.scrollHeight > item.clientHeight + tol) {
      violations.push({
        selector: item.selector,
        text: item.text,
        kind: 'overflow_y',
        detail: `scrollHeight=${item.scrollHeight} > clientHeight=${item.clientHeight}`,
      });
    }

    if (item.fontSize > 0 && item.fontSize < bounds.minFontPx) {
      violations.push({
        selector: item.selector,
        text: item.text,
        kind: 'font_too_small',
        detail: `fontSize=${item.fontSize}px < min=${bounds.minFontPx}px`,
      });
    }

    if (
      item.rect.left < bounds.minX - tol ||
      item.rect.right > bounds.maxX + tol ||
      item.rect.top < bounds.minY - tol ||
      item.rect.bottom > bounds.maxY + tol
    ) {
      violations.push({
        selector: item.selector,
        text: item.text,
        kind: 'outside_safe_area',
        detail: `rect=(${Math.round(item.rect.left)},${Math.round(item.rect.top)}..${Math.round(item.rect.right)},${Math.round(item.rect.bottom)}) outside (${bounds.minX},${bounds.minY}..${bounds.maxX},${bounds.maxY})`,
      });
    }

    const fgHex = rgbStringToHex(item.color);
    const bgHex = (item.bgColor ? rgbStringToHex(item.bgColor) : null) ?? rawResult.themeBg;
    if (fgHex && /^#[0-9a-fA-F]{6}$/.test(bgHex)) {
      const ratio = contrastRatio(fgHex, bgHex);
      if (ratio < 4.5) {
        violations.push({
          selector: item.selector,
          text: item.text,
          kind: 'low_contrast',
          detail: `contrast=${ratio.toFixed(2)} (< 4.5) fg=${fgHex} bg=${bgHex}`,
        });
      }
    }
  }

  const frameWidth = format === '9:16' ? 1080 : 1920;
  const frameHeight = format === '9:16' ? 1920 : 1080;
  const productMetrics = await measureProductImagesOnPage(page, frameWidth, frameHeight);

  return {
    fontsCheckHeading: rawResult.fontsCheckHeading,
    fontsCheckBody: rawResult.fontsCheckBody,
    violations,
    checkedElements: rawResult.inspected.length,
    productAreaRatio: productMetrics.productAreaRatio,
    productImages: productMetrics.productImages,
  };
}

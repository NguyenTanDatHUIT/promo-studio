import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { AppError } from '../../../src/shared/errors';
import {
  BG_MODEL_ID,
  processAndSaveImageBuffer,
  removeImageBackground,
  sanitizeSvgContent,
} from '../../../src/main/ingest/images';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-ingest-images');

describe('Phase 2 Images & Background Removal', () => {
  afterEach(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('normalizes oversized images, warns on small images, and rejects >20MB', async () => {
    const assetsDir = path.join(TMP_ROOT, 'assets');
    mkdirSync(assetsDir, { recursive: true });

    const bigBuf = await sharp({
      create: { width: 3400, height: 1700, channels: 3, background: { r: 40, g: 120, b: 220 } },
    })
      .png()
      .toBuffer();

    const bigRes = await processAndSaveImageBuffer({
      buffer: bigBuf,
      originalName: 'hero-product.png',
      projectAssetsDir: assetsDir,
      assetId: 'img1',
      kind: 'product_image',
    });
    expect(bigRes.asset.width).toBe(3000);
    expect(bigRes.asset.height).toBe(1500);
    expect(bigRes.asset.path).toBe('assets/img1.jpg');
    expect(bigRes.warnings).toHaveLength(0);

    const smallBuf = await sharp({
      create: { width: 500, height: 500, channels: 3, background: { r: 220, g: 140, b: 80 } },
    })
      .png()
      .toBuffer();

    const smallRes = await processAndSaveImageBuffer({
      buffer: smallBuf,
      originalName: 'small.png',
      projectAssetsDir: assetsDir,
      assetId: 'img2',
    });
    expect(smallRes.warnings.some((w) => w.includes('hơi nhỏ'))).toBe(true);

    const hugeBuf = Buffer.alloc(20 * 1024 * 1024 + 10);
    await expect(
      processAndSaveImageBuffer({
        buffer: hugeBuf,
        originalName: 'huge.png',
        projectAssetsDir: assetsDir,
        assetId: 'img3',
      }),
    ).rejects.toMatchObject({ code: 'INPUT_TOO_LARGE' } satisfies Partial<AppError>);
  });

  it('sanitizes dangerous SVG tags and rasterizes SVG logos with alpha', async () => {
    const assetsDir = path.join(TMP_ROOT, 'svg-assets');
    const dirtySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">
      <script>alert(1)</script>
      <foreignObject><div>bad</div></foreignObject>
      <rect x="20" y="20" width="360" height="160" fill="#2563eb" onclick="evil()" />
    </svg>`;

    const cleaned = sanitizeSvgContent(dirtySvg);
    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('foreignObject');
    expect(cleaned).not.toContain('onclick');

    const res = await processAndSaveImageBuffer({
      buffer: Buffer.from(dirtySvg, 'utf8'),
      originalName: 'brand-logo.svg',
      projectAssetsDir: assetsDir,
      assetId: 'logo1',
      kind: 'logo',
    });
    expect(res.asset.kind).toBe('logo');
    expect(res.asset.hasAlpha).toBe(true);
    expect(res.asset.path.endsWith('.png')).toBe(true);
  });

  it('prompts before model download and writes PNG alpha cutout with fallback guard', async () => {
    const projectDir = path.join(TMP_ROOT, 'bg-proj');
    const assetsDir = path.join(projectDir, 'assets');
    const modelsDir = path.join(TMP_ROOT, 'models');
    mkdirSync(assetsDir, { recursive: true });

    const prodBuf = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 200, g: 80, b: 50 } },
    })
      .jpeg()
      .toBuffer();

    const saved = await processAndSaveImageBuffer({
      buffer: prodBuf,
      originalName: 'bottle.jpg',
      projectAssetsDir: assetsDir,
      assetId: 'prod1',
      kind: 'product_image',
    });

    const promptRes = await removeImageBackground({
      projectDir,
      asset: saved.asset,
      modelsDir,
      confirmDownload: false,
    });
    expect(promptRes.needsDownloadConfirm).toBe(true);
    expect(promptRes.modelId).toBe(BG_MODEL_ID);

    // Valid cutout mask (50% opaque, 50% transparent)
    const okCutout = await removeImageBackground({
      projectDir,
      asset: saved.asset,
      modelsDir,
      confirmDownload: true,
      segmenter: async ({ width, height }) => {
        const mask = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            mask[y * width + x] = x < width / 2 ? 255 : 0;
          }
        }
        return mask;
      },
    });

    expect(okCutout.warning).toBeUndefined();
    expect(okCutout.asset?.hasAlpha).toBe(true);
    expect(okCutout.asset?.path).toBe('assets/prod1-nobg.png');
    expect(existsSync(path.join(projectDir, 'assets/prod1-nobg.png'))).toBe(true);
    expect(existsSync(path.join(projectDir, 'assets/prod1-orig.jpg'))).toBe(true);

    // Degenerate mask (100% transparent) triggers safe fallback warning
    const badCutout = await removeImageBackground({
      projectDir,
      asset: saved.asset,
      modelsDir,
      confirmDownload: true,
      segmenter: async ({ width, height }) => new Uint8Array(width * height),
    });
    expect(badCutout.warning).toBeTruthy();
    expect(badCutout.asset?.id).toBe('prod1');
  });
});

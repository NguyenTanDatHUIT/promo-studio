import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  adjustColorForContrast,
  contrastRatio,
  extractBrandKit,
  pickOnPrimaryColor,
} from '../../../src/main/ingest/brandKit';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-ingest-brand');

describe('Phase 2 BrandKit Extraction & WCAG AA Contrast', () => {
  afterEach(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('extracts non-neutral primary color from logo and enforces WCAG AA contrast', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const logoPath = path.join(TMP_ROOT, 'logo.png');

    // Create vibrant coral-red logo with white background
    await sharp({
      create: { width: 256, height: 256, channels: 4, background: { r: 235, g: 64, b: 52, alpha: 1 } },
    })
      .png()
      .toFile(logoPath);

    const res = await extractBrandKit({
      logoPath,
      logoAssetId: 'logo-1',
      themeBackgroundHex: '#0B1021',
    });

    expect(res.brand.logoAssetId).toBe('logo-1');
    expect(res.brand.primary).not.toBe('#FFFFFF');
    expect(res.brand.primary).not.toBe('#000000');
    expect(contrastRatio(res.brand.primary, '#0B1021')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(pickOnPrimaryColor(res.brand.primary), res.brand.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it('adjusts low-contrast primary color minimally to pass >= 4.5:1', () => {
    const adjusted = adjustColorForContrast('#1E293B', '#0B1021', 4.5);
    expect(adjusted.adjusted).toBe(true);
    expect(contrastRatio(adjusted.hex, '#0B1021')).toBeGreaterThanOrEqual(4.5);
  });
});

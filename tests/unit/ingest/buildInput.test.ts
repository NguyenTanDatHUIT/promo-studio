import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { openAppDatabase } from '../../../src/main/db/client';
import { IngestRepo } from '../../../src/main/db/repos/ingestRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { ingestBriefText } from '../../../src/main/ingest/brief';
import { buildProjectInputFromRepo } from '../../../src/main/ingest/buildInput';
import { processAndSaveImageBuffer } from '../../../src/main/ingest/images';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-build-input');

describe('Phase 2 Brief, Asset Dedup & ProjectInput Builder', () => {
  afterEach(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('dedups identical images, detects conflicting prices and PII, and builds valid ProjectInput', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(':memory:');
    try {
      const projectsRepo = new ProjectsRepo(db);
      const ingestRepo = new IngestRepo(db);
      const proj = projectsRepo.create(
        {
          name: 'Máy lọc nước Aqua',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 30,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        TMP_ROOT,
      );

      // 1. Manual brief with price & personal email PII
      const briefRes = ingestBriefText({
        inputId: 'in_brief',
        rawText: 'Máy lọc nước Aqua giá 3.990.000đ bảo hành 24 tháng. Liên hệ: khachhang@gmail.com',
      });
      expect(briefRes.summary.piiFindings.length).toBeGreaterThan(0);
      ingestRepo.upsertBriefInput({
        id: 'in_brief',
        projectId: proj.id,
        extractedText: briefRes.cleanedText,
        meta: { warnings: briefRes.summary.warnings, piiFindings: briefRes.summary.piiFindings },
      });

      // 2. Second source with conflicting price
      ingestRepo.addInput({
        id: 'in_url',
        projectId: proj.id,
        kind: 'url',
        ref: 'https://example.com/aqua',
        extractedText: 'Ưu đãi Máy lọc nước Aqua giá 4.500.000đ hôm nay.',
        meta: { warnings: [] },
      });

      // 3. Duplicate images deduplicated by sha256
      const imgBuf = await sharp({
        create: { width: 900, height: 900, channels: 3, background: { r: 20, g: 130, b: 240 } },
      })
        .png()
        .toBuffer();

      const assetsDir = path.join(proj.folder, 'assets');
      const img1 = await processAndSaveImageBuffer({
        buffer: imgBuf,
        originalName: 'aqua1.png',
        projectAssetsDir: assetsDir,
        assetId: 'asset1',
      });
      ingestRepo.saveAsset({ projectId: proj.id, asset: img1.asset, sha256: img1.sha256 });

      const existingDup = ingestRepo.findAssetBySha256(proj.id, img1.sha256);
      expect(existingDup?.id).toBe('asset1');

      // 4. Build ProjectInput without stripping PII first -> piiFindings returned
      const withPii = buildProjectInputFromRepo({
        project: proj,
        ingestRepo,
        input: {
          projectId: proj.id,
          purpose: 'product_intro',
          stripPii: false,
        },
      });
      expect(withPii.piiFindings.length).toBeGreaterThan(0);
      expect(withPii.projectInput.warnings.some((w) => w.includes('mâu thuẫn giá'))).toBe(true);
      expect(withPii.projectInput.assets).toHaveLength(1);

      // 5. Build with stripPii: true -> PII redacted
      const stripped = buildProjectInputFromRepo({
        project: proj,
        ingestRepo,
        input: {
          projectId: proj.id,
          purpose: 'product_intro',
          stripPii: true,
        },
      });
      expect(stripped.piiFindings).toHaveLength(0);
      expect(stripped.projectInput.userBrief).toContain('[REDACTED_EMAIL]');
      expect(stripped.projectInput.userBrief).not.toContain('khachhang@gmail.com');
    } finally {
      db.close();
    }
  });
});

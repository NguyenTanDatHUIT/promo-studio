import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { openAppDatabase } from '../../../src/main/db/client';
import { IngestRepo } from '../../../src/main/db/repos/ingestRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { createPhase2Handlers } from '../../../src/main/ipc/phase2Handlers';
import { IPC_CHANNELS } from '../../../src/shared/ipc-contract';
import { ProjectInput } from '../../../src/shared/schemas/input-brief';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-phase2-ipc');

describe('Phase 2 Ingestion IPC End-to-End', () => {
  afterEach(() => {
    rmSync(TMP_ROOT, { recursive: true, force: true });
  });

  it('ingests brief, logo, product image (+bg removal), url, doc, and builds valid ProjectInput', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(':memory:');

    try {
      const projectsRepo = new ProjectsRepo(db);
      const ingestRepo = new IngestRepo(db);
      const logger = pino({ enabled: false });

      const proj = projectsRepo.create(
        {
          name: 'Nước hoa Hồng Việt',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 30,
          tone: 'luxury',
          themeId: 'midnight-gold',
        },
        TMP_ROOT,
      );

      const logoFile = path.join(TMP_ROOT, 'logo.png');
      await sharp({
        create: { width: 320, height: 320, channels: 4, background: { r: 212, g: 175, b: 55, alpha: 1 } },
      })
        .png()
        .toFile(logoFile);

      const productFile = path.join(TMP_ROOT, 'bottle.jpg');
      await sharp({
        create: { width: 900, height: 900, channels: 3, background: { r: 220, g: 90, b: 110 } },
      })
        .jpeg()
        .toFile(productFile);

      const handlers = createPhase2Handlers({
        projectsRepo,
        ingestRepo,
        modelsDir: path.join(TMP_ROOT, 'models'),
        logger,
        getWindow: () => null,
        segmenterFn: async ({ width, height }) => {
          const mask = new Uint8Array(width * height);
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              mask[y * width + x] = x < width / 2 ? 255 : 0;
            }
          }
          return mask;
        },
        ingestUrlFn: async (rawUrl) => ({
          url: rawUrl,
          finalUrl: rawUrl,
          title: 'Nước hoa Hồng Việt',
          description: 'Hương hoa hồng tự nhiên',
          text: 'Nước hoa Hồng Việt lưu hương 12 giờ. Giá 890.000đ.',
          wrappedContent: '<user_content>Nước hoa Hồng Việt lưu hương 12 giờ.</user_content>',
          facts: [{ text: 'Lưu hương 12 giờ', source: 'url', sourceRef: rawUrl }],
          offer: { price: '890.000đ' },
          warnings: [],
          piiFindings: [],
          imageUrls: [],
          themeColor: '#D4AF37',
          detectedFonts: ['Inter'],
          screenshots: [],
          usedHeadless: false,
        }),
        ingestDocFn: async (fp) => ({
          filePath: fp,
          fileName: path.basename(fp),
          docType: 'docx',
          text: 'Chiết xuất 100% hoa hồng Đà Lạt. Hotline: 1900 1234.',
          wrappedContent: '<user_content>Chiết xuất 100% hoa hồng Đà Lạt.</user_content>',
          facts: [{ text: 'Chiết xuất 100% hoa hồng Đà Lạt', source: 'document', sourceRef: path.basename(fp) }],
          offer: { contact: '1900 1234' },
          warnings: [],
          piiFindings: [],
          embeddedImages: [],
        }),
      });

      const briefRes = (await handlers[IPC_CHANNELS.INPUT_ADD_BRIEF]!({
        projectId: proj.id,
        text: 'Nước hoa Hồng Việt giá 890.000đ, giảm 20% đến 30/12.',
      })) as { ok: boolean };
      expect(briefRes.ok).toBe(true);

      const logoRes = (await handlers[IPC_CHANNELS.INPUT_ADD_IMAGE]!({
        projectId: proj.id,
        filePath: logoFile,
        kind: 'logo',
      })) as { ok: boolean; data: { assets: Array<{ id: string }> } };
      expect(logoRes.ok).toBe(true);
      const logoId = logoRes.data.assets[0]!.id;

      const prodRes = (await handlers[IPC_CHANNELS.INPUT_ADD_IMAGE]!({
        projectId: proj.id,
        filePath: productFile,
        kind: 'product_image',
      })) as { ok: boolean; data: { assets: Array<{ id: string }> } };
      expect(prodRes.ok).toBe(true);
      const prodId = prodRes.data.assets[0]!.id;

      const bgPrompt = (await handlers[IPC_CHANNELS.INPUT_REMOVE_BG]!({
        projectId: proj.id,
        assetId: prodId,
        confirmDownload: true,
      })) as { ok: boolean; data: { asset?: { hasAlpha?: boolean } } };
      expect(bgPrompt.ok).toBe(true);
      expect(bgPrompt.data.asset?.hasAlpha).toBe(true);

      const urlRes = (await handlers[IPC_CHANNELS.INPUT_ADD_URL]!({
        projectId: proj.id,
        url: 'https://example.com/nuoc-hoa',
      })) as { ok: boolean };
      expect(urlRes.ok).toBe(true);

      const docRes = (await handlers[IPC_CHANNELS.INPUT_ADD_DOC]!({
        projectId: proj.id,
        filePath: path.join(TMP_ROOT, 'spec.docx'),
      })) as { ok: boolean };
      expect(docRes.ok).toBe(true);

      const brandRes = (await handlers[IPC_CHANNELS.INPUT_EXTRACT_BRAND_KIT]!({
        projectId: proj.id,
        logoAssetId: logoId,
        themeBackgroundHex: '#0B1021',
      })) as { ok: boolean; data: { brand: { primary: string; logoAssetId?: string } } };
      expect(brandRes.ok).toBe(true);
      expect(brandRes.data.brand.logoAssetId).toBe(logoId);

      const built = (await handlers[IPC_CHANNELS.INPUT_BUILD_PROJECT_INPUT]!({
        projectId: proj.id,
        purpose: 'product_intro',
        brand: brandRes.data.brand,
      })) as { ok: boolean; data: { projectInput: unknown } };
      expect(built.ok).toBe(true);
      const parsed = ProjectInput.parse(built.data.projectInput);
      expect(parsed.facts.length).toBeGreaterThanOrEqual(2);
      expect(parsed.assets.length).toBe(3); // logo + product + product_nobg
      expect(parsed.offer.price).toBe('890.000đ');
      expect(parsed.offer.contact).toBe('1900 1234');
    } finally {
      db.close();
    }
  });
});

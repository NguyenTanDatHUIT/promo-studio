import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { dialog, ipcMain, type BrowserWindow } from 'electron';
import type { Logger } from 'pino';
import type { ZodType, ZodTypeDef } from 'zod';
import { AppError, toIpcFailure, type IpcResult } from '../../shared/errors';
import {
  IPC_CHANNELS,
  InputAddBriefSchema,
  InputAddDocSchema,
  InputAddImageSchema,
  InputAddUrlSchema,
  InputBuildProjectInputSchema,
  InputExtractBrandKitSchema,
  InputListSchema,
  InputRemoveBgSchema,
  InputRemoveSchema,
  PickFilesInputSchema,
  type InputListResult,
  type IngestedSourceSummary,
  type PiiFinding,
} from '../../shared/ipc-contract';
import type { AssetRef } from '../../shared/schemas/common';
import type { IngestRepo } from '../db/repos/ingestRepo';
import { generateUlid, type ProjectsRepo } from '../db/repos/projectsRepo';
import { ingestBriefText } from '../ingest/brief';
import { extractBrandKit } from '../ingest/brandKit';
import { buildProjectInputFromRepo } from '../ingest/buildInput';
import { ingestDocument } from '../ingest/docs';
import { extractDeterministicFactsAndOffer } from '../ingest/facts';
import { ProjectInput } from '../../shared/schemas/input-brief';
import {
  processAndSaveImageBuffer,
  processImageFile,
  removeImageBackground,
  type AlphaMaskSegmenter,
} from '../ingest/images';
import type { PiiFinding as RawPiiFinding } from '../ingest/pii';
import { ingestUrl } from '../ingest/url';
import { resolveProjectPath } from '../util/paths';

export interface Phase2IpcDeps {
  projectsRepo: ProjectsRepo;
  ingestRepo: IngestRepo;
  modelsDir: string;
  logger: Logger;
  getWindow: () => BrowserWindow | null;
  ingestUrlFn?: typeof ingestUrl;
  ingestDocFn?: typeof ingestDocument;
  segmenterFn?: AlphaMaskSegmenter;
  pickFilesFn?: (opts: {
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    multi?: boolean;
  }) => Promise<string[]>;
}

function mapPiiList(list: readonly RawPiiFinding[], sourceRef?: string): PiiFinding[] {
  return list.map((f) => ({
    kind:
      f.kind === 'national_id'
        ? 'id_number'
        : f.kind === 'payment_card'
          ? 'card'
          : f.kind === 'personal_email'
            ? 'email'
            : 'phone',
    sample: f.masked,
    ...(sourceRef ? { sourceRef } : {}),
  }));
}

function wrapHandler<TIn, TOut>(
  channel: string,
  schema: ZodType<TIn, ZodTypeDef, unknown>,
  logger: Logger,
  fn: (input: TIn) => Promise<TOut> | TOut,
): (rawPayload: unknown) => Promise<IpcResult<TOut>> {
  return async (rawPayload: unknown): Promise<IpcResult<TOut>> => {
    const startedAt = Date.now();
    const parsed = schema.safeParse(rawPayload ?? {});
    if (!parsed.success) {
      logger.warn({ scope: 'ipc', channel, msg: 'invalid phase2 ipc payload' });
      return { ok: false, code: 'INTERNAL' };
    }
    try {
      const data = await fn(parsed.data);
      return { ok: true, data };
    } catch (err) {
      const appErr = err instanceof AppError ? err : new AppError('INTERNAL', undefined, err);
      const cause =
        appErr.cause instanceof Error ? appErr.cause.message : appErr.cause ? String(appErr.cause) : undefined;
      logger.error({
        scope: 'ipc',
        channel,
        code: appErr.code,
        // Mã HTTP / nguyên nhân để chẩn đoán (không ghi URL người dùng).
        ...(appErr.params?.status !== undefined ? { status: appErr.params.status } : {}),
        ...(appErr.params?.reason !== undefined ? { reason: appErr.params.reason } : {}),
        ...(cause ? { cause } : {}),
        durationMs: Date.now() - startedAt,
        msg: appErr.message,
      });
      return toIpcFailure(appErr);
    }
  };
}

export function createPhase2Handlers(
  deps: Phase2IpcDeps,
): Record<string, (rawPayload: unknown) => Promise<IpcResult<unknown>>> {
  const {
    projectsRepo,
    ingestRepo,
    modelsDir,
    logger,
    getWindow,
    ingestUrlFn = ingestUrl,
    ingestDocFn = ingestDocument,
    segmenterFn,
  } = deps;

  const requireProject = (projectId: string) => {
    const project = projectsRepo.getById(projectId);
    if (!project) {
      throw new AppError('INPUT_EMPTY', { projectId });
    }
    return project;
  };

  return {
    [IPC_CHANNELS.INPUT_ADD_BRIEF]: wrapHandler(
      IPC_CHANNELS.INPUT_ADD_BRIEF,
      InputAddBriefSchema,
      logger,
      (input): IngestedSourceSummary => {
        requireProject(input.projectId);
        const inputId = generateUlid();
        const { cleanedText, summary } = ingestBriefText({
          inputId,
          rawText: input.text,
        });
        ingestRepo.upsertBriefInput({
          id: inputId,
          projectId: input.projectId,
          extractedText: cleanedText,
          meta: {
            warnings: summary.warnings,
            piiFindings: summary.piiFindings,
          },
        });
        return summary;
      },
    ),

    [IPC_CHANNELS.INPUT_ADD_IMAGE]: wrapHandler(
      IPC_CHANNELS.INPUT_ADD_IMAGE,
      InputAddImageSchema,
      logger,
      async (input): Promise<IngestedSourceSummary> => {
        const project = requireProject(input.projectId);
        const assetId = generateUlid();
        const processed = await processImageFile({
          filePath: input.filePath,
          projectAssetsDir: path.join(project.folder, 'assets'),
          assetId,
          kind: input.kind,
        });

        const existing = ingestRepo.findAssetBySha256(project.id, processed.sha256);
        const asset = existing ?? ingestRepo.saveAsset({
          projectId: project.id,
          asset: processed.asset,
          sha256: processed.sha256,
        });

        const warnings = [...processed.warnings];
        if (existing) {
          warnings.push(`Ảnh "${path.basename(input.filePath)}" trùng với ảnh đã có và đã được tái dùng.`);
        }

        const inputId = generateUlid();
        ingestRepo.addInput({
          id: inputId,
          projectId: project.id,
          kind: 'image',
          ref: path.basename(input.filePath),
          extractedText: '',
          meta: { assetId: asset.id, warnings },
        });

        return {
          inputId,
          kind: 'image',
          ref: path.basename(input.filePath),
          title: path.basename(input.filePath),
          excerpt: `${asset.width ?? 0}×${asset.height ?? 0}px`,
          facts: [],
          warnings,
          piiFindings: [],
          assets: [asset],
        };
      },
    ),

    [IPC_CHANNELS.INPUT_REMOVE_BG]: wrapHandler(
      IPC_CHANNELS.INPUT_REMOVE_BG,
      InputRemoveBgSchema,
      logger,
      async (input) => {
        const project = requireProject(input.projectId);
        const asset = ingestRepo.getAssetById(project.id, input.assetId);
        if (!asset) {
          throw new AppError('INPUT_EMPTY', { assetId: input.assetId });
        }

        const res = await removeImageBackground({
          projectDir: project.folder,
          asset,
          modelsDir,
          confirmDownload: Boolean(input.confirmDownload),
          segmenter: segmenterFn,
        });

        if (res.asset && res.asset.id !== asset.id) {
          const abs = resolveProjectPath(project.folder, res.asset.path);
          const sha256 = existsSync(abs)
            ? createHash('sha256').update(readFileSync(abs)).digest('hex')
            : asset.id;
          ingestRepo.saveAsset({ projectId: project.id, asset: res.asset, sha256 });
        }
        return res;
      },
    ),

    [IPC_CHANNELS.INPUT_ADD_URL]: wrapHandler(
      IPC_CHANNELS.INPUT_ADD_URL,
      InputAddUrlSchema,
      logger,
      async (input): Promise<IngestedSourceSummary> => {
        const project = requireProject(input.projectId);
        const existingUrls = ingestRepo.listInputs(project.id).filter((r) => r.kind === 'url');
        if (existingUrls.length >= 10) {
          throw new AppError('INPUT_TOO_LARGE', { max: '10 URL' });
        }

        const assetsDir = path.join(project.folder, 'assets');
        const urlRes = await ingestUrlFn(input.url, {
          captureScreenshots: Boolean(input.captureScreenshots),
          screenshotsDir: assetsDir,
          crawlMaxPages: input.crawlMaxPages ?? 1,
        });

        const savedAssets: AssetRef[] = [];
        for (const shot of urlRes.screenshots) {
          if (!existsSync(shot.path)) continue;
          const relPath = path.posix.join('assets', path.basename(shot.path));
          const sha256 = createHash('sha256').update(readFileSync(shot.path)).digest('hex');
          const dup = ingestRepo.findAssetBySha256(project.id, sha256);
          if (dup) {
            savedAssets.push(dup);
            continue;
          }
          const asset = ingestRepo.saveAsset({
            projectId: project.id,
            asset: {
              id: generateUlid(),
              kind: 'screenshot',
              path: relPath,
              width: shot.width,
              height: shot.height,
              hasAlpha: false,
              source: urlRes.finalUrl,
            },
            sha256,
          });
          savedAssets.push(asset);
        }

        const piiFindings = mapPiiList(urlRes.piiFindings, urlRes.finalUrl);
        const inputId = generateUlid();
        ingestRepo.addInput({
          id: inputId,
          projectId: project.id,
          kind: 'url',
          ref: urlRes.finalUrl,
          extractedText: urlRes.text,
          meta: {
            title: urlRes.title,
            offer: urlRes.offer,
            warnings: urlRes.warnings,
            piiFindings,
            detectedColors: urlRes.themeColor ? [urlRes.themeColor] : [],
            detectedFonts: urlRes.detectedFonts,
            pages: urlRes.pages,
          },
        });

        return {
          inputId,
          kind: 'url',
          ref: urlRes.finalUrl,
          title: urlRes.title,
          excerpt: urlRes.text.slice(0, 280),
          facts: urlRes.facts,
          warnings: urlRes.warnings,
          piiFindings,
          assets: savedAssets,
          detectedColors: urlRes.themeColor ? [urlRes.themeColor] : [],
          detectedFonts: urlRes.detectedFonts,
        };
      },
    ),

    [IPC_CHANNELS.INPUT_REMOVE]: wrapHandler(
      IPC_CHANNELS.INPUT_REMOVE,
      InputRemoveSchema,
      logger,
      (input): { removed: boolean } => {
        const project = requireProject(input.projectId);
        const inputs = ingestRepo.listInputs(project.id);
        const assetIdsToDrop = new Set<string>();
        let removed = false;

        if (input.inputId) {
          const row = inputs.find((r) => r.id === input.inputId);
          if (row) {
            removed = ingestRepo.deleteInput(project.id, row.id);
            // Ảnh chụp trang web thuộc về nguồn URL này cũng được dọn đi.
            if (row.kind === 'url' && row.ref) {
              for (const a of ingestRepo.listAssets(project.id)) {
                if (a.kind === 'screenshot' && a.source === row.ref) {
                  assetIdsToDrop.add(a.id);
                }
              }
            }
            if (row.kind === 'image' && row.meta_json) {
              try {
                const meta = JSON.parse(row.meta_json) as { assetId?: string };
                if (meta.assetId) assetIdsToDrop.add(meta.assetId);
              } catch {
                // ignore malformed meta
              }
            }
          }
        }

        if (input.assetId) {
          assetIdsToDrop.add(input.assetId);
          for (const row of inputs) {
            if (row.kind !== 'image' || !row.meta_json) continue;
            try {
              const meta = JSON.parse(row.meta_json) as { assetId?: string };
              if (meta.assetId === input.assetId) ingestRepo.deleteInput(project.id, row.id);
            } catch {
              // ignore malformed meta
            }
          }
          removed = true;
        }

        for (const assetId of assetIdsToDrop) {
          const rel = ingestRepo.deleteAsset(project.id, assetId);
          if (!rel) continue;
          try {
            const abs = resolveProjectPath(project.folder, rel);
            if (existsSync(abs)) unlinkSync(abs);
          } catch {
            // Best-effort file cleanup
          }
          removed = true;
        }
        return { removed };
      },
    ),

    [IPC_CHANNELS.INPUT_LIST]: wrapHandler(
      IPC_CHANNELS.INPUT_LIST,
      InputListSchema,
      logger,
      (input): InputListResult => {
        const project = requireProject(input.projectId);
        const sources: IngestedSourceSummary[] = ingestRepo.listInputs(project.id)
          .filter((r) => r.kind !== 'image')
          .map((row) => {
            let meta: {
              title?: string;
              warnings?: string[];
              piiFindings?: PiiFinding[];
              detectedColors?: string[];
              detectedFonts?: string[];
            } = {};
            try {
              meta = row.meta_json ? (JSON.parse(row.meta_json) as typeof meta) : {};
            } catch {
              meta = {};
            }
            const text = row.extracted_text ?? '';
            const factSource = row.kind === 'brief' ? 'brief' : row.kind === 'url' ? 'url' : 'document';
            return {
              inputId: row.id,
              kind: row.kind,
              ...(row.ref ? { ref: row.ref } : {}),
              title: meta.title ?? row.ref ?? undefined,
              excerpt: text.slice(0, 280),
              facts: text
                ? extractDeterministicFactsAndOffer({
                    text,
                    source: factSource,
                    sourceRef: row.ref ?? undefined,
                  }).facts
                : [],
              warnings: meta.warnings ?? [],
              piiFindings: meta.piiFindings ?? [],
              assets: [],
              ...(meta.detectedColors ? { detectedColors: meta.detectedColors } : {}),
              ...(meta.detectedFonts ? { detectedFonts: meta.detectedFonts } : {}),
            } satisfies IngestedSourceSummary;
          });

        const parsedInput = ProjectInput.safeParse(ingestRepo.getLatestProjectInput(project.id));
        return {
          project,
          sources,
          assets: ingestRepo.listAssets(project.id),
          savedInput: parsedInput.success ? parsedInput.data : null,
        };
      },
    ),

    [IPC_CHANNELS.INPUT_ADD_DOC]: wrapHandler(
      IPC_CHANNELS.INPUT_ADD_DOC,
      InputAddDocSchema,
      logger,
      async (input): Promise<IngestedSourceSummary> => {
        const project = requireProject(input.projectId);
        const docRes = await ingestDocFn(input.filePath);

        // Copy original doc into <project>/input/ without altering user's source file
        const targetCopy = path.join(project.folder, 'input', path.basename(input.filePath));
        try {
          if (existsSync(input.filePath) && !existsSync(targetCopy)) {
            copyFileSync(input.filePath, targetCopy);
          }
        } catch {
          // Best-effort copy
        }

        const savedAssets: AssetRef[] = [];
        const assetsDir = path.join(project.folder, 'assets');
        for (let i = 0; i < docRes.embeddedImages.length; i++) {
          const emb = docRes.embeddedImages[i]!;
          try {
            const imgRes = await processAndSaveImageBuffer({
              buffer: emb.data,
              originalName: `${path.parse(docRes.fileName).name}-${i + 1}.${emb.extension}`,
              projectAssetsDir: assetsDir,
              assetId: generateUlid(),
              kind: 'product_image',
              source: docRes.fileName,
            });
            const existing = ingestRepo.findAssetBySha256(project.id, imgRes.sha256);
            savedAssets.push(
              existing ??
                ingestRepo.saveAsset({
                  projectId: project.id,
                  asset: imgRes.asset,
                  sha256: imgRes.sha256,
                }),
            );
          } catch {
            // Skip tiny/invalid embedded PDF icons
          }
        }

        const piiFindings = mapPiiList(docRes.piiFindings, docRes.fileName);
        const inputId = generateUlid();
        ingestRepo.addInput({
          id: inputId,
          projectId: project.id,
          kind: 'document',
          ref: docRes.fileName,
          extractedText: docRes.text,
          meta: {
            docType: docRes.docType,
            pageCount: docRes.pageCount,
            isScannedPdf: docRes.isScannedPdf,
            offer: docRes.offer,
            warnings: docRes.warnings,
            piiFindings,
          },
        });

        return {
          inputId,
          kind: 'document',
          ref: docRes.fileName,
          title: docRes.fileName,
          excerpt: docRes.text.slice(0, 280),
          facts: docRes.facts,
          warnings: docRes.warnings,
          piiFindings,
          assets: savedAssets,
        };
      },
    ),

    [IPC_CHANNELS.INPUT_EXTRACT_BRAND_KIT]: wrapHandler(
      IPC_CHANNELS.INPUT_EXTRACT_BRAND_KIT,
      InputExtractBrandKitSchema,
      logger,
      async (input) => {
        const project = requireProject(input.projectId);
        const assets = ingestRepo.listAssets(project.id);
        const logoAsset = input.logoAssetId
          ? assets.find((a) => a.id === input.logoAssetId)
          : assets.find((a) => a.kind === 'logo');

        const urlInputs = ingestRepo.listInputs(project.id).filter((r) => r.kind === 'url');
        const fallbackColors: string[] = [];
        for (const u of urlInputs) {
          if (!u.meta_json) continue;
          try {
            const parsed = JSON.parse(u.meta_json) as { detectedColors?: string[] };
            if (parsed.detectedColors) fallbackColors.push(...parsed.detectedColors);
          } catch {
            // ignore
          }
        }

        return extractBrandKit({
          logoPath: logoAsset ? resolveProjectPath(project.folder, logoAsset.path) : undefined,
          logoAssetId: logoAsset?.id,
          themeBackgroundHex: input.themeBackgroundHex,
          overrideColors: input.overrideColors,
          fallbackColors,
        });
      },
    ),

    [IPC_CHANNELS.INPUT_BUILD_PROJECT_INPUT]: wrapHandler(
      IPC_CHANNELS.INPUT_BUILD_PROJECT_INPUT,
      InputBuildProjectInputSchema,
      logger,
      (input) => {
        const project = requireProject(input.projectId);
        return buildProjectInputFromRepo({
          project,
          ingestRepo,
          input,
        });
      },
    ),

    [IPC_CHANNELS.DIALOG_PICK_FILES]: wrapHandler(
      IPC_CHANNELS.DIALOG_PICK_FILES,
      PickFilesInputSchema,
      logger,
      async (opts) => {
        if (deps.pickFilesFn) {
          return { filePaths: await deps.pickFilesFn(opts) };
        }
        const win = getWindow();
        const properties: Array<'openFile' | 'multiSelections'> = ['openFile'];
        if (opts.multi) properties.push('multiSelections');

        const result = win
          ? await dialog.showOpenDialog(win, {
              title: opts.title,
              filters: opts.filters,
              properties,
            })
          : await dialog.showOpenDialog({
              title: opts.title,
              filters: opts.filters,
              properties,
            });
        return { filePaths: result.canceled ? [] : result.filePaths };
      },
    ),
  };
}

export function registerPhase2Ipc(deps: Phase2IpcDeps): void {
  const handlers = createPhase2Handlers(deps);
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_event, rawPayload: unknown) => handler(rawPayload));
  }
}

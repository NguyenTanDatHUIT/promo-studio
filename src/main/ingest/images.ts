import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { AppError } from '../../shared/errors';
import type { AssetRef } from '../../shared/schemas/common';
import { resolveProjectPath } from '../util/paths';

const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB per 14-INGESTION.md §1
const MAX_LONG_EDGE_PX = 3000;
const WARN_SMALL_EDGE_PX = 800;
const MIN_ALLOWED_EDGE_PX = 64;
export const BG_MODEL_ID = 'onnx-community/BiRefNet-ONNX';
export const BG_MODEL_APPROX_MB = 220;

export interface ProcessedImageResult {
  asset: AssetRef;
  sha256: string;
  warnings: string[];
}

export function sanitizeSvgContent(rawSvg: string): string {
  let clean = rawSvg;
  clean = clean.replace(/<script[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<script[^>]*\/>/gi, '');
  clean = clean.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '');
  clean = clean.replace(/<(iframe|embed|object)[\s\S]*?<\/\1>/gi, '');
  clean = clean.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/\s(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|https?:|\/\/)[^"]*"|'\s*(?:javascript:|https?:|\/\/)[^']*')/gi, '');
  return clean;
}

export function isBgModelCached(modelsDir: string, modelId = BG_MODEL_ID): boolean {
  const safeSlug = modelId.replace('/', '--');
  const candidate1 = path.join(modelsDir, modelId);
  const candidate2 = path.join(modelsDir, safeSlug);
  return existsSync(candidate1) || existsSync(candidate2);
}

function suggestImageKind(
  requestedKind: AssetRef['kind'] | undefined,
  width: number,
  height: number,
  hasAlpha: boolean,
  isSvg: boolean,
): AssetRef['kind'] {
  if (requestedKind) return requestedKind;
  if (isSvg) return 'logo';
  const ratio = width / Math.max(1, height);
  if (hasAlpha && Math.max(width, height) <= 1200 && ratio >= 0.4 && ratio <= 4.0) {
    return 'logo';
  }
  return 'product_image';
}

export async function processAndSaveImageBuffer(params: {
  buffer: Buffer;
  originalName: string;
  projectAssetsDir: string;
  assetId: string;
  kind?: AssetRef['kind'];
  source?: string;
  license?: string;
}): Promise<ProcessedImageResult> {
  if (params.buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError('INPUT_TOO_LARGE', { max: '20 MB' });
  }
  if (params.buffer.byteLength === 0) {
    throw new AppError('INPUT_EMPTY');
  }

  const ext = path.extname(params.originalName).toLowerCase();
  const isSvg =
    ext === '.svg' ||
    params.buffer.subarray(0, 512).toString('utf8').toLowerCase().includes('<svg');

  if (isSvg && params.kind && params.kind !== 'logo') {
    throw new AppError('INPUT_UNSUPPORTED');
  }

  let inputBuf = params.buffer;
  if (isSvg) {
    const sanitized = sanitizeSvgContent(params.buffer.toString('utf8'));
    inputBuf = Buffer.from(sanitized, 'utf8');
  }

  let meta: Metadata;
  try {
    meta = await sharp(inputBuf).metadata();
  } catch (err) {
    throw new AppError('INPUT_UNSUPPORTED', undefined, err);
  }

  if (!meta.width || !meta.height) {
    throw new AppError('INPUT_UNSUPPORTED');
  }

  const supportedFormats = new Set(['png', 'jpeg', 'webp', 'svg']);
  if (meta.format && !supportedFormats.has(meta.format)) {
    throw new AppError('INPUT_UNSUPPORTED');
  }

  mkdirSync(params.projectAssetsDir, { recursive: true });
  const warnings: string[] = [];

  // Normalize orientation, colorspace -> sRGB, and max long edge 3000px
  let pipeline = sharp(inputBuf, isSvg ? { density: 144 } : undefined)
    .rotate()
    .toColorspace('srgb');

  const rotatedLongEdge = Math.max(meta.width, meta.height);
  if (rotatedLongEdge < MIN_ALLOWED_EDGE_PX) {
    throw new AppError('INPUT_UNSUPPORTED');
  }
  if (rotatedLongEdge > MAX_LONG_EDGE_PX) {
    pipeline = pipeline.resize({
      width: MAX_LONG_EDGE_PX,
      height: MAX_LONG_EDGE_PX,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  const hasAlpha = Boolean(meta.hasAlpha) || isSvg;
  const resolvedKind = suggestImageKind(
    params.kind,
    meta.width,
    meta.height,
    hasAlpha,
    isSvg,
  );
  const usePng = hasAlpha || resolvedKind === 'logo' || resolvedKind === 'screenshot';

  const outFileName = `${params.assetId}.${usePng ? 'png' : 'jpg'}`;
  const outAbsPath = path.join(params.projectAssetsDir, outFileName);
  const outBuf = usePng
    ? await pipeline.png().toBuffer()
    : await pipeline.jpeg({ quality: 90 }).toBuffer();

  const outMeta = await sharp(outBuf).metadata();
  const finalW = outMeta.width ?? meta.width;
  const finalH = outMeta.height ?? meta.height;
  const finalLongEdge = Math.max(finalW, finalH);

  if (!isSvg && finalLongEdge < WARN_SMALL_EDGE_PX) {
    warnings.push(
      `Ảnh "${path.basename(params.originalName)}" hơi nhỏ (${finalW}×${finalH}px), có thể bị mờ khi phóng to.`,
    );
  }

  // Quality stats check for very dark or completely flat images
  try {
    const stats = await sharp(outBuf).stats();
    const meanLum =
      stats.channels.slice(0, 3).reduce((acc, c) => acc + c.mean, 0) /
      Math.max(1, Math.min(3, stats.channels.length));
    const maxStdev = Math.max(...stats.channels.slice(0, 3).map((c) => c.stdev));
    if (meanLum < 18 && maxStdev > 1) {
      warnings.push(`Ảnh "${path.basename(params.originalName)}" khá tối, hãy cân nhắc chọn ảnh sáng hơn.`);
    }
  } catch {
    // Stats best-effort
  }

  writeFileSync(outAbsPath, outBuf);
  const sha256 = createHash('sha256').update(outBuf).digest('hex');

  return {
    asset: {
      id: params.assetId,
      kind: resolvedKind,
      path: path.posix.join('assets', outFileName),
      width: finalW,
      height: finalH,
      hasAlpha: Boolean(outMeta.hasAlpha),
      source: params.source ?? 'user',
      ...(params.license ? { license: params.license } : {}),
    },
    sha256,
    warnings,
  };
}

export async function processImageFile(params: {
  filePath: string;
  projectAssetsDir: string;
  assetId: string;
  kind?: AssetRef['kind'];
}): Promise<ProcessedImageResult> {
  if (!existsSync(params.filePath)) {
    throw new AppError('INPUT_EMPTY', { path: params.filePath });
  }
  const st = statSync(params.filePath);
  if (st.size > MAX_IMAGE_BYTES) {
    throw new AppError('INPUT_TOO_LARGE', { max: '20 MB' });
  }
  const buffer = readFileSync(params.filePath);
  return processAndSaveImageBuffer({
    buffer,
    originalName: path.basename(params.filePath),
    projectAssetsDir: params.projectAssetsDir,
    assetId: params.assetId,
    kind: params.kind,
    source: 'user',
  });
}

export type AlphaMaskSegmenter = (params: {
  imagePath: string;
  width: number;
  height: number;
  modelsDir: string;
}) => Promise<Uint8Array>;

async function runBiRefNetSegmenter(params: {
  imagePath: string;
  width: number;
  height: number;
  modelsDir: string;
}): Promise<Uint8Array> {
  mkdirSync(params.modelsDir, { recursive: true });
  const transformers = await import('@huggingface/transformers');
  transformers.env.cacheDir = params.modelsDir;
  transformers.env.allowLocalModels = true;

  const model = await transformers.AutoModel.from_pretrained(BG_MODEL_ID, {
    dtype: 'fp32',
  });
  const processor = await transformers.AutoProcessor.from_pretrained(BG_MODEL_ID);
  const rawImage = await transformers.RawImage.fromURL(params.imagePath);
  const { pixel_values } = await processor(rawImage);
  const output = (await model({ input_image: pixel_values })) as {
    output_image?: Array<{ sigmoid: () => { mul: (n: number) => { to: (t: string) => unknown } } }>;
  };

  const tensor = output.output_image?.[0];
  if (!tensor) {
    throw new Error('Model returned empty segmentation tensor');
  }
  const maskRaw = await transformers.RawImage.fromTensor(
    tensor.sigmoid().mul(255).to('uint8') as never,
  );
  const resized = await maskRaw.resize(params.width, params.height);
  return new Uint8Array(resized.data);
}

export async function removeImageBackground(params: {
  projectDir: string;
  asset: AssetRef;
  modelsDir: string;
  confirmDownload: boolean;
  segmenter?: AlphaMaskSegmenter;
}): Promise<{
  asset?: AssetRef;
  needsDownloadConfirm?: boolean;
  modelId?: string;
  approxSizeMb?: number;
  warning?: string;
}> {
  if (!params.segmenter && !isBgModelCached(params.modelsDir) && !params.confirmDownload) {
    return {
      needsDownloadConfirm: true,
      modelId: BG_MODEL_ID,
      approxSizeMb: BG_MODEL_APPROX_MB,
    };
  }

  const srcAbsPath = resolveProjectPath(params.projectDir, params.asset.path);
  if (!existsSync(srcAbsPath)) {
    throw new AppError('INPUT_EMPTY', { assetId: params.asset.id });
  }

  try {
    const rgbRaw = await sharp(srcAbsPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height } = rgbRaw.info;
    const segmenter = params.segmenter ?? runBiRefNetSegmenter;
    const alphaMask = await segmenter({
      imagePath: srcAbsPath,
      width,
      height,
      modelsDir: params.modelsDir,
    });

    if (alphaMask.length !== width * height) {
      throw new Error(`Unexpected mask length ${alphaMask.length} != ${width * height}`);
    }

    // Feather mask edges ~1.5px for cleaner cutout
    const feathered = await sharp(Buffer.from(alphaMask), {
      raw: { width, height, channels: 1 },
    })
      .blur(1.2)
      .raw()
      .toBuffer();

    // Check transparent pixel ratio in [5%, 95%] per 14-INGESTION.md §5.4
    let transparentCount = 0;
    const totalPixels = width * height;
    const rgba = Buffer.from(rgbRaw.data);
    for (let i = 0; i < totalPixels; i++) {
      const a = feathered[i]!;
      rgba[i * 4 + 3] = a;
      if (a < 20) transparentCount++;
    }
    const transparentRatio = transparentCount / Math.max(1, totalPixels);

    if (transparentRatio < 0.05 || transparentRatio > 0.95) {
      return {
        asset: params.asset,
        warning:
          'Không tách được nền ảnh rõ ràng (tỉ lệ vùng trong suốt ngoài ngưỡng 5%–95%). Ảnh gốc sẽ được giữ lại.',
      };
    }

    const parsedPath = path.parse(params.asset.path);
    const outRelPath = path.posix.join(parsedPath.dir, `${parsedPath.name}-nobg.png`);
    const outAbsPath = resolveProjectPath(params.projectDir, outRelPath);

    // Preserve original file in assets/; write new cutout alongside it
    const backupOriginal = resolveProjectPath(
      params.projectDir,
      path.posix.join(parsedPath.dir, `${parsedPath.name}-orig${parsedPath.ext}`),
    );
    if (!existsSync(backupOriginal)) {
      copyFileSync(srcAbsPath, backupOriginal);
    }

    await sharp(rgba, { raw: { width, height, channels: 4 } }).png().toFile(outAbsPath);

    return {
      asset: {
        ...params.asset,
        id: `${params.asset.id}_nobg`,
        path: outRelPath,
        width,
        height,
        hasAlpha: true,
      },
    };
  } catch {
    return {
      asset: params.asset,
      warning: 'Không tách được nền ảnh. Ảnh gốc sẽ được dùng.',
    };
  }
}

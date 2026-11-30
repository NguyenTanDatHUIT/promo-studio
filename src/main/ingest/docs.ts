import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import * as cheerio from 'cheerio';
import mammoth from 'mammoth';
import { InvalidPDFException, PasswordException, PDFParse } from 'pdf-parse';
import {
  cleanExtractedText,
  extractDeterministicFactsAndOffer,
  wrapUntrustedContent,
  type ExtractedOffer,
  type FactItem,
} from './facts';
import { detectPii, type PiiFinding } from './pii';

export const MAX_PDF_BYTES = 30 * 1024 * 1024;
export const MAX_DOCX_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 100;
export const MAX_DOC_IMAGES = 6;
export const SCANNED_PDF_MIN_CHARS = 40;

export interface ExtractedDocImage {
  data: Buffer;
  extension: 'png' | 'jpg' | 'webp';
  width?: number;
  height?: number;
  savedPath?: string;
}

export interface IngestDocOptions {
  /** Optional directory where up to 6 largest embedded images will be written. */
  extractedImagesDir?: string;
}

export interface IngestDocResult {
  filePath: string;
  fileName: string;
  docType: 'pdf' | 'docx';
  pageCount?: number;
  isScannedPdf?: boolean;
  text: string;
  wrappedContent: string;
  facts: FactItem[];
  offer: ExtractedOffer;
  warnings: string[];
  piiFindings: PiiFinding[];
  embeddedImages: ExtractedDocImage[];
}

function extensionFromMime(contentType: string): 'png' | 'jpg' | 'webp' | null {
  const lower = contentType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  return null;
}

function htmlToStructuredText(html: string): string {
  const $ = cheerio.load(html);
  const lines: string[] = [];

  $('h1, h2, h3, h4, p, li, tr').each((_, el) => {
    const tag = el.tagName?.toLowerCase();
    // Skip nested paragraphs inside list items/table cells to prevent duplicate lines.
    if (tag === 'p' && $(el).parents('li, td, th').length > 0) return;

    const txt = cleanExtractedText($(el).text());
    if (!txt) return;

    if (tag === 'li') {
      lines.push(`- ${txt}`);
    } else {
      lines.push(txt);
    }
  });

  if (lines.length === 0) {
    return cleanExtractedText($.text());
  }
  return cleanExtractedText(lines.join('\n'));
}

async function extractPdf(buffer: Buffer, fileName: string): Promise<{
  text: string;
  pageCount: number;
  isScannedPdf: boolean;
  warnings: string[];
  images: ExtractedDocImage[];
}> {
  const parser = new PDFParse({
    data: buffer,
    isEvalSupported: false,
  });

  const warnings: string[] = [];
  const images: ExtractedDocImage[] = [];

  try {
    const textResult = await parser.getText({ first: MAX_PDF_PAGES });
    const pageCount = textResult.total;
    if (textResult.total > MAX_PDF_PAGES) {
      warnings.push(
        `Tài liệu "${fileName}" có ${textResult.total} trang; chỉ đọc ${MAX_PDF_PAGES} trang đầu theo giới hạn.`,
      );
    }

    const text = cleanExtractedText(textResult.text);
    const nonSpaceLen = text.replace(/\s+/g, '').length;
    const isScannedPdf = nonSpaceLen < SCANNED_PDF_MIN_CHARS;
    if (isScannedPdf) {
      warnings.push('Tài liệu là ảnh scan, chưa đọc được chữ');
    }

    try {
      const imageResult = await parser.getImage({
        first: MAX_PDF_PAGES,
        imageThreshold: 80,
        imageBuffer: true,
        imageDataUrl: false,
      });

      const candidates: Array<{ data: Buffer; width: number; height: number; area: number }> = [];
      for (const page of imageResult.pages) {
        for (const img of page.images) {
          if (!img.data || img.data.byteLength === 0) continue;
          candidates.push({
            data: Buffer.from(img.data),
            width: img.width,
            height: img.height,
            area: img.width * img.height,
          });
        }
      }

      candidates.sort((a, b) => b.area - a.area);
      for (const item of candidates.slice(0, MAX_DOC_IMAGES)) {
        images.push({
          data: item.data,
          extension: 'png',
          width: item.width,
          height: item.height,
        });
      }
    } catch {
      // Embedded image extraction is best-effort; never fail text ingestion on exotic image encodings.
    }

    return { text, pageCount, isScannedPdf, warnings, images };
  } catch (err) {
    if (
      err instanceof PasswordException ||
      err instanceof InvalidPDFException ||
      (err instanceof Error && /password|encrypt|invalid pdf/i.test(err.message))
    ) {
      throw new AppError('INPUT_UNSUPPORTED', { fileName, reason: 'encrypted_or_invalid' }, err);
    }
    throw new AppError('INPUT_UNSUPPORTED', { fileName }, err);
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

async function extractDocx(buffer: Buffer, fileName: string): Promise<{
  text: string;
  warnings: string[];
  images: ExtractedDocImage[];
}> {
  const capturedImages: Array<{ data: Buffer; extension: 'png' | 'jpg' | 'webp' }> = [];

  try {
    const res = await mammoth.convertToHtml(
      { buffer },
      {
        externalFileAccess: false,
        convertImage: mammoth.images.imgElement(async (image) => {
          const ext = extensionFromMime(image.contentType);
          if (ext) {
            const imgBuf = await image.readAsBuffer();
            if (imgBuf.byteLength > 0) {
              capturedImages.push({ data: imgBuf, extension: ext });
            }
          }
          return { src: '' };
        }),
      },
    );

    const text = htmlToStructuredText(res.value);
    capturedImages.sort((a, b) => b.data.byteLength - a.data.byteLength);
    const images: ExtractedDocImage[] = capturedImages.slice(0, MAX_DOC_IMAGES).map((img) => ({
      data: img.data,
      extension: img.extension,
    }));

    return {
      text,
      warnings: [],
      images,
    };
  } catch (err) {
    throw new AppError('INPUT_UNSUPPORTED', { fileName, reason: 'encrypted_or_invalid' }, err);
  }
}

function persistExtractedImages(
  images: ExtractedDocImage[],
  targetDir: string | undefined,
  baseName: string,
): void {
  if (!targetDir || images.length === 0) return;
  if (!existsSync(targetDir)) {
    mkdirSync(targetDir, { recursive: true });
  }
  const safeStem = baseName.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 40) || 'doc';
  images.forEach((img, idx) => {
    const outPath = path.join(targetDir, `${safeStem}-img-${idx + 1}.${img.extension}`);
    writeFileSync(outPath, img.data);
    img.savedPath = outPath;
  });
}

/**
 * Extracts text, headings/bullets, facts, offer data, PII warnings, and up to 6 largest
 * embedded images from local PDF (<= 30 MB, <= 100 pages) or DOCX (<= 20 MB) files.
 */
export async function ingestDocument(
  filePath: string,
  options: IngestDocOptions = {},
): Promise<IngestDocResult> {
  if (!existsSync(filePath)) {
    throw new AppError('INPUT_EMPTY', { filePath });
  }

  const stat = statSync(filePath);
  if (!stat.isFile() || stat.size === 0) {
    throw new AppError('INPUT_EMPTY', { filePath });
  }

  const ext = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);

  if (ext !== '.pdf' && ext !== '.docx') {
    throw new AppError('INPUT_UNSUPPORTED', { ext, fileName });
  }

  if (ext === '.pdf' && stat.size > MAX_PDF_BYTES) {
    throw new AppError('INPUT_TOO_LARGE', { max: '30 MB', fileName });
  }
  if (ext === '.docx' && stat.size > MAX_DOCX_BYTES) {
    throw new AppError('INPUT_TOO_LARGE', { max: '20 MB', fileName });
  }

  const buffer = readFileSync(filePath);
  const warnings: string[] = [];

  if (ext === '.pdf') {
    const pdf = await extractPdf(buffer, fileName);
    warnings.push(...pdf.warnings);
    persistExtractedImages(pdf.images, options.extractedImagesDir, path.parse(fileName).name);

    const factResult = extractDeterministicFactsAndOffer({
      text: pdf.text,
      source: 'document',
      sourceRef: fileName,
    });
    const pii = detectPii(pdf.text);
    warnings.push(...factResult.warnings, ...pii.warnings);
    if (!pdf.isScannedPdf && !factResult.offer.price) {
      warnings.push(`Không tìm thấy thông tin giá trong "${fileName}".`);
    }

    return {
      filePath,
      fileName,
      docType: 'pdf',
      pageCount: pdf.pageCount,
      isScannedPdf: pdf.isScannedPdf,
      text: pdf.text,
      wrappedContent: wrapUntrustedContent(pdf.text),
      facts: factResult.facts,
      offer: factResult.offer,
      warnings: Array.from(new Set(warnings)),
      piiFindings: pii.findings,
      embeddedImages: pdf.images,
    };
  }

  const docx = await extractDocx(buffer, fileName);
  if (!docx.text && docx.images.length === 0) {
    throw new AppError('INPUT_EMPTY', { fileName });
  }

  persistExtractedImages(docx.images, options.extractedImagesDir, path.parse(fileName).name);
  const factResult = extractDeterministicFactsAndOffer({
    text: docx.text,
    source: 'document',
    sourceRef: fileName,
  });
  const pii = detectPii(docx.text);
  warnings.push(...docx.warnings, ...factResult.warnings, ...pii.warnings);
  if (!factResult.offer.price) {
    warnings.push(`Không tìm thấy thông tin giá trong "${fileName}".`);
  }

  return {
    filePath,
    fileName,
    docType: 'docx',
    text: docx.text,
    wrappedContent: wrapUntrustedContent(docx.text),
    facts: factResult.facts,
    offer: factResult.offer,
    warnings: Array.from(new Set(warnings)),
    piiFindings: pii.findings,
    embeddedImages: docx.images,
  };
}

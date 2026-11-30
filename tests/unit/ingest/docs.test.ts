import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ingestDocument } from '../../../src/main/ingest/docs';

function buildMinimalPdf(textLines: string[]): Buffer {
  const escapedLines = textLines.map((l) =>
    l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'),
  );
  const ops =
    escapedLines.length > 0
      ? [
          'BT',
          '/F1 12 Tf',
          '50 750 Td',
          ...escapedLines.map((line, i) => (i === 0 ? `(${line}) Tj` : `0 -18 Td (${line}) Tj`)),
          'ET',
        ].join('\n')
      : '0.5 0.5 0.5 rg 50 700 200 50 re f';

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(ops, 'utf8')} >>\nstream\n${ops}\nendstream\nendobj\n`,
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'utf8');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'utf8');
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]!;
    for (let b = 0; b < 8; b++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = zlib.deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

// 1x1 PNG pixel for testing DOCX embedded image extraction.
const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X2sAAAAASUVORK5CYII=',
  'base64',
);

function buildMinimalDocx(): Buffer {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/product.png"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Máy sấy tóc Ionic Pro</w:t></w:r></w:p>
    <w:p><w:r><w:t>Công suất 1800W, giá ưu đãi 890.000đ, giảm 15% đến ngày 20/12/2026.</w:t></w:r></w:p>
    <w:p><w:r><w:t>Bảo hành 24 tháng chính hãng. Liên hệ nguyen@gmail.com.</w:t></w:r></w:p>
    <w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rImg1"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
  </w:body>
</w:document>`;

  return createZip([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'word/_rels/document.xml.rels', data: Buffer.from(docRels, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8') },
    { name: 'word/media/product.png', data: SAMPLE_PNG },
  ]);
}

describe('PDF and DOCX document ingestion', () => {
  const workDir = path.resolve(
    process.cwd(),
    'tmp',
    'docs-Nguyễn Văn A',
    'Tài liệu 1',
  );

  beforeEach(() => {
    rmSync(workDir, { recursive: true, force: true });
    mkdirSync(workDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(path.resolve(process.cwd(), 'tmp', 'docs-Nguyễn Văn A'), {
      recursive: true,
      force: true,
    });
  });

  it('extracts text and facts from a valid PDF in a Vietnamese folder path', async () => {
    const pdfPath = path.join(workDir, 'Sản phẩm mẫu.pdf');
    writeFileSync(
      pdfPath,
      buildMinimalPdf([
        'SmartFilter UV Pro 12L',
        'Special offer price $149, discount 20% off, warranty 24 months.',
      ]),
    );

    const res = await ingestDocument(pdfPath);
    expect(res.docType).toBe('pdf');
    expect(res.pageCount).toBe(1);
    expect(res.isScannedPdf).toBe(false);
    expect(res.text).toContain('SmartFilter UV Pro');
    expect(res.offer.price).toBe('$149');
    expect(res.offer.discount).toMatch(/discount 20%|20% off/i);
    expect(res.facts.length).toBeGreaterThan(0);
    expect(res.wrappedContent).toContain('<user_content>');
  });

  it('warns when PDF is scanned/image-only with no selectable text', async () => {
    const scannedPath = path.join(workDir, 'scan.pdf');
    writeFileSync(scannedPath, buildMinimalPdf([]));

    const res = await ingestDocument(scannedPath);
    expect(res.isScannedPdf).toBe(true);
    expect(res.warnings).toContain('Tài liệu là ảnh scan, chưa đọc được chữ');
  });

  it('extracts Vietnamese text, facts, PII warnings, and embedded images from DOCX', async () => {
    const docxPath = path.join(workDir, 'Giới thiệu.docx');
    const imgOutDir = path.join(workDir, 'extracted-images');
    writeFileSync(docxPath, buildMinimalDocx());

    const res = await ingestDocument(docxPath, { extractedImagesDir: imgOutDir });
    expect(res.docType).toBe('docx');
    expect(res.text).toContain('Máy sấy tóc Ionic Pro');
    expect(res.offer.price).toBe('890.000đ');
    expect(res.offer.discount).toMatch(/giảm 15%/i);
    expect(res.offer.validUntil).toBe('20/12/2026');
    expect(res.piiFindings.some((p) => p.kind === 'personal_email')).toBe(true);
    expect(res.embeddedImages).toHaveLength(1);
    expect(res.embeddedImages[0]?.savedPath).toBeTruthy();
    expect(existsSync(res.embeddedImages[0]!.savedPath!)).toBe(true);
  });

  it('rejects unsupported extensions and corrupted/encrypted files with INPUT_UNSUPPORTED', async () => {
    const txtPath = path.join(workDir, 'notes.txt');
    writeFileSync(txtPath, 'hello', 'utf8');
    await expect(ingestDocument(txtPath)).rejects.toMatchObject({ code: 'INPUT_UNSUPPORTED' });

    const corruptPdf = path.join(workDir, 'broken.pdf');
    writeFileSync(corruptPdf, 'not a pdf file at all', 'utf8');
    await expect(ingestDocument(corruptPdf)).rejects.toMatchObject({ code: 'INPUT_UNSUPPORTED' });
  });
});

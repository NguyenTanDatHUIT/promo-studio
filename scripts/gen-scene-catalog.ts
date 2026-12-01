import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SceneMeta } from '../scenes/_shared/schemaHelpers';
import { SceneTypeId } from '../src/shared/schemas/script-storyboard';

const SCENES_DIR = path.resolve(process.cwd(), 'scenes');
const OUTPUT_PATH = path.resolve(process.cwd(), 'knowledge', 'scene-catalog.md');

interface LoadedSceneEntry {
  meta: SceneMeta;
  readmeSummary: string;
}

function extractReadmeHint(readmeText: string): string {
  const lines = readmeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
  return lines[0]?.replace(/^[-*]\s*/, '') ?? '';
}

function formatSlotLimits(limits: Record<string, number>): string {
  const entries = Object.entries(limits);
  if (entries.length === 0) return '—';
  return entries.map(([k, v]) => `\`${k}\`: ${v}`).join(', ');
}

function formatProductSupportCell(meta: SceneMeta): string {
  const ps = meta.productSupport;
  if (!ps?.supportsProductImage) {
    return 'Không (asset riêng)';
  }
  const placements = ps.placements.map((p) => `\`${p}\``).join(', ');
  const def = ps.defaultPlacement ? ` (mặc định \`${ps.defaultPlacement}\`)` : '';
  return `Có: ${placements}${def}`;
}

function formatProductSupportDetail(meta: SceneMeta): string {
  const ps = meta.productSupport;
  if (!ps?.supportsProductImage) {
    return 'Không dùng `product-stage` chung (chỉ nhận asset riêng của cảnh nếu có).';
  }
  const propsStr = ps.props.map((p) => `\`${p}\``).join(', ');
  const placementsStr = ps.placements.map((p) => `\`${p}\``).join(', ');
  const defStr = ps.defaultPlacement ? `, mặc định \`${ps.defaultPlacement}\`` : '';
  const multiStr = ps.supportsMultiImage ? '; hỗ trợ nhiều ảnh chuyển mờ chéo (`productAssetIds`)' : '';
  const noteStr = ps.note ? ` — ${ps.note}` : '';
  return `Props: ${propsStr} | Placement: ${placementsStr}${defStr}${multiStr}${noteStr}`;
}

export async function generateSceneCatalogMarkdown(): Promise<string> {
  const entries: LoadedSceneEntry[] = [];

  for (const sceneId of SceneTypeId.options) {
    const dir = path.join(SCENES_DIR, sceneId);
    const schemaPath = path.join(dir, 'schema.ts');
    const readmePath = path.join(dir, 'README.md');
    if (!existsSync(schemaPath) || !existsSync(readmePath)) continue;

    const mod = (await import(pathToFileURL(schemaPath).href)) as {
      SCENE_META?: SceneMeta;
    };
    if (!mod.SCENE_META) {
      throw new Error(`Missing SCENE_META export in ${schemaPath}`);
    }

    const readmeText = readFileSync(readmePath, 'utf8');
    entries.push({
      meta: mod.SCENE_META,
      readmeSummary: extractReadmeHint(readmeText),
    });
  }

  const lines: string[] = [
    '# Scene Catalog (`knowledge/scene-catalog.md`)',
    '',
    '> Auto-generated from `scenes/*/schema.ts` and `scenes/*/README.md` by `scripts/gen-scene-catalog.ts`. Do not edit by hand.',
    '',
    `Total scenes: **${entries.length}**`,
    '',
    '## Shared Product Stage Props (`scenes/_shared/product-stage`)',
    '- `productAssetId`: ID ảnh sản phẩm chính (chuỗi).',
    '- `productAssetIds`: mảng 1–6 ID ảnh sản phẩm (tự chuyển mờ chéo theo thời lượng cảnh).',
    '- `productPlacement`: `\'hero\' | \'side\' | \'inset\' | \'backdrop\'` (vị trí và tỷ lệ khung ảnh sản phẩm).',
    '- `productFit`: `\'auto\' | \'cutout\' | \'photo\'` (`auto` tự nhận diện PNG nền trong suốt vs ảnh chụp có nền; ảnh `< 800px` dùng khung viền mềm và giới hạn phóng `<= 1.6x`).',
    '',
    '| ID | Tên | Khi nào dùng | Thời lượng (s) | Điều kiện dữ kiện | Ảnh sản phẩm | Giới hạn slot (graphemes) |',
    '|---|---|---|---:|---|---|---|',
  ];

  for (const { meta } of entries) {
    const required = meta.requiredFacts.length > 0 ? meta.requiredFacts.join(', ') : 'Không bắt buộc';
    lines.push(
      `| \`${meta.id}\` | ${meta.name} | ${meta.whenToUse} | ${meta.minSec}–${meta.maxSec}s | ${required} | ${formatProductSupportCell(meta)} | ${formatSlotLimits(meta.slotLimits)} |`,
    );
  }

  lines.push('');
  for (const { meta, readmeSummary } of entries) {
    lines.push(`## ${meta.id} (${meta.name})`);
    lines.push(`- **Mục đích:** ${meta.purpose}`);
    lines.push(`- **Khi nào dùng:** ${meta.whenToUse}`);
    lines.push(`- **Thời lượng:** ${meta.minSec}–${meta.maxSec}s`);
    lines.push(
      `- **Điều kiện dữ kiện:** ${meta.requiredFacts.length > 0 ? meta.requiredFacts.join(', ') : 'Không bắt buộc'}`,
    );
    lines.push(`- **Ảnh sản phẩm:** ${formatProductSupportDetail(meta)}`);
    lines.push(`- **Slots:** ${formatSlotLimits(meta.slotLimits)}`);
    if (readmeSummary) {
      lines.push(`- **Ghi chú:** ${readmeSummary}`);
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

async function main(): Promise<void> {
  const isCheck = process.argv.includes('--check');
  const markdown = await generateSceneCatalogMarkdown();

  if (isCheck) {
    if (!existsSync(OUTPUT_PATH)) {
      console.error(`Scene catalog missing at ${OUTPUT_PATH}. Run: npm run gen:scene-catalog`);
      process.exit(1);
    }
    const existing = readFileSync(OUTPUT_PATH, 'utf8').replace(/\r\n/g, '\n');
    const expected = markdown.replace(/\r\n/g, '\n');
    if (existing !== expected) {
      console.error('knowledge/scene-catalog.md is out of date. Run: npm run gen:scene-catalog');
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, checked: OUTPUT_PATH }));
    return;
  }

  mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, markdown, 'utf8');
  console.log(JSON.stringify({ ok: true, wrote: OUTPUT_PATH }));
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

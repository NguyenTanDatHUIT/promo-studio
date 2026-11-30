import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ERROR_CATALOG } from '../src/shared/errors';

type LocaleDict = Record<string, string>;

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

function main(): void {
  const root = process.cwd();
  const viPath = path.join(root, 'src', 'renderer', 'i18n', 'vi.json');
  const enPath = path.join(root, 'src', 'renderer', 'i18n', 'en.json');

  const vi = JSON.parse(readFileSync(viPath, 'utf8')) as LocaleDict;
  const en = JSON.parse(readFileSync(enPath, 'utf8')) as LocaleDict;

  const viKeys = Object.keys(vi);
  const enKeys = Object.keys(en);
  const viSet = new Set(viKeys);
  const enSet = new Set(enKeys);

  const errors: string[] = [];

  for (const k of viKeys) {
    if (!enSet.has(k)) {
      errors.push(`Missing key in en.json: ${k}`);
    }
    const v = vi[k];
    if (typeof v !== 'string' || v.trim().length === 0) {
      errors.push(`Empty/invalid string in vi.json: ${k}`);
    }
  }

  for (const k of enKeys) {
    if (!viSet.has(k)) {
      errors.push(`Missing key in vi.json: ${k}`);
    }
    const v = en[k];
    if (typeof v !== 'string' || v.trim().length === 0) {
      errors.push(`Empty/invalid string in en.json: ${k}`);
    }
  }

  for (const k of viKeys) {
    if (!enSet.has(k)) continue;
    const pVi = extractPlaceholders(vi[k]!);
    const pEn = extractPlaceholders(en[k]!);
    if (JSON.stringify(pVi) !== JSON.stringify(pEn)) {
      errors.push(`Placeholder mismatch for "${k}": vi=${pVi.join(',')} en=${pEn.join(',')}`);
    }
  }

  // Verify every ErrorCode from src/shared/errors.ts has an error.<camelCase> key
  for (const meta of Object.values(ERROR_CATALOG)) {
    if (!viSet.has(meta.i18nKey)) {
      errors.push(`Missing error i18n key in vi.json for ${meta.code}: ${meta.i18nKey}`);
    }
    if (!enSet.has(meta.i18nKey)) {
      errors.push(`Missing error i18n key in en.json for ${meta.code}: ${meta.i18nKey}`);
    }
  }

  // Scan renderer source for literal t('...') keys that do not exist
  const rendererDir = path.join(root, 'src', 'renderer');
  const sourceFiles = collectSourceFiles(rendererDir);
  const tCallRe = /\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g;
  for (const file of sourceFiles) {
    const content = readFileSync(file, 'utf8');
    let m: RegExpExecArray | null;
    while ((m = tCallRe.exec(content)) !== null) {
      const key = m[1]!;
      if (!viSet.has(key) || !enSet.has(key)) {
        errors.push(`Unknown i18n key t('${key}') in ${path.relative(root, file)}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error('check-i18n failed:\n' + errors.map((e) => `- ${e}`).join('\n'));
    process.exit(1);
  }

  console.log(JSON.stringify({ ok: true, keyCount: viKeys.length }, null, 2));
}

main();

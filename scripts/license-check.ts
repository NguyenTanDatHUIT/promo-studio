import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { init, type ModuleInfos } from 'license-checker-rseidelsohn';

const SINGLE_ALLOWLIST_PATTERNS = [
  /^MIT$/i,
  /^ISC$/i,
  /^BSD-2-Clause$/i,
  /^BSD-3-Clause$/i,
  /^Apache-2\.0$/i,
  /^0BSD$/i,
  /^Unlicense$/i,
  /^CC0-1\.0$/i,
  /^CC-BY-4\.0$/i,
  /^Zlib$/i,
  /^BlueOak-1\.0\.0$/i,
  /^Python-2\.0$/i,
  /^MIT\*$/i,
];

const DENYLIST_NAME_PATTERNS = [
  /^remotion$/i,
  /^@remotion\//i,
  /imgly/i,
  /background-removal/i,
  /bria-rmbg/i,
  /^gsap$/i,
];

const DENYLIST_LICENSE_PATTERNS = [
  /\bAGPL\b/i,
  /\bSSPL\b/i,
  /\bBUSL\b/i,
  /non-?commercial/i,
  /\bGPL(?:-[23]\.0)?(?:-only|-or-later)?\b/i,
];

function loadJsonMap<T>(fileName: string): Record<string, T> {
  const full = path.resolve(process.cwd(), fileName);
  if (!existsSync(full)) return {};
  return JSON.parse(readFileSync(full, 'utf8')) as Record<string, T>;
}

function isSingleAllowed(token: string): boolean {
  const trimmed = token.trim().replace(/^\(+|\)+$/g, '').trim();
  for (const deny of DENYLIST_LICENSE_PATTERNS) {
    if (deny.test(trimmed)) return false;
  }
  return SINGLE_ALLOWLIST_PATTERNS.some((re) => re.test(trimmed));
}

function isAllowedLicense(
  pkgKey: string,
  pkgName: string,
  rawLicense: string,
  allowLgpl: Record<string, { license: string; reason: string }>,
  manualMap: Record<string, { license: string; reason: string }>,
): { ok: boolean; effectiveLicense: string } {
  const manual = manualMap[pkgKey] ?? manualMap[pkgName];
  if (manual) {
    return { ok: isSingleAllowed(manual.license), effectiveLicense: manual.license };
  }

  const lgplAllowed = allowLgpl[pkgKey] ?? allowLgpl[pkgName];
  if (lgplAllowed && /\bLGPL/i.test(rawLicense)) {
    // Reject if GPL/AGPL/SSPL is also required (except LGPL itself)
    const withoutLgpl = rawLicense.replace(/\bLGPL[^\s)]*/gi, 'MIT');
    if (isAllowedExpression(withoutLgpl)) {
      return { ok: true, effectiveLicense: `${rawLicense} [allowed LGPL dynamic link]` };
    }
  }

  return { ok: isAllowedExpression(rawLicense), effectiveLicense: rawLicense };
}

function isAllowedExpression(expr: string): boolean {
  const clean = expr.trim().replace(/^\(+|\)+$/g, '').trim();
  // Dual-licensed (OR): allowed if at least one branch is cleanly allowlisted
  if (/\s+OR\s+/i.test(clean)) {
    const branches = clean.split(/\s+OR\s+/i);
    return branches.some((b) => isAllowedExpression(b));
  }
  // Conjunctive (AND): allowed only if EVERY branch is allowlisted
  if (/\s+AND\s+/i.test(clean)) {
    const parts = clean.split(/\s+AND\s+/i);
    return parts.every((p) => isSingleAllowed(p));
  }
  return isSingleAllowed(clean);
}

async function auditNpmProductionDeps(): Promise<
  Array<{ name: string; license: string; repository?: string }>
> {
  const allowLgpl = loadJsonMap<{ license: string; reason: string }>('licenses.allow-lgpl.json');
  const manualMap = loadJsonMap<{ license: string; reason: string }>('licenses.manual.json');

  const packages = await new Promise<ModuleInfos>((resolve, reject) => {
    init(
      {
        start: process.cwd(),
        production: true,
        excludePrivatePackages: true,
      },
      (err, result) => {
        if (err) reject(err);
        else resolve(result);
      },
    );
  });

  const violations: string[] = [];
  const entries: Array<{ name: string; license: string; repository?: string }> = [];

  for (const [pkgKey, info] of Object.entries(packages)) {
    const pkgName = pkgKey.replace(/@[^@]+$/, '');
    const rawLicense = Array.isArray(info.licenses)
      ? info.licenses.join(' OR ')
      : String(info.licenses ?? 'UNKNOWN');

    for (const denyName of DENYLIST_NAME_PATTERNS) {
      if (denyName.test(pkgName)) {
        violations.push(`Prohibited package in production tree: ${pkgKey}`);
      }
    }

    const check = isAllowedLicense(pkgKey, pkgName, rawLicense, allowLgpl, manualMap);
    if (!check.ok) {
      violations.push(`Disallowed/unverified license for ${pkgKey}: ${rawLicense}`);
    }

    entries.push({
      name: pkgKey,
      license: check.effectiveLicense,
      repository: info.repository,
    });
  }

  if (violations.length > 0) {
    throw new Error(`License check failed:\n- ${violations.join('\n- ')}`);
  }

  return entries;
}

function auditBundledFfmpeg(): { version: string; encoders: string[] } {
  const ffmpegPath = path.resolve(process.cwd(), 'resources', 'bin', 'ffmpeg', 'ffmpeg.exe');
  if (!existsSync(ffmpegPath)) {
    throw new Error(`Bundled FFmpeg not found at ${ffmpegPath}`);
  }

  const verOut = execFileSync(ffmpegPath, ['-version'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  if (/--enable-gpl\b/i.test(verOut) || /--enable-nonfree\b/i.test(verOut)) {
    throw new Error('Bundled FFmpeg was compiled with --enable-gpl or --enable-nonfree (PROHIBITED)');
  }

  const encOut = execFileSync(ffmpegPath, ['-encoders'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  if (/\blibx264\b|\blibx265\b/i.test(encOut)) {
    throw new Error('Bundled FFmpeg exposes GPL libx264/libx265 (PROHIBITED)');
  }

  const hasOpenH264 = /\blibopenh264\b/i.test(encOut);
  const hasAac = /\baac\b/i.test(encOut);
  if (!hasOpenH264 || !hasAac) {
    throw new Error(
      `Bundled FFmpeg missing required LGPL/BSD encoders: libopenh264=${hasOpenH264}, aac=${hasAac}`,
    );
  }

  const firstLine = verOut.split(/\r?\n/)[0] ?? 'ffmpeg';
  return { version: firstLine.trim(), encoders: ['libopenh264', 'h264_mf', 'aac'] };
}

function auditAttributionAndFonts(): void {
  const attrPath = path.resolve(process.cwd(), 'assets', 'ATTRIBUTION.md');
  const oflPath = path.resolve(process.cwd(), 'assets', 'fonts', 'be-vietnam-pro', 'OFL.txt');
  const ffmpegLicPath = path.resolve(process.cwd(), 'resources', 'bin', 'ffmpeg', 'LICENSE.txt');

  if (!existsSync(attrPath)) throw new Error('Missing assets/ATTRIBUTION.md');
  if (!existsSync(oflPath)) throw new Error('Missing OFL.txt for bundled Be Vietnam Pro font');
  if (!existsSync(ffmpegLicPath)) throw new Error('Missing LICENSE.txt for bundled LGPL FFmpeg');

  const attr = readFileSync(attrPath, 'utf8');
  if (!attr.includes('Be Vietnam Pro') || !attr.includes('LGPL') || !attr.includes('Chromium Headless Shell')) {
    throw new Error('assets/ATTRIBUTION.md is incomplete');
  }
}

async function main(): Promise<void> {
  const npmDeps = await auditNpmProductionDeps();
  const ffmpegAudit = auditBundledFfmpeg();
  auditAttributionAndFonts();

  const outTxt = [
    'PROMO VIDEO STUDIO — THIRD PARTY LICENSES',
    '',
    '== NPM Production Dependencies ==',
    ...npmDeps.map((d) => `- ${d.name}: ${d.license}${d.repository ? ` (${d.repository})` : ''}`),
    '',
    '== Bundled Fonts, Icons, SFX, Models & External Binaries ==',
    '- Bundled Vietnamese Fonts (Be Vietnam Pro, Inter, Montserrat, Lexend, Nunito, Noto Sans): SIL Open Font License 1.1 (assets/fonts/*/OFL.txt)',
    '- Bundled SVG Icons (lucide-static): ISC License (assets/icons/LICENSE)',
    '- Bundled Sound Effects (pop.wav, whoosh.wav): Project-owned synthesized PCM (scripts/generateSfx.ts)',
    `- FFmpeg / FFprobe (${ffmpegAudit.version}): LGPL v2.1+/v3 shared build, no GPL/x264 (resources/bin/ffmpeg/LICENSE.txt)`,
    '- Chromium Headless Shell: BSD-3-Clause (resources/bin/playwright-browsers/)',
    '- Background Removal Model (onnx-community/BiRefNet-ONNX, downloaded on user consent): MIT',
    '',
  ].join('\n');

  const licOutPath = path.resolve(process.cwd(), 'THIRD_PARTY_LICENSES');
  if (!existsSync(licOutPath) || readFileSync(licOutPath, 'utf8') !== outTxt) {
    writeFileSync(licOutPath, outTxt, 'utf8');
  }

  const pkgJson = JSON.parse(readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  for (const dep of [...Object.keys(pkgJson.dependencies ?? {}), ...Object.keys(pkgJson.devDependencies ?? {})]) {
    if (/remotion/i.test(dep)) {
      throw new Error(`Prohibited dependency in package.json: ${dep}`);
    }
  }

  console.log(JSON.stringify({ ok: true, npmCount: npmDeps.length, ffmpeg: ffmpegAudit.version }, null, 2));
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});

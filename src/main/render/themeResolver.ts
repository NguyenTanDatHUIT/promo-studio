import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { BrandKit } from '../../shared/schemas/common';
import { adjustColorForContrast, contrastRatio, pickOnPrimaryColor } from '../ingest/brandKit';

const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const VideoThemeSchema = z.object({
  id: z.string().min(1),
  name: z.object({
    vi: z.string().min(1),
    en: z.string().min(1),
  }),
  vars: z.object({
    '--c-bg': HexColorSchema,
    '--c-bg-2': HexColorSchema,
    '--c-surface': HexColorSchema,
    '--c-text': HexColorSchema,
    '--c-muted': HexColorSchema,
    '--c-primary': HexColorSchema,
    '--c-secondary': HexColorSchema,
    '--c-accent': HexColorSchema,
    '--c-on-primary': HexColorSchema,
    '--c-danger': HexColorSchema,
    '--f-heading': z.string().min(1),
    '--f-body': z.string().min(1),
    '--fw-heading': z.string().min(1),
    '--fw-body': z.string().min(1),
    '--radius': z.string().min(1),
    '--shadow': z.string().min(1),
    '--ease': z.string().min(1),
    '--dur-in': z.string().min(1),
    '--dur-out': z.string().min(1),
  }),
  caption: z.object({
    style: z.string(),
    fontSize9x16: z.number().positive(),
    fontSize16x9: z.number().positive(),
    highlight: z.string(),
  }),
  transitions: z.array(z.enum(['cut', 'fade', 'slide', 'zoom', 'wipe'])).min(1),
  music: z.object({
    mood: z.string(),
    bpm: z.tuple([z.number(), z.number()]),
  }),
  toneHint: z.array(z.string()),
});
export type VideoTheme = z.infer<typeof VideoThemeSchema>;

export function getThemesDir(): string {
  if (
    process.resourcesPath &&
    !process.resourcesPath.includes(`${path.sep}node_modules${path.sep}electron${path.sep}`) &&
    existsSync(path.join(process.resourcesPath, 'themes'))
  ) {
    return path.join(process.resourcesPath, 'themes');
  }
  return path.resolve(process.cwd(), 'themes');
}

export function loadAllThemes(themesDir = getThemesDir()): VideoTheme[] {
  const files = readdirSync(themesDir).filter((f) => f.endsWith('.json')).sort();
  return files.map((f) => {
    const raw = JSON.parse(readFileSync(path.join(themesDir, f), 'utf8')) as unknown;
    return VideoThemeSchema.parse(raw);
  });
}

export function listAvailableThemeIds(themesDir = getThemesDir()): string[] {
  if (!existsSync(themesDir)) return [];
  return loadAllThemes(themesDir).map((t) => t.id);
}

export function loadThemeById(
  themeId: string,
  themesDir = getThemesDir(),
  onWarn?: (message: string) => void,
): VideoTheme {
  const target = path.join(themesDir, `${themeId}.json`);
  if (existsSync(target)) {
    return VideoThemeSchema.parse(JSON.parse(readFileSync(target, 'utf8')));
  }
  const fallback = path.join(themesDir, 'clean-blue.json');
  if (existsSync(fallback)) {
    const warning = `Unknown themeId "${themeId}" in ${themesDir}; falling back to "clean-blue".`;
    console.warn(`[themeResolver] ${warning}`);
    onWarn?.(warning);
    return VideoThemeSchema.parse(JSON.parse(readFileSync(fallback, 'utf8')));
  }
  throw new Error(`Theme not found: ${themeId}`);
}

export function resolveThemeWithBrand(
  theme: VideoTheme,
  brand?: BrandKit,
): { vars: VideoTheme['vars']; warnings: string[] } {
  const vars = { ...theme.vars };
  const warnings: string[] = [];
  if (!brand) {
    return { vars, warnings };
  }

  // Never flip theme --c-bg between light and dark; adjust brand colors against theme --c-bg
  const bg = vars['--c-bg'];
  const primaryRes = adjustColorForContrast(brand.primary, bg, 4.5);
  vars['--c-primary'] = primaryRes.hex;
  if (primaryRes.adjusted) {
    warnings.push(
      `Brand primary ${brand.primary} adjusted to ${primaryRes.hex} for WCAG AA contrast on ${bg}.`,
    );
  }

  // Ensure --c-on-primary achieves >= 4.5:1 on resolved --c-primary
  if (contrastRatio(vars['--c-on-primary'], vars['--c-primary']) < 4.5) {
    vars['--c-on-primary'] = pickOnPrimaryColor(vars['--c-primary']);
  }

  if (brand.secondary) {
    const secRes = adjustColorForContrast(brand.secondary, bg, 3.0);
    vars['--c-secondary'] = secRes.hex;
    if (secRes.adjusted) {
      warnings.push(
        `Brand secondary ${brand.secondary} adjusted to ${secRes.hex} for contrast on ${bg}.`,
      );
    }
  }

  if (brand.accent) {
    const accRes = adjustColorForContrast(brand.accent, bg, 3.0);
    vars['--c-accent'] = accRes.hex;
    if (accRes.adjusted) {
      warnings.push(
        `Brand accent ${brand.accent} adjusted to ${accRes.hex} for contrast on ${bg}.`,
      );
    }
  }

  return { vars, warnings };
}

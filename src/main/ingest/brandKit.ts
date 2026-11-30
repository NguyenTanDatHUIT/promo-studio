import { existsSync } from 'node:fs';
import { Vibrant } from 'node-vibrant/node';
import type { BrandKit } from '../../shared/schemas/common';

const DEFAULT_PRIMARY = '#2563EB';
const DEFAULT_SECONDARY = '#0EA5E9';
const DEFAULT_ACCENT = '#F59E0B';
const DEFAULT_THEME_BG = '#0B1021';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h, s, l };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = [r, g, b].map((c) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickOnPrimaryColor(primaryHex: string): string {
  const whiteRatio = contrastRatio('#FFFFFF', primaryHex);
  const darkRatio = contrastRatio('#0F172A', primaryHex);
  return whiteRatio >= darkRatio ? '#FFFFFF' : '#0F172A';
}

export function adjustColorForContrast(
  fgHex: string,
  bgHex: string,
  minRatio = 4.5,
): { hex: string; adjusted: boolean } {
  if (contrastRatio(fgHex, bgHex) >= minRatio) {
    return { hex: fgHex.toUpperCase(), adjusted: false };
  }

  const bgLum = relativeLuminance(bgHex);
  const moveLighter = bgLum < 0.5;
  const hsl = rgbToHsl(hexToRgb(fgHex));

  let bestHex = fgHex.toUpperCase();
  for (let step = 1; step <= 45; step++) {
    const delta = step * 0.02;
    const candidateL = moveLighter ? Math.min(0.96, hsl.l + delta) : Math.max(0.06, hsl.l - delta);
    const candidateHex = rgbToHex(hslToRgb({ h: hsl.h, s: hsl.s, l: candidateL }));
    bestHex = candidateHex;
    if (contrastRatio(candidateHex, bgHex) >= minRatio) {
      return { hex: candidateHex, adjusted: true };
    }
  }
  return { hex: bestHex, adjusted: true };
}

function isNeutralSwatch(hex: string): boolean {
  const hsl = rgbToHsl(hexToRgb(hex));
  return hsl.l > 0.9 || hsl.l < 0.08 || hsl.s < 0.14;
}

export async function extractBrandKit(params: {
  logoPath?: string;
  logoAssetId?: string;
  themeBackgroundHex?: string;
  overrideColors?: Partial<BrandKit>;
  fallbackColors?: string[];
}): Promise<{ brand: BrandKit; warnings: string[]; adjusted: boolean }> {
  const bgHex = params.themeBackgroundHex ?? DEFAULT_THEME_BG;
  const warnings: string[] = [];

  let candidates: string[] = [];
  if (params.logoPath && existsSync(params.logoPath)) {
    try {
      const palette = await Vibrant.from(params.logoPath).getPalette();
      const ordered = [
        palette.Vibrant,
        palette.DarkVibrant,
        palette.LightVibrant,
        palette.Muted,
        palette.DarkMuted,
        palette.LightMuted,
      ];
      for (const sw of ordered) {
        if (sw) candidates.push(sw.hex.toUpperCase());
      }
    } catch {
      warnings.push('Không rút được bảng màu từ logo; dùng màu mặc định của giao diện.');
    }
  }

  if (candidates.length === 0 && params.fallbackColors?.length) {
    candidates = params.fallbackColors.map((c) => c.toUpperCase());
  }

  const chromatic = candidates.filter((c) => !isNeutralSwatch(c));
  const rawPrimary =
    params.overrideColors?.primary ?? chromatic[0] ?? candidates[0] ?? DEFAULT_PRIMARY;
  const rawSecondary =
    params.overrideColors?.secondary ?? chromatic[1] ?? candidates[1] ?? DEFAULT_SECONDARY;
  const rawAccent =
    params.overrideColors?.accent ?? chromatic[2] ?? DEFAULT_ACCENT;

  const primaryCheck = adjustColorForContrast(rawPrimary, bgHex, 4.5);
  if (primaryCheck.adjusted) {
    warnings.push(
      `Màu chính ${rawPrimary} có độ tương phản thấp trên nền hiện tại; đã tự điều chỉnh thành ${primaryCheck.hex} để đạt chuẩn WCAG AA.`,
    );
  }

  const secondaryCheck = adjustColorForContrast(rawSecondary, bgHex, 3.0);
  const accentCheck = adjustColorForContrast(rawAccent, bgHex, 3.0);

  return {
    brand: {
      primary: primaryCheck.hex,
      secondary: secondaryCheck.hex,
      accent: accentCheck.hex,
      ...(params.overrideColors?.background ? { background: params.overrideColors.background } : {}),
      ...(params.logoAssetId ? { logoAssetId: params.logoAssetId } : {}),
    },
    warnings,
    adjusted: primaryCheck.adjusted || secondaryCheck.adjusted || accentCheck.adjusted,
  };
}

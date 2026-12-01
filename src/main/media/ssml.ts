import type { SpeechTag } from '@shared/schemas';

export interface ValidatedSpeechTags {
  pausesMs: number[];
  emphases: Array<{ word: string; level: 'moderate' | 'strong' }>;
  rateValue: 'slow' | 'normal' | 'fast';
  droppedWarnings: string[];
}

export interface EdgeSsmlOptions {
  text: string;
  voice: string;
  lang: 'vi' | 'en';
  rate: number;
  tags?: readonly SpeechTag[];
}

export interface VieNeuChunk {
  text: string;
  rate: number;
  pauseAfterMs: number;
}

export function escapeXmlForSsml(input: string): string {
  let cleaned = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if ((code >= 0x00 && code <= 0x08) || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f)) {
      cleaned += ' ';
    } else {
      cleaned += input[i];
    }
  }
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function clampRateFactor(rate: number, min = 0.85, max = 1.15): number {
  if (!Number.isFinite(rate)) return 1.0;
  return Math.min(max, Math.max(min, rate));
}

export function formatEdgeRatePercent(rate: number): string {
  const clamped = clampRateFactor(rate, 0.5, 2.0);
  const pct = Math.round((clamped - 1) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

/**
 * Validates neutral SpeechTags, keeping at most safe bounds and discarding invalid tags.
 */
export function sanitizeSpeechTags(rawTags: readonly unknown[] = []): ValidatedSpeechTags {
  const pausesMs: number[] = [];
  const emphases: Array<{ word: string; level: 'moderate' | 'strong' }> = [];
  let rateValue: 'slow' | 'normal' | 'fast' = 'normal';
  const droppedWarnings: string[] = [];

  for (const item of rawTags) {
    if (!item || typeof item !== 'object') {
      droppedWarnings.push('Dropped invalid non-object speech tag');
      continue;
    }
    const tag = item as Record<string, unknown>;
    if (tag.t === 'pause') {
      const ms = Number(tag.ms);
      if (Number.isFinite(ms) && ms >= 100 && ms <= 1500) {
        pausesMs.push(Math.round(ms));
      } else {
        droppedWarnings.push(`Dropped out-of-range pause tag (${String(tag.ms)})`);
      }
    } else if (tag.t === 'emphasis') {
      const word = typeof tag.word === 'string' ? tag.word.trim() : '';
      const level = tag.level === 'strong' ? 'strong' : tag.level === 'moderate' || tag.level === undefined ? 'moderate' : null;
      if (word && level) {
        emphases.push({ word, level });
      } else {
        droppedWarnings.push('Dropped invalid emphasis tag');
      }
    } else if (tag.t === 'rate') {
      if (tag.value === 'slow' || tag.value === 'normal' || tag.value === 'fast') {
        rateValue = tag.value;
      } else {
        droppedWarnings.push(`Dropped invalid rate tag (${String(tag.value)})`);
      }
    } else {
      droppedWarnings.push(`Dropped unsupported speech tag (${String(tag.t)})`);
    }
  }

  return { pausesMs, emphases, rateValue, droppedWarnings };
}

export function effectiveRateMultiplier(baseRate: number, rateTag: 'slow' | 'normal' | 'fast'): number {
  const tagDelta = rateTag === 'slow' ? 0.85 : rateTag === 'fast' ? 1.12 : 1.0;
  // Keep total rate within 0.85..1.15 relative to baseRate (and within 0.72..1.35 absolute).
  return clampRateFactor(baseRate * clampRateFactor(tagDelta, 0.85, 1.15), 0.72, 1.35);
}

/**
 * Maps neutral speech tags into XML-escaped Edge Neural SSML.
 */
export function buildEdgeSsml(opts: EdgeSsmlOptions): string {
  const validated = sanitizeSpeechTags(opts.tags ?? []);
  const xmlLang = opts.lang === 'vi' ? 'vi-VN' : 'en-US';
  const combinedRate = effectiveRateMultiplier(opts.rate, validated.rateValue);
  const ratePct = formatEdgeRatePercent(combinedRate);

  let body = escapeXmlForSsml(opts.text.trim());

  // Apply up to 2 emphasis wraps per sentence safely after XML escaping.
  for (const emp of validated.emphases.slice(0, 2)) {
    const escapedTarget = escapeXmlForSsml(emp.word);
    if (!escapedTarget) continue;
    const regexEscaped = escapedTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![\\p{L}\\d])${regexEscaped}(?![\\p{L}\\d])`, 'iu');
    body = body.replace(re, (matched) =>
      emp.level === 'strong'
        ? `<prosody rate="-12%" pitch="+12%" volume="+3dB">${matched}</prosody>`
        : `<emphasis level="moderate">${matched}</emphasis>`,
    );
  }

  // Insert explicit <break> before sentence-ending punctuation or at sentence midpoint/tail.
  for (const ms of validated.pausesMs.slice(0, 3)) {
    const breakTag = `<break time="${ms}ms"/>`;
    if (body.includes(',')) {
      body = body.replace(/,(?!\s*<break)/, `,${breakTag}`);
    } else {
      body = `${body}${breakTag}`;
    }
  }

  return `<speak version="1.0" xml:lang="${xmlLang}"><voice name="${escapeXmlForSsml(opts.voice)}"><prosody rate="${ratePct}">${body}</prosody></voice></speak>`;
}

/**
 * Splits text into plain-text segments for VieNeu-TTS (which lacks SSML),
 * preserving pause durations and rate adjustments.
 */
export function buildVieNeuSegments(params: {
  text: string;
  rate: number;
  tags?: readonly SpeechTag[];
}): { chunks: VieNeuChunk[]; warnings: string[] } {
  const validated = sanitizeSpeechTags(params.tags ?? []);
  const warnings = [...validated.droppedWarnings];
  const baseRate = effectiveRateMultiplier(params.rate, validated.rateValue);

  if (validated.emphases.length > 0) {
    warnings.push('VieNeu: emphasis tags converted to rate emphasis');
  }

  const trimmed = params.text.trim();
  if (!trimmed) {
    return { chunks: [], warnings };
  }

  if (validated.pausesMs.length === 0) {
    return {
      chunks: [{ text: trimmed, rate: baseRate, pauseAfterMs: 0 }],
      warnings,
    };
  }

  // Split at commas/clauses matching pauses when possible.
  const clauseParts = trimmed.split(/(?<=[,;:.!?])\s+/).filter(Boolean);
  if (clauseParts.length <= 1) {
    return {
      chunks: [
        {
          text: trimmed,
          rate: baseRate,
          pauseAfterMs: validated.pausesMs[0] ?? 0,
        },
      ],
      warnings,
    };
  }

  const chunks: VieNeuChunk[] = clauseParts.map((part, idx) => ({
    text: part,
    rate: baseRate,
    pauseAfterMs: idx < validated.pausesMs.length ? validated.pausesMs[idx]! : 0,
  }));

  return { chunks, warnings };
}

/**
 * Formats text and settings for ElevenLabs `/with-timestamps` synthesis.
 */
export function buildElevenLabsTextAndParams(params: {
  text: string;
  rate: number;
  tags?: readonly SpeechTag[];
}): { text: string; speed: number; stability: number } {
  const validated = sanitizeSpeechTags(params.tags ?? []);
  const speed = clampRateFactor(effectiveRateMultiplier(params.rate, validated.rateValue), 0.7, 1.2);
  let outText = params.text.trim();

  for (const ms of validated.pausesMs.slice(0, 3)) {
    const breakTag = ` <break time="${(ms / 1000).toFixed(2)}s"/> `;
    if (outText.includes(',')) {
      outText = outText.replace(/,/, `,${breakTag}`);
    } else {
      outText = `${outText}${breakTag}`;
    }
  }

  const stability = validated.emphases.length > 0 ? 0.36 : 0.48;
  return { text: outText.replace(/\s+/g, ' ').trim(), speed, stability };
}

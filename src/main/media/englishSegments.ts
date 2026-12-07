import {
  normalizeVi,
  type NormalizeTraceItem,
  type NormalizeViContext,
  type UnresolvedTerm,
} from './normalizeVi';

export interface SpokenSegment {
  lang: 'vi' | 'en';
  text: string;
}

export interface SegmentViWithEnglishResult {
  spokenText: string;
  displayTokens: string[];
  spokenWordCounts: number[];
  unresolved: UnresolvedTerm[];
  trace: NormalizeTraceItem[];
  segments: SpokenSegment[];
  autoEnglishTerms: string[];
}

const TOKEN_PUNCT_RE = /^([("'[{<“‘«–—]*)(.*?)([)"'\]}>”’».,!?;:…–—]*)$/;

/**
 * Runs deterministic Vietnamese normalization first (numbers, currency, dates, units,
 * built-in dictionary entries, and user/project overrides), then splits any remaining
 * unknown English words (not ALL-CAPS guessed acronyms) into ordered `vi` / `en` segments.
 */
export function segmentViWithEnglish(
  text: string,
  ctx: NormalizeViContext = {},
): SegmentViWithEnglishResult {
  const norm = normalizeVi(text, ctx);

  const autoEnglishTerms: string[] = [];
  const unknownWordSet = new Set<string>();
  const unknownWordLowerSet = new Set<string>();
  for (const item of norm.unresolved) {
    if (item.kind !== 'unknown_word') continue;
    if (!unknownWordSet.has(item.term)) {
      unknownWordSet.add(item.term);
      unknownWordLowerSet.add(item.term.toLowerCase());
      autoEnglishTerms.push(item.term);
    }
  }

  const trimmedSpoken = norm.spokenText.trim();
  if (!trimmedSpoken) {
    return {
      ...norm,
      segments: [],
      autoEnglishTerms,
    };
  }

  if (unknownWordSet.size === 0) {
    return {
      ...norm,
      segments: [{ lang: 'vi', text: trimmedSpoken }],
      autoEnglishTerms: [],
    };
  }

  const tokens = trimmedSpoken.split(/\s+/).filter(Boolean);
  const segments: SpokenSegment[] = [];

  for (const tok of tokens) {
    const match = TOKEN_PUNCT_RE.exec(tok);
    const core = match?.[2] ?? tok;
    const prev = segments[segments.length - 1];

    // Keep standalone punctuation attached to the preceding segment instead of creating noise clips.
    const isEnglishWord =
      Boolean(core) &&
      (unknownWordSet.has(core) || unknownWordLowerSet.has(core.toLowerCase()));
    const lang: 'vi' | 'en' = !core
      ? (prev?.lang ?? 'vi')
      : isEnglishWord
        ? 'en'
        : 'vi';

    if (prev && prev.lang === lang) {
      prev.text = `${prev.text} ${tok}`;
    } else {
      segments.push({ lang, text: tok });
    }
  }

  return {
    ...norm,
    segments,
    autoEnglishTerms,
  };
}

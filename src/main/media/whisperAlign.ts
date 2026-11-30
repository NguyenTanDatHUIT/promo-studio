import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '@shared/errors';
import type { WordTiming } from '../render/RenderEngine';

export interface AlignedWordTiming extends WordTiming {
  approx?: boolean;
}

export interface WhisperCliOptions {
  whisperBinPath?: string;
  modelPath?: string;
  audioPath: string;
  lang: 'vi' | 'en';
}

function normalizeWordForMatch(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Character-weighted even distribution fallback (`approx: true`).
 */
export function evenWordTimingsFallback(
  displayTokens: readonly string[],
  durationMs: number,
): AlignedWordTiming[] {
  if (displayTokens.length === 0) return [];
  const safeDuration = Math.max(400, Math.round(durationMs));
  const weights = displayTokens.map((t) => Math.max(1, t.replace(/\s+/g, '').length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursorMs = 0;
  return displayTokens.map((word, idx) => {
    const share = (weights[idx]! / totalWeight) * safeDuration;
    const startMs = Math.round(cursorMs);
    cursorMs += share;
    const endMs =
      idx === displayTokens.length - 1
        ? safeDuration
        : Math.max(startMs + 30, Math.round(cursorMs - 10));
    return {
      word,
      startMs,
      endMs: Math.min(safeDuration, endMs),
      approx: true,
    };
  });
}

/**
 * Maps spoken-text word boundaries back onto original display tokens using `spokenWordCounts`
 * (e.g., "ây" + "ai" -> single display token "AI").
 */
export function alignSpokenBoundariesToDisplay(
  displayTokens: readonly string[],
  spokenWordCounts: readonly number[],
  spokenBoundaries: readonly WordTiming[],
  durationMs: number,
  approx = false,
): AlignedWordTiming[] {
  if (displayTokens.length === 0) return [];
  if (spokenBoundaries.length === 0) {
    return evenWordTimingsFallback(displayTokens, durationMs);
  }

  const safeDuration = Math.max(400, Math.round(durationMs));
  const counts =
    spokenWordCounts.length === displayTokens.length
      ? spokenWordCounts
      : displayTokens.map(() => 1);
  const totalExpected = Math.max(1, counts.reduce((a, b) => a + b, 0));
  const actualCount = spokenBoundaries.length;
  const ratio = actualCount / totalExpected;

  const mapped: AlignedWordTiming[] = [];
  let cursor = 0;

  for (let i = 0; i < displayTokens.length; i++) {
    const weight = Math.max(1, counts[i] ?? 1);
    const startIdx = Math.min(actualCount - 1, Math.floor(cursor * ratio));
    cursor += weight;
    const endIdxExclusive =
      i === displayTokens.length - 1
        ? actualCount
        : Math.max(startIdx + 1, Math.min(actualCount, Math.round(cursor * ratio)));
    const endIdx = Math.max(startIdx, Math.min(actualCount - 1, endIdxExclusive - 1));

    const first = spokenBoundaries[startIdx]!;
    const last = spokenBoundaries[endIdx]!;
    const prevEnd = i > 0 ? mapped[i - 1]!.endMs : 0;

    const startMs = Math.min(safeDuration, Math.max(prevEnd, Math.round(first.startMs)));
    const endMs = Math.min(safeDuration, Math.max(startMs + 30, Math.round(last.endMs)));

    mapped.push({
      word: displayTokens[i]!,
      startMs,
      endMs,
      ...(approx ? { approx: true } : {}),
    });
  }

  return mapped;
}

/**
 * Aligns recognized ASR words against expected `spokenText` words using Needleman-Wunsch DP
 * on accent-stripped lowercase tokens, then interpolates any unmatched expected tokens.
 */
export function alignAsrWordsToSpoken(
  spokenText: string,
  asrWords: readonly WordTiming[],
  durationMs: number,
): { boundaries: WordTiming[]; confidence: number } {
  const expectedWords = spokenText.trim().split(/\s+/).filter(Boolean);
  if (expectedWords.length === 0) {
    return { boundaries: [], confidence: 0 };
  }
  if (asrWords.length === 0) {
    return {
      boundaries: evenWordTimingsFallback(expectedWords, durationMs),
      confidence: 0,
    };
  }

  const n = expectedWords.length;
  const m = asrWords.length;
  const expNorm = expectedWords.map(normalizeWordForMatch);
  const asrNorm = asrWords.map((w) => normalizeWordForMatch(w.word));

  const dp: number[][] = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(0));
  const gapPenalty = -1;

  for (let i = 1; i <= n; i++) dp[i]![0] = i * gapPenalty;
  for (let j = 1; j <= m; j++) dp[0]![j] = j * gapPenalty;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const matchScore = expNorm[i - 1] && expNorm[i - 1] === asrNorm[j - 1] ? 2 : -1;
      const diag = dp[i - 1]![j - 1]! + matchScore;
      const up = dp[i - 1]![j]! + gapPenalty;
      const left = dp[i]![j - 1]! + gapPenalty;
      dp[i]![j] = Math.max(diag, up, left);
    }
  }

  // Backtrack matched pairs expectedIdx -> asrWord
  const matched = new Array<WordTiming | null>(n).fill(null);
  let i = n;
  let j = m;
  let exactHits = 0;

  while (i > 0 && j > 0) {
    const score = dp[i]![j]!;
    const isExact = Boolean(expNorm[i - 1] && expNorm[i - 1] === asrNorm[j - 1]);
    const matchCost = isExact ? 2 : -1;
    if (score === dp[i - 1]![j - 1]! + matchCost) {
      matched[i - 1] = asrWords[j - 1]!;
      if (isExact) exactHits++;
      i--;
      j--;
    } else if (score === dp[i - 1]![j]! + gapPenalty) {
      i--;
    } else {
      j--;
    }
  }

  const safeDuration = Math.max(400, Math.round(durationMs));
  const filled: WordTiming[] = [];
  let lastEnd = 0;

  for (let idx = 0; idx < n; idx++) {
    const hit = matched[idx];
    if (hit) {
      const startMs = Math.max(lastEnd, Math.min(safeDuration, Math.round(hit.startMs)));
      const endMs = Math.max(startMs + 30, Math.min(safeDuration, Math.round(hit.endMs)));
      filled.push({ word: expectedWords[idx]!, startMs, endMs });
      lastEnd = endMs;
      continue;
    }

    // Interpolate gap until next matched expected word.
    let nextIdx = idx + 1;
    while (nextIdx < n && !matched[nextIdx]) nextIdx++;
    const nextStart = nextIdx < n ? Math.round(matched[nextIdx]!.startMs) : safeDuration;
    const gapCount = nextIdx - idx;
    const slot = Math.max(30, (nextStart - lastEnd) / gapCount);
    const startMs = Math.min(safeDuration, Math.round(lastEnd));
    const endMs = Math.min(safeDuration, Math.max(startMs + 30, Math.round(lastEnd + slot - 5)));
    filled.push({ word: expectedWords[idx]!, startMs, endMs });
    lastEnd = endMs;
  }

  return {
    boundaries: filled,
    confidence: exactHits / n,
  };
}

async function runWhisperCpp(opts: WhisperCliOptions, signal: AbortSignal): Promise<WordTiming[]> {
  if (!opts.whisperBinPath || !opts.modelPath || !existsSync(opts.whisperBinPath) || !existsSync(opts.modelPath)) {
    return [];
  }
  if (signal.aborted) {
    throw new AppError('RENDER_CANCELLED');
  }

  const outBase = path.join(os.tmpdir(), `promo-whisper-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
  const outJsonPath = `${outBase}.json`;

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        opts.whisperBinPath!,
        [
          '-m',
          opts.modelPath!,
          '-f',
          opts.audioPath,
          '-l',
          opts.lang,
          '-ojf',
          '-of',
          outBase,
        ],
        {
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );

      const onAbort = (): void => {
        if (child.pid && process.platform === 'win32') {
          spawn('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, stdio: 'ignore' });
        } else {
          child.kill('SIGKILL');
        }
        reject(new AppError('RENDER_CANCELLED'));
      };
      signal.addEventListener('abort', onAbort, { once: true });

      child.on('error', (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      });
      child.on('close', (code) => {
        signal.removeEventListener('abort', onAbort);
        if (code === 0) resolve();
        else reject(new Error(`whisper exited with code ${code ?? -1}`));
      });
    });

    if (!existsSync(outJsonPath)) return [];
    const parsed = JSON.parse(readFileSync(outJsonPath, 'utf8')) as {
      transcription?: Array<{
        tokens?: Array<{ text?: string; offsets?: { from?: number; to?: number } }>;
      }>;
    };

    const words: WordTiming[] = [];
    for (const seg of parsed.transcription ?? []) {
      for (const tok of seg.tokens ?? []) {
        const text = tok.text?.trim();
        if (!text || text.startsWith('[')) continue;
        const from = tok.offsets?.from ?? 0;
        const to = Math.max(from + 30, tok.offsets?.to ?? from + 100);
        words.push({ word: text, startMs: from, endMs: to });
      }
    }
    return words;
  } finally {
    rmSync(outJsonPath, { force: true });
  }
}

/**
 * Aligns a single synthesized line onto display tokens using provider boundaries,
 * optional whisper.cpp forced alignment, or character-weighted fallback (`approx: true`).
 */
export async function alignLineWords(params: {
  displayTokens: readonly string[];
  spokenText: string;
  spokenWordCounts: readonly number[];
  providerWords?: readonly WordTiming[];
  durationMs: number;
  whisper?: WhisperCliOptions;
  signal?: AbortSignal;
}): Promise<{ words: AlignedWordTiming[]; approx: boolean; warning?: string }> {
  if (params.providerWords && params.providerWords.length > 0) {
    return {
      words: alignSpokenBoundariesToDisplay(
        params.displayTokens,
        params.spokenWordCounts,
        params.providerWords,
        params.durationMs,
        false,
      ),
      approx: false,
    };
  }

  if (params.whisper && params.signal) {
    try {
      const asrWords = await runWhisperCpp(params.whisper, params.signal);
      if (asrWords.length > 0) {
        const aligned = alignAsrWordsToSpoken(params.spokenText, asrWords, params.durationMs);
        if (aligned.confidence >= 0.35) {
          return {
            words: alignSpokenBoundariesToDisplay(
              params.displayTokens,
              params.spokenWordCounts,
              aligned.boundaries,
              params.durationMs,
              false,
            ),
            approx: false,
          };
        }
      }
    } catch (err) {
      if (err instanceof AppError && err.code === 'RENDER_CANCELLED') {
        throw err;
      }
    }
  }

  return {
    words: evenWordTimingsFallback(params.displayTokens, params.durationMs),
    approx: true,
    warning: 'ALIGN_FAILED',
  };
}

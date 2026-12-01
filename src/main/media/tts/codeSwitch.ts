import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '@shared/errors';
import type { VoiceEnglishMode } from '@shared/ipc-contract';
import type { Lang, SpeechTag } from '@shared/schemas';
import type { WordTiming } from '../../render/RenderEngine';
import type { SpokenSegment } from '../englishSegments';
import {
  probeAudioDurationMs,
  stitchVoiceSegmentsCrossfade,
  trimLeadingTrailingSilence,
} from '../mix';
import { evenWordTimingsFallback } from '../whisperAlign';
import type { TtsProvider, TtsProviderId, TtsSynthesizeResult } from './types';

export interface SynthesizeCodeSwitchParams {
  segments: readonly SpokenSegment[];
  viProvider: TtsProvider;
  enProvider: TtsProvider;
  viVoice: string;
  enVoice: string;
  rate: number;
  tags: readonly SpeechTag[];
  outPath: string;
  crossfadeMs?: number;
  signal: AbortSignal;
}

export interface SynthesizeCodeSwitchResult {
  audioPath: string;
  durationMs: number;
  spokenWords: WordTiming[];
  approx: boolean;
  warnings: string[];
}

export function isMultilingualEdgeVoice(voice: string): boolean {
  return /MultilingualNeural/i.test(voice);
}

/**
 * Picks a matched-gender English Edge Neural voice (`en-US-JennyNeural` for female,
 * `en-US-GuyNeural` for male) from the selected Vietnamese voice metadata or ID.
 */
export function resolveMatchedEnglishVoice(viVoice: string, viProvider?: TtsProvider): string {
  const listed = viProvider?.capabilities.voices('vi').find((v) => v.id === viVoice);
  if (listed?.gender === 'male') return 'en-US-GuyNeural';
  if (listed?.gender === 'female') return 'en-US-JennyNeural';
  return /NamMinh|south-male|\bmale\b/i.test(viVoice)
    ? 'en-US-GuyNeural'
    : 'en-US-JennyNeural';
}

export function shouldSegmentCodeSwitch(params: {
  lang: Lang;
  englishMode: VoiceEnglishMode;
  segments: readonly SpokenSegment[];
  providerId: TtsProviderId;
  voice: string;
}): boolean {
  if (params.lang !== 'vi' || params.englishMode !== 'auto_english') {
    return false;
  }
  if (!params.segments.some((s) => s.lang === 'en')) {
    return false;
  }
  if (params.providerId === 'vieneu') {
    return true;
  }
  if (params.providerId === 'edge') {
    return !isMultilingualEdgeVoice(params.voice);
  }
  return false;
}

/**
 * Remaps word timings from a raw synthesized segment into `[0, trimmedDurMs]`
 * after silence trimming (`trimLeadingTrailingSilence` preserves ~60ms lead/tail padding).
 */
export function remapTrimmedSegmentWords(params: {
  segSpokenWords: readonly string[];
  rawWords?: readonly WordTiming[];
  rawDurMs: number;
  trimmedDurMs: number;
  approx?: boolean;
}): { words: WordTiming[]; approx: boolean } {
  const { segSpokenWords, rawWords, rawDurMs, trimmedDurMs } = params;
  if (segSpokenWords.length === 0) {
    return { words: [], approx: Boolean(params.approx) };
  }
  if (!rawWords || rawWords.length === 0) {
    return {
      words: evenWordTimingsFallback(segSpokenWords, trimmedDurMs),
      approx: true,
    };
  }

  const safeTrimmed = Math.max(100, Math.round(trimmedDurMs));
  const firstStart = rawWords[0]!.startMs;
  const lastEnd = rawWords[rawWords.length - 1]!.endMs;
  const canUsePadWindow =
    !params.approx && firstStart > 0 && lastEnd > firstStart && safeTrimmed > 160;

  const mapped: WordTiming[] = [];
  let prevEnd = 0;

  for (let i = 0; i < rawWords.length; i++) {
    const w = rawWords[i]!;
    let startMs: number;
    let endMs: number;

    if (canUsePadWindow) {
      const rawSpan = Math.max(1, lastEnd - firstStart);
      const targetSpan = Math.max(60, safeTrimmed - 120);
      startMs = Math.round(60 + ((w.startMs - firstStart) / rawSpan) * targetSpan);
      endMs = Math.round(60 + ((w.endMs - firstStart) / rawSpan) * targetSpan);
    } else {
      const scale = rawDurMs > 0 ? safeTrimmed / rawDurMs : 1;
      startMs = Math.round(w.startMs * scale);
      endMs = Math.round(w.endMs * scale);
    }

    startMs = Math.max(0, Math.min(safeTrimmed - 1, Math.max(prevEnd, startMs)));
    endMs = Math.min(safeTrimmed, Math.max(startMs + 30, endMs));
    if (endMs <= startMs) {
      endMs = Math.min(safeTrimmed, startMs + 1);
    }
    prevEnd = endMs;
    mapped.push({ word: w.word, startMs, endMs });
  }

  return { words: mapped, approx: Boolean(params.approx) };
}

function buildSegmentTags(
  tags: readonly SpeechTag[],
  segText: string,
  isLast: boolean,
): SpeechTag[] {
  const lower = segText.toLowerCase();
  const out: SpeechTag[] = [];
  for (const tag of tags) {
    if (tag.t === 'rate') {
      out.push(tag);
    } else if (tag.t === 'emphasis' && lower.includes(tag.word.toLowerCase())) {
      out.push(tag);
    } else if (tag.t === 'pause' && isLast) {
      out.push(tag);
    }
  }
  return out;
}

/**
 * Synthesizes each `vi` and `en` segment with its respective voice, trims silence,
 * stitches segments cleanly with FFmpeg `acrossfade` (~25ms), and remaps spoken
 * `WordTiming` offsets across the stitched timeline.
 */
export async function synthesizeCodeSwitchSegments(
  params: SynthesizeCodeSwitchParams,
): Promise<SynthesizeCodeSwitchResult> {
  if (params.segments.length === 0) {
    throw new AppError('INPUT_EMPTY');
  }

  const wavOut = params.outPath.toLowerCase().endsWith('.wav')
    ? params.outPath
    : params.outPath.replace(/\.[^.]+$/, '.wav');
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'promo-codeswitch-'));

  try {
    const warnings: string[] = [];
    const trimmedClips: Array<{ audioPath: string; durationMs: number }> = [];
    const segmentWordLists: WordTiming[][] = [];
    let anyApprox = false;
    let enPrepared = false;
    let enUnavailable = false;

    for (let i = 0; i < params.segments.length; i++) {
      if (params.signal.aborted) {
        throw new AppError('RENDER_CANCELLED');
      }

      const seg = params.segments[i]!;
      const segSpokenWords = seg.text.trim().split(/\s+/).filter(Boolean);
      const segTags = buildSegmentTags(
        params.tags,
        seg.text,
        i === params.segments.length - 1,
      );
      const rawOut = path.join(tmpDir, `seg-${i}-raw.wav`);
      const trimmedPath = path.join(tmpDir, `seg-${i}-trimmed.wav`);

      let segRes: TtsSynthesizeResult;
      if (seg.lang === 'en' && !enUnavailable) {
        try {
          if (!enPrepared && params.enProvider !== params.viProvider) {
            await params.enProvider.prepare();
            enPrepared = true;
          }
          segRes = await params.enProvider.synthesize(
            {
              spokenText: seg.text,
              displayText: seg.text,
              displayTokens: segSpokenWords,
              spokenWordCounts: segSpokenWords.map(() => 1),
              tags: segTags,
              voice: params.enVoice,
              lang: 'en',
              rate: params.rate,
              outPath: rawOut,
            },
            params.signal,
          );
        } catch (err) {
          if (err instanceof AppError && err.code === 'RENDER_CANCELLED') {
            throw err;
          }
          // Offline / EN voice unavailable -> gracefully fall back to the Vietnamese voice.
          enUnavailable = true;
          warnings.push(
            `Auto-English voice (${params.enVoice}) unavailable; fell back to Vietnamese voice for "${seg.text}".`,
          );
          segRes = await params.viProvider.synthesize(
            {
              spokenText: seg.text,
              displayText: seg.text,
              displayTokens: segSpokenWords,
              spokenWordCounts: segSpokenWords.map(() => 1),
              tags: segTags,
              voice: params.viVoice,
              lang: 'vi',
              rate: params.rate,
              outPath: path.join(tmpDir, `seg-${i}-fallback.wav`),
            },
            params.signal,
          );
        }
      } else {
        if (seg.lang === 'en' && enUnavailable) {
          warnings.push(
            `Auto-English voice (${params.enVoice}) unavailable; fell back to Vietnamese voice for "${seg.text}".`,
          );
        }
        segRes = await params.viProvider.synthesize(
          {
            spokenText: seg.text,
            displayText: seg.text,
            displayTokens: segSpokenWords,
            spokenWordCounts: segSpokenWords.map(() => 1),
            tags: segTags,
            voice: params.viVoice,
            lang: 'vi',
            rate: params.rate,
            outPath: rawOut,
          },
          params.signal,
        );
      }

      if (segRes.warnings?.length) {
        warnings.push(...segRes.warnings);
      }

      const rawDurMs = (await probeAudioDurationMs(segRes.audioPath)) || segRes.durationMs;
      await trimLeadingTrailingSilence(segRes.audioPath, trimmedPath, params.signal);
      const trimmedDurMs = (await probeAudioDurationMs(trimmedPath)) || rawDurMs;

      const remapped = remapTrimmedSegmentWords({
        segSpokenWords,
        rawWords: segRes.words,
        rawDurMs,
        trimmedDurMs,
        approx: segRes.approx,
      });
      if (remapped.approx) anyApprox = true;

      trimmedClips.push({ audioPath: trimmedPath, durationMs: trimmedDurMs });
      segmentWordLists.push(remapped.words);
    }

    const stitched = await stitchVoiceSegmentsCrossfade(
      trimmedClips,
      wavOut,
      params.crossfadeMs ?? 25,
      params.signal,
    );

    const spokenWords: WordTiming[] = [];
    let prevEndMs = 0;
    for (let i = 0; i < segmentWordLists.length; i++) {
      const offset = stitched.segmentOffsetsMs[i] ?? 0;
      for (const w of segmentWordLists[i]!) {
        const startMs = Math.min(
          Math.max(0, stitched.durationMs - 1),
          Math.max(prevEndMs, offset + w.startMs),
        );
        const endMs = Math.min(
          stitched.durationMs,
          Math.max(startMs + 30, offset + w.endMs),
        );
        const clampedEnd = Math.min(stitched.durationMs, Math.max(startMs + 1, endMs));
        spokenWords.push({
          word: w.word,
          startMs,
          endMs: clampedEnd,
        });
        prevEndMs = clampedEnd;
      }
    }

    return {
      audioPath: stitched.outputPath,
      durationMs: stitched.durationMs,
      spokenWords,
      approx: anyApprox,
      warnings,
    };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

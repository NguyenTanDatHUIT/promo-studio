import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '@shared/errors';
import type { VoiceEnglishMode } from '@shared/ipc-contract';
import type { Lang, Script, ScriptLine, SpeechTag } from '@shared/schemas';
import type { LineVoiceTiming, WordTiming } from '../../render/RenderEngine';
import { segmentViWithEnglish, type SpokenSegment } from '../englishSegments';
import { concatVoiceClips, probeAudioDurationMs } from '../mix';
import { normalizeVi, type NumberStyleOptions, type PronDictEntry } from '../normalizeVi';
import { alignLineWords, type WhisperCliOptions } from '../whisperAlign';
import { DEFAULT_EN_VOICE, resolveTtsRoute } from './defaults';
import { edgeTtsProvider } from './edge';
import { createElevenLabsProvider } from './elevenlabs';
import { mockTtsProvider } from './mock';
import type { TtsProvider, TtsProviderId } from './types';
import { createVieNeuProvider, type VieNeuConfig } from './vieneu';
import { createDefaultVieNeuConfig } from './vieneuRuntime';

export interface TtsServiceDependencies {
  getElevenLabsKey?: () => string | null;
  vieNeuConfig?: VieNeuConfig;
  whisperConfig?: Omit<WhisperCliOptions, 'audioPath' | 'lang'>;
}

export interface SynthesizedLineClip {
  lineId: string;
  hash: string;
  audioPath: string;
  durationMs: number;
  spokenText: string;
  displayText: string;
  words: WordTiming[];
  approx: boolean;
  cached: boolean;
  warnings: string[];
  autoEnglishTerms?: string[];
  segments?: SpokenSegment[];
}

export interface SynthesizeScriptVoiceParams {
  script: Script;
  audioRootDir: string;
  providerId: TtsProviderId;
  voice: string;
  rate: number;
  englishMode?: VoiceEnglishMode;
  modelVersion?: string;
  autoFallback?: boolean;
  globalOverrides?: PronDictEntry[];
  projectOverrides?: PronDictEntry[];
  numberStyle?: Partial<NumberStyleOptions>;
  cachedClips?: Record<
    string,
    { hash: string; audioPath: string; durationMs: number; words: WordTiming[]; approx?: boolean }
  >;
  onProgress?: (completed: number, total: number, lineId: string) => void;
  signal: AbortSignal;
}

export interface PreviewLineParams {
  text: string;
  tags?: SpeechTag[];
  lang: Lang;
  providerId: TtsProviderId;
  voice: string;
  rate: number;
  englishMode?: VoiceEnglishMode;
  globalOverrides?: PronDictEntry[];
  projectOverrides?: PronDictEntry[];
  numberStyle?: Partial<NumberStyleOptions>;
  signal: AbortSignal;
}

export function computeLineTtsHash(params: {
  spokenText: string;
  tags: readonly SpeechTag[];
  voice: string;
  rate: number;
  providerId: TtsProviderId;
  modelVersion: string;
  englishMode?: VoiceEnglishMode;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        spokenText: params.spokenText,
        tags: params.tags,
        voice: params.voice,
        rate: Number(params.rate.toFixed(3)),
        providerId: params.providerId,
        modelVersion: params.modelVersion,
        englishMode: params.englishMode ?? 'auto_english',
      }),
    )
    .digest('hex')
    .slice(0, 16);
}

/**
 * Computes scene duration in seconds and exact frame count per 15-TTS-AUDIO.md §6:
 * `sceneSec = max(minSec, sum(clipSec) + gapsSec + 0.35 + 0.35)`.
 */
export function calculateSceneTimingFrames(params: {
  clipDurationsMs: readonly number[];
  gapsMs?: readonly number[];
  minSec?: number;
  fps?: 30 | 60;
  isFinalCta?: boolean;
}): { durationSec: number; frames: number } {
  const fps = params.fps ?? 30;
  const clipSumSec = params.clipDurationsMs.reduce((s, ms) => s + ms / 1000, 0);
  const defaultGapsMs = Math.max(0, params.clipDurationsMs.length - 1) * 250;
  const gapsSec = params.gapsMs
    ? params.gapsMs.reduce((s, ms) => s + ms / 1000, 0)
    : defaultGapsMs / 1000;
  const tailHold = params.isFinalCta ? 1.2 : 0.35;
  const rawSec = clipSumSec + gapsSec + 0.35 + tailHold;
  const durationSec = Number(Math.max(params.minSec ?? 0, rawSec).toFixed(3));
  return {
    durationSec,
    frames: Math.ceil(durationSec * fps),
  };
}

/**
 * Returns line IDs whose text contains a changed dictionary term (for targeted cache invalidation).
 */
export function findLinesAffectedByTerm(
  lines: readonly ScriptLine[],
  term: string,
  caseSensitive = false,
): string[] {
  const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return [];
  const re = new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, caseSensitive ? 'u' : 'iu');
  return lines.filter((l) => re.test(l.text)).map((l) => l.id);
}

function isValidCachedAudio(filePath: string): boolean {
  if (!existsSync(filePath)) return false;
  try {
    const stat = statSync(filePath);
    return stat.isFile() && stat.size > 44;
  } catch {
    return false;
  }
}

export class TtsService {
  private readonly providers: Record<TtsProviderId, TtsProvider>;
  private readonly deps: TtsServiceDependencies;

  constructor(deps: TtsServiceDependencies = {}) {
    this.deps = deps;
    this.providers = {
      mock: mockTtsProvider,
      edge: edgeTtsProvider,
      elevenlabs: createElevenLabsProvider(deps.getElevenLabsKey ?? (() => null)),
      vieneu: createVieNeuProvider(
        deps.vieNeuConfig ?? createDefaultVieNeuConfig(),
      ),
    };
  }

  getProvider(id: TtsProviderId): TtsProvider {
    return this.providers[id];
  }

  private prepareSpokenLine(params: {
    text: string;
    lang: Lang;
    englishMode: VoiceEnglishMode;
    globalOverrides?: PronDictEntry[];
    projectOverrides?: PronDictEntry[];
    numberStyle?: Partial<NumberStyleOptions>;
  }) {
    if (params.lang === 'vi') {
      if (params.englishMode === 'auto_english') {
        const seg = segmentViWithEnglish(params.text, {
          lang: 'vi',
          englishMode: 'auto_english',
          globalOverrides: params.globalOverrides,
          projectOverrides: params.projectOverrides,
          numberStyle: params.numberStyle,
        });
        return {
          ...seg,
          unresolved: seg.unresolved.filter((u) => u.kind === 'guessed_acronym'),
        };
      }

      const norm = normalizeVi(params.text, {
        lang: 'vi',
        englishMode: 'vietnamese_phonetic',
        globalOverrides: params.globalOverrides,
        projectOverrides: params.projectOverrides,
        numberStyle: params.numberStyle,
      });
      return {
        ...norm,
        segments: norm.spokenText.trim()
          ? [{ lang: 'vi' as const, text: norm.spokenText.trim() }]
          : [],
        autoEnglishTerms: [] as string[],
      };
    }

    const tokens = params.text.trim().split(/\s+/).filter(Boolean);
    const spokenText = params.text.trim();
    return {
      spokenText,
      displayTokens: tokens,
      spokenWordCounts: tokens.map(() => 1),
      unresolved: [] as ReturnType<typeof normalizeVi>['unresolved'],
      trace: [],
      segments: spokenText ? [{ lang: 'en' as const, text: spokenText }] : [],
      autoEnglishTerms: [] as string[],
    };
  }

  private async synthesizePreparedLine(params: {
    provider: TtsProvider;
    voice: string;
    lang: Lang;
    englishMode: VoiceEnglishMode;
    rate: number;
    tags: SpeechTag[];
    displayText: string;
    norm: ReturnType<TtsService['prepareSpokenLine']>;
    outPath: string;
    signal: AbortSignal;
  }): Promise<{
    audioPath: string;
    durationMs: number;
    words?: WordTiming[];
    warnings?: string[];
  }> {
    return await params.provider.synthesize(
      {
        spokenText: params.norm.spokenText,
        displayText: params.displayText,
        displayTokens: params.norm.displayTokens,
        spokenWordCounts: params.norm.spokenWordCounts,
        segments: params.norm.segments,
        tags: params.tags,
        voice: params.voice,
        lang: params.lang,
        rate: params.rate,
        outPath: params.outPath,
      },
      params.signal,
    );
  }

  /**
   * Synthesizes a preview clip into a temp directory without requiring script approval.
   */
  async previewLine(params: PreviewLineParams): Promise<{
    audioPath: string;
    durationMs: number;
    spokenText: string;
    unresolved: ReturnType<typeof normalizeVi>['unresolved'];
    autoEnglishTerms: string[];
    segments: SpokenSegment[];
    provider: TtsProviderId;
  }> {
    const englishMode = params.englishMode ?? 'auto_english';
    const route = resolveTtsRoute({
      lang: params.lang,
      providerId: params.providerId,
      voice: params.voice,
    });
    const norm = this.prepareSpokenLine({
      text: params.text,
      lang: params.lang,
      englishMode,
      globalOverrides: params.globalOverrides,
      projectOverrides: params.projectOverrides,
      numberStyle: params.numberStyle,
    });

    const previewDir = path.join(os.tmpdir(), 'promo-studio-voice-preview');
    mkdirSync(previewDir, { recursive: true });
    const hash = computeLineTtsHash({
      spokenText: norm.spokenText,
      tags: params.tags ?? [],
      voice: route.voice,
      rate: params.rate,
      providerId: route.providerId,
      modelVersion: 'preview',
      englishMode,
    });

    const provider = this.getProvider(route.providerId);
    await provider.prepare();
    const ext = route.providerId === 'edge' || route.providerId === 'elevenlabs' ? 'mp3' : 'wav';
    const outPath = path.join(previewDir, `preview-${hash}.${ext}`);

    const res = await this.synthesizePreparedLine({
      provider,
      voice: route.voice,
      lang: params.lang,
      englishMode,
      rate: params.rate,
      tags: params.tags ?? [],
      displayText: params.text,
      norm,
      outPath,
      signal: params.signal,
    });

    const measuredMs = (await probeAudioDurationMs(res.audioPath)) || res.durationMs;
    return {
      audioPath: res.audioPath,
      durationMs: measuredMs,
      spokenText: norm.spokenText,
      unresolved: norm.unresolved,
      autoEnglishTerms: norm.autoEnglishTerms,
      segments: norm.segments,
      provider: route.providerId,
    };
  }

  /**
   * Synthesizes all lines with bounded concurrency (1 for local VieNeu, 3 for network/mock providers),
   * SHA-256 caching, word-level alignment, and optional explicit fallback if `autoFallback === true`.
   */
  async synthesizeScriptLines(params: SynthesizeScriptVoiceParams): Promise<{
    clips: SynthesizedLineClip[];
    perLine: Record<string, LineVoiceTiming>;
    voiceTrackPath: string;
    totalDurationMs: number;
    actualProvider: TtsProviderId;
    actualVoice: string;
    fallbackUsed: boolean;
  }> {
    const versionDir = path.join(params.audioRootDir, `v${params.script.version}`);
    mkdirSync(versionDir, { recursive: true });

    const englishMode = params.englishMode ?? 'auto_english';
    const modelVersion = params.modelVersion ?? 'v1';
    const route = resolveTtsRoute({
      lang: params.script.language,
      providerId: params.providerId,
      voice: params.voice,
    });
    const primaryProvider = this.getProvider(route.providerId);
    let activeProvider = primaryProvider;
    let activeVoice = route.voice;
    let fallbackUsed = false;
    // Edge has no Vietnamese voices: Vietnamese never falls back to Edge (surface the VieNeu error).
    const canFallbackToEdge =
      Boolean(params.autoFallback) && params.script.language !== 'vi' && route.providerId !== 'edge';

    try {
      await activeProvider.prepare();
    } catch (err) {
      if (canFallbackToEdge) {
        fallbackUsed = true;
        activeProvider = this.getProvider('edge');
        activeVoice = DEFAULT_EN_VOICE;
        await activeProvider.prepare();
      } else {
        throw err;
      }
    }

    const total = params.script.lines.length;
    const clips = new Array<SynthesizedLineClip>(total);
    let completedCount = 0;

    const synthesizeAt = async (i: number): Promise<void> => {
      if (params.signal.aborted) {
        throw new AppError('RENDER_CANCELLED');
      }

      const line = params.script.lines[i]!;
      const norm = this.prepareSpokenLine({
        text: line.text,
        lang: params.script.language,
        englishMode,
        globalOverrides: params.globalOverrides,
        projectOverrides: params.projectOverrides,
        numberStyle: params.numberStyle,
      });

      const hash = computeLineTtsHash({
        spokenText: norm.spokenText,
        tags: line.tags,
        voice: activeVoice,
        rate: params.rate,
        providerId: activeProvider.id,
        modelVersion,
        englishMode,
      });

      const cached = params.cachedClips?.[line.id];
      if (cached && cached.hash === hash && isValidCachedAudio(cached.audioPath)) {
        clips[i] = {
          lineId: line.id,
          hash,
          audioPath: cached.audioPath,
          durationMs: cached.durationMs,
          spokenText: norm.spokenText,
          displayText: line.text,
          words: cached.words,
          approx: Boolean(cached.approx),
          cached: true,
          warnings: [],
          autoEnglishTerms: norm.autoEnglishTerms,
          segments: norm.segments,
        };
        completedCount += 1;
        params.onProgress?.(completedCount, total, line.id);
        return;
      }

      const ext =
        activeProvider.id === 'edge' || activeProvider.id === 'elevenlabs' ? 'mp3' : 'wav';
      const targetOut = path.join(versionDir, `${line.id}-${hash}.${ext}`);
      const partOut = path.join(versionDir, `${line.id}-${hash}.part.${ext}`);
      let clipHash = hash;

      let synthRes: Awaited<ReturnType<TtsService['synthesizePreparedLine']>>;
      try {
        synthRes = await this.synthesizePreparedLine({
          provider: activeProvider,
          voice: activeVoice,
          lang: params.script.language,
          englishMode,
          rate: params.rate,
          tags: line.tags,
          displayText: line.text,
          norm,
          outPath: targetOut,
          signal: params.signal,
        });
      } catch (err) {
        rmSync(partOut, { force: true });
        if (err instanceof AppError && err.code === 'RENDER_CANCELLED') {
          throw err;
        }
        if (canFallbackToEdge && activeProvider.id !== 'edge') {
          fallbackUsed = true;
          activeProvider = this.getProvider('edge');
          activeVoice = DEFAULT_EN_VOICE;
          await activeProvider.prepare();
          clipHash = computeLineTtsHash({
            spokenText: norm.spokenText,
            tags: line.tags,
            voice: activeVoice,
            rate: params.rate,
            providerId: activeProvider.id,
            modelVersion,
            englishMode,
          });
          const fallbackExt = 'mp3';
          const fallbackTargetOut = path.join(versionDir, `${line.id}-${clipHash}.${fallbackExt}`);
          synthRes = await this.synthesizePreparedLine({
            provider: activeProvider,
            voice: activeVoice,
            lang: params.script.language,
            englishMode,
            rate: params.rate,
            tags: line.tags,
            displayText: line.text,
            norm,
            outPath: fallbackTargetOut,
            signal: params.signal,
          });
        } else {
          throw err;
        }
      }

      const durationMs = Math.max(
        400,
        (await probeAudioDurationMs(synthRes.audioPath)) || synthRes.durationMs,
      );
      const aligned = await alignLineWords({
        displayTokens: norm.displayTokens,
        spokenText: norm.spokenText,
        spokenWordCounts: norm.spokenWordCounts,
        providerWords: synthRes.words,
        durationMs,
        whisper: this.deps.whisperConfig
          ? {
              ...this.deps.whisperConfig,
              audioPath: synthRes.audioPath,
              lang: params.script.language,
            }
          : undefined,
        signal: params.signal,
      });

      const warnings = [...(synthRes.warnings ?? [])];
      if (aligned.warning) warnings.push(aligned.warning);

      // Flag abnormal audio length vs expected word count (+-50%) per 15-TTS-AUDIO.md §10.
      const expectedSec = Math.max(0.8, norm.spokenText.split(/\s+/).filter(Boolean).length / 2.6);
      const actualSec = durationMs / 1000;
      if (actualSec < expectedSec * 0.5 || actualSec > expectedSec * 1.5) {
        warnings.push(
          `Thời lượng câu "${line.id}" (${actualSec.toFixed(1)}s) chênh lệch bất thường so với số từ.`,
        );
      }

      clips[i] = {
        lineId: line.id,
        hash: clipHash,
        audioPath: synthRes.audioPath,
        durationMs,
        spokenText: norm.spokenText,
        displayText: line.text,
        words: aligned.words,
        approx: aligned.approx,
        cached: false,
        warnings,
        autoEnglishTerms: norm.autoEnglishTerms,
        segments: norm.segments,
      };
      completedCount += 1;
      params.onProgress?.(completedCount, total, line.id);
    };

    let startIdx = 0;
    if (total > 0 && canFallbackToEdge) {
      // Lock in any provider fallback on clip 0 before fanning out remaining clips concurrently.
      await synthesizeAt(0);
      startIdx = 1;
    }

    const concurrency = activeProvider.id === 'vieneu' ? 1 : 3;
    if (startIdx < total) {
      let nextIdx = startIdx;
      const workerCount = Math.min(concurrency, total - startIdx);
      const workers = Array.from({ length: workerCount }, async () => {
        while (true) {
          if (params.signal.aborted) {
            throw new AppError('RENDER_CANCELLED');
          }
          const idx = nextIdx++;
          if (idx >= total) break;
          await synthesizeAt(idx);
        }
      });
      await Promise.all(workers);
    }

    const voiceTrackPath = path.join(versionDir, 'voice-track.wav');
    const concatClips = clips.map((clip, idx) => ({
      audioPath: clip.audioPath,
      gapAfterMs: idx < clips.length - 1 ? 250 : 0,
    }));
    const concatted = await concatVoiceClips(concatClips, voiceTrackPath, params.signal);

    const perLine: Record<string, LineVoiceTiming> = {};
    let cursorMs = 0;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      const shiftedWords = clip.words.map((w) => ({
        word: w.word,
        startMs: cursorMs + w.startMs,
        endMs: cursorMs + w.endMs,
      }));
      perLine[clip.lineId] = {
        audioPath: clip.audioPath,
        startMs: cursorMs,
        endMs: cursorMs + clip.durationMs,
        words: shiftedWords,
      };
      cursorMs += clip.durationMs + (i < clips.length - 1 ? 250 : 0);
    }

    return {
      clips,
      perLine,
      voiceTrackPath: concatted.outputPath,
      totalDurationMs: Math.max(cursorMs, concatted.durationMs),
      actualProvider: activeProvider.id,
      actualVoice: activeVoice,
      fallbackUsed,
    };
  }
}

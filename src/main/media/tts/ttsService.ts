import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '@shared/errors';
import type { Lang, Script, ScriptLine, SpeechTag } from '@shared/schemas';
import type { LineVoiceTiming, WordTiming } from '../../render/RenderEngine';
import { concatVoiceClips, probeAudioDurationMs } from '../mix';
import { normalizeVi, type NumberStyleOptions, type PronDictEntry } from '../normalizeVi';
import { alignLineWords, type WhisperCliOptions } from '../whisperAlign';
import { edgeTtsProvider } from './edge';
import { createElevenLabsProvider } from './elevenlabs';
import { mockTtsProvider } from './mock';
import type { TtsProvider, TtsProviderId } from './types';
import { createVieNeuProvider, type VieNeuConfig } from './vieneu';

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
}

export interface SynthesizeScriptVoiceParams {
  script: Script;
  audioRootDir: string;
  providerId: TtsProviderId;
  voice: string;
  rate: number;
  modelVersion?: string;
  autoFallback?: boolean;
  globalOverrides?: PronDictEntry[];
  projectOverrides?: PronDictEntry[];
  numberStyle?: Partial<NumberStyleOptions>;
  cachedClips?: Record<string, { hash: string; audioPath: string; durationMs: number; words: WordTiming[]; approx?: boolean }>;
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
        deps.vieNeuConfig ?? {
          getEndpointUrl: () => null,
          isModelInstalled: () => false,
        },
      ),
    };
  }

  getProvider(id: TtsProviderId): TtsProvider {
    return this.providers[id];
  }

  private prepareSpokenLine(params: {
    text: string;
    lang: Lang;
    globalOverrides?: PronDictEntry[];
    projectOverrides?: PronDictEntry[];
    numberStyle?: Partial<NumberStyleOptions>;
  }) {
    if (params.lang === 'vi') {
      return normalizeVi(params.text, {
        lang: 'vi',
        globalOverrides: params.globalOverrides,
        projectOverrides: params.projectOverrides,
        numberStyle: params.numberStyle,
      });
    }
    const tokens = params.text.trim().split(/\s+/).filter(Boolean);
    return {
      spokenText: params.text.trim(),
      displayTokens: tokens,
      spokenWordCounts: tokens.map(() => 1),
      unresolved: [],
      trace: [],
    };
  }

  /**
   * Synthesizes a preview clip into a temp directory without requiring script approval.
   */
  async previewLine(params: PreviewLineParams): Promise<{
    audioPath: string;
    durationMs: number;
    spokenText: string;
    unresolved: ReturnType<typeof normalizeVi>['unresolved'];
    provider: TtsProviderId;
  }> {
    const norm = this.prepareSpokenLine({
      text: params.text,
      lang: params.lang,
      globalOverrides: params.globalOverrides,
      projectOverrides: params.projectOverrides,
      numberStyle: params.numberStyle,
    });

    const previewDir = path.join(os.tmpdir(), 'promo-studio-voice-preview');
    mkdirSync(previewDir, { recursive: true });
    const hash = computeLineTtsHash({
      spokenText: norm.spokenText,
      tags: params.tags ?? [],
      voice: params.voice,
      rate: params.rate,
      providerId: params.providerId,
      modelVersion: 'preview',
    });

    const provider = this.getProvider(params.providerId);
    await provider.prepare();
    const ext = params.providerId === 'edge' || params.providerId === 'elevenlabs' ? 'mp3' : 'wav';
    const outPath = path.join(previewDir, `preview-${hash}.${ext}`);

    const res = await provider.synthesize(
      {
        spokenText: norm.spokenText,
        displayText: params.text,
        displayTokens: norm.displayTokens,
        spokenWordCounts: norm.spokenWordCounts,
        tags: params.tags ?? [],
        voice: params.voice,
        lang: params.lang,
        rate: params.rate,
        outPath,
      },
      params.signal,
    );

    const measuredMs = (await probeAudioDurationMs(res.audioPath)) || res.durationMs;
    return {
      audioPath: res.audioPath,
      durationMs: measuredMs,
      spokenText: norm.spokenText,
      unresolved: norm.unresolved,
      provider: params.providerId,
    };
  }

  /**
   * Synthesizes all lines sequentially with SHA-256 caching, word-level alignment,
   * and optional explicit fallback if `autoFallback === true`.
   */
  async synthesizeScriptLines(params: SynthesizeScriptVoiceParams): Promise<{
    clips: SynthesizedLineClip[];
    perLine: Record<string, LineVoiceTiming>;
    voiceTrackPath: string;
    totalDurationMs: number;
  }> {
    const versionDir = path.join(params.audioRootDir, `v${params.script.version}`);
    mkdirSync(versionDir, { recursive: true });

    const modelVersion = params.modelVersion ?? 'v1';
    const primaryProvider = this.getProvider(params.providerId);
    let activeProvider = primaryProvider;

    try {
      await activeProvider.prepare();
    } catch (err) {
      if (params.autoFallback && params.providerId !== 'edge') {
        activeProvider = this.getProvider('edge');
        await activeProvider.prepare();
      } else {
        throw err;
      }
    }

    const clips: SynthesizedLineClip[] = [];
    const total = params.script.lines.length;

    for (let i = 0; i < total; i++) {
      if (params.signal.aborted) {
        throw new AppError('RENDER_CANCELLED');
      }

      const line = params.script.lines[i]!;
      const norm = this.prepareSpokenLine({
        text: line.text,
        lang: params.script.language,
        globalOverrides: params.globalOverrides,
        projectOverrides: params.projectOverrides,
        numberStyle: params.numberStyle,
      });

      const hash = computeLineTtsHash({
        spokenText: norm.spokenText,
        tags: line.tags,
        voice: params.voice,
        rate: params.rate,
        providerId: activeProvider.id,
        modelVersion,
      });

      const cached = params.cachedClips?.[line.id];
      if (cached && cached.hash === hash && isValidCachedAudio(cached.audioPath)) {
        clips.push({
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
        });
        params.onProgress?.(i + 1, total, line.id);
        continue;
      }

      const ext = activeProvider.id === 'edge' || activeProvider.id === 'elevenlabs' ? 'mp3' : 'wav';
      const targetOut = path.join(versionDir, `${line.id}-${hash}.${ext}`);
      const partOut = path.join(versionDir, `${line.id}-${hash}.part.${ext}`);

      let synthRes;
      try {
        synthRes = await activeProvider.synthesize(
          {
            spokenText: norm.spokenText,
            displayText: line.text,
            displayTokens: norm.displayTokens,
            spokenWordCounts: norm.spokenWordCounts,
            tags: line.tags,
            voice: params.voice,
            lang: params.script.language,
            rate: params.rate,
            outPath: targetOut,
          },
          params.signal,
        );
      } catch (err) {
        rmSync(partOut, { force: true });
        if (err instanceof AppError && err.code === 'RENDER_CANCELLED') {
          throw err;
        }
        if (params.autoFallback && activeProvider.id !== 'edge') {
          activeProvider = this.getProvider('edge');
          synthRes = await activeProvider.synthesize(
            {
              spokenText: norm.spokenText,
              displayText: line.text,
              displayTokens: norm.displayTokens,
              spokenWordCounts: norm.spokenWordCounts,
              tags: line.tags,
              voice: params.script.language === 'vi' ? 'vi-VN-HoaiMyNeural' : 'en-US-AndrewNeural',
              lang: params.script.language,
              rate: params.rate,
              outPath: targetOut,
            },
            params.signal,
          );
        } else {
          throw err;
        }
      }

      const durationMs = Math.max(400, (await probeAudioDurationMs(synthRes.audioPath)) || synthRes.durationMs);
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
        warnings.push(`Thời lượng câu "${line.id}" (${actualSec.toFixed(1)}s) chênh lệch bất thường so với số từ.`);
      }

      clips.push({
        lineId: line.id,
        hash,
        audioPath: synthRes.audioPath,
        durationMs,
        spokenText: norm.spokenText,
        displayText: line.text,
        words: aligned.words,
        approx: aligned.approx,
        cached: false,
        warnings,
      });
      params.onProgress?.(i + 1, total, line.id);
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
    };
  }
}

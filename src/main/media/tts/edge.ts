import { copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, readSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '@shared/errors';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { WordTiming } from '../../render/RenderEngine';
import { concatVoiceClips, probeAudioDurationMs } from '../mix';
import { buildEdgeSsml, escapeXmlForSsml, formatEdgeRatePercent } from '../ssml';
import { alignSpokenBoundariesToDisplay, evenWordTimingsFallback } from '../whisperAlign';
import type { TtsProvider, TtsSynthesizeRequest, TtsSynthesizeResult } from './types';

const TICKS_PER_MS = 10_000;
const MIN_VALID_MP3_BYTES = 512;
const EDGE_RETRY_DELAYS_MS = [2000, 5000];
const MAX_SINGLE_EDGE_CHARS = 300;

interface EdgeWordBoundaryItem {
  Type?: string;
  Data?: {
    Offset?: number;
    Duration?: number;
    text?: {
      Text?: string;
    };
  };
}

function unescapeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function isValidMp3File(filePath: string): boolean {
  if (!existsSync(filePath)) return false;
  const stat = statSync(filePath);
  if (!stat.isFile() || stat.size < MIN_VALID_MP3_BYTES) return false;

  const fd = openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(4);
    const bytesRead = readSync(fd, header, 0, 4, 0);
    if (bytesRead < 3) return false;
    if (header.toString('ascii', 0, 4) === 'RIFF') return false;
    const hasId3 = header.toString('ascii', 0, 3) === 'ID3';
    const hasMpegSync = header[0] === 0xff && (header[1]! & 0xe0) === 0xe0;
    return hasId3 || hasMpegSync;
  } finally {
    closeSync(fd);
  }
}

export function parseEdgeWordBoundaryJson(metadataJson: string): WordTiming[] {
  const parsed = JSON.parse(metadataJson) as { Metadata?: EdgeWordBoundaryItem[] };
  const items = Array.isArray(parsed.Metadata) ? parsed.Metadata : [];
  const words: WordTiming[] = [];

  for (const item of items) {
    if (item.Type !== 'WordBoundary') continue;
    const rawWord = item.Data?.text?.Text?.trim();
    const word = rawWord ? unescapeXmlEntities(rawWord) : '';
    const offset = item.Data?.Offset;
    const duration = item.Data?.Duration;

    if (!word || typeof offset !== 'number' || typeof duration !== 'number') {
      continue;
    }

    const startMs = Math.max(0, Math.round(offset / TICKS_PER_MS));
    const endMs = Math.max(startMs + 30, Math.round((offset + Math.max(0, duration)) / TICKS_PER_MS));
    words.push({ word, startMs, endMs });
  }
  return words;
}

function splitLongSpokenText(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_SINGLE_EDGE_CHARS) return [trimmed];

  const clauses = trimmed.split(/(?<=[.!?;,])\s+/).filter(Boolean);
  if (clauses.length <= 1) {
    // Hard word-boundary split for unpunctuated long strings.
    const words = trimmed.split(/\s+/);
    const chunks: string[] = [];
    let current = '';
    for (const w of words) {
      if (current && current.length + 1 + w.length > MAX_SINGLE_EDGE_CHARS) {
        chunks.push(current);
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  const chunks: string[] = [];
  let buf = '';
  for (const c of clauses) {
    if (buf && buf.length + 1 + c.length > MAX_SINGLE_EDGE_CHARS) {
      chunks.push(buf);
      buf = c;
    } else {
      buf = buf ? `${buf} ${c}` : c;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

async function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new AppError('RENDER_CANCELLED');
  await new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new AppError('RENDER_CANCELLED'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function runSingleEdgeChunk(params: {
  text: string;
  voice: string;
  lang: 'vi' | 'en';
  rate: number;
  tags: TtsSynthesizeRequest['tags'];
  tmpDir: string;
  signal: AbortSignal;
}): Promise<{ audioFilePath: string; boundaries: WordTiming[] }> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= EDGE_RETRY_DELAYS_MS.length; attempt++) {
    if (params.signal.aborted) {
      throw new AppError('RENDER_CANCELLED');
    }

    const tts = new MsEdgeTTS({
      enableLogger: false,
      connectionTimeoutMs: 12_000,
      synthesisTimeoutMs: 25_000,
    });

    try {
      await tts.setMetadata(
        params.voice,
        OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3,
        { wordBoundaryEnabled: true, sentenceBoundaryEnabled: false },
      );

      const attemptDir = path.join(params.tmpDir, `try-${attempt}`);
      mkdirSync(attemptDir, { recursive: true });

      const ssml = buildEdgeSsml({
        text: params.text,
        voice: params.voice,
        lang: params.lang,
        rate: params.rate,
        tags: params.tags,
      });

      let result: { audioFilePath: string; metadataFilePath: string | null };
      try {
        result = await tts.rawToFile(attemptDir, ssml);
      } catch {
        // Fallback to plain template if voice rejects <emphasis> SSML.
        result = await tts.toFile(attemptDir, escapeXmlForSsml(params.text), {
          rate: formatEdgeRatePercent(params.rate),
          volume: '+0%',
          pitch: '+0Hz',
        });
      }

      if (!isValidMp3File(result.audioFilePath)) {
        throw new Error('Edge TTS produced empty or invalid MP3 file');
      }

      const boundaries =
        result.metadataFilePath && existsSync(result.metadataFilePath)
          ? parseEdgeWordBoundaryJson(readFileSync(result.metadataFilePath, 'utf8'))
          : [];

      return { audioFilePath: result.audioFilePath, boundaries };
    } catch (err) {
      lastError = err;
      if (attempt < EDGE_RETRY_DELAYS_MS.length) {
        await sleepWithAbort(EDGE_RETRY_DELAYS_MS[attempt]!, params.signal);
      }
    } finally {
      tts.close();
    }
  }

  throw new AppError('TTS_PROVIDER_FAILED', { provider: 'edge' }, lastError);
}

export const edgeTtsProvider: TtsProvider = {
  id: 'edge',
  capabilities: {
    ssml: true,
    wordTimestamps: true,
    offline: false,
    voices: (lang) =>
      lang === 'vi'
        ? [
            { id: 'vi-VN-HoaiMyNeural', name: 'Hoài My (Nữ)', lang: 'vi', gender: 'female' },
            { id: 'vi-VN-NamMinhNeural', name: 'Nam Minh (Nam)', lang: 'vi', gender: 'male' },
          ]
        : [
            { id: 'en-US-AndrewNeural', name: 'Andrew (Male)', lang: 'en', gender: 'male' },
            { id: 'en-US-AvaNeural', name: 'Ava (Female)', lang: 'en', gender: 'female' },
          ],
  },

  async prepare(): Promise<void> {
    // WebSocket endpoint requires no pre-download.
  },

  async synthesize(req: TtsSynthesizeRequest, signal: AbortSignal): Promise<TtsSynthesizeResult> {
    const voice =
      req.voice?.trim() || (req.lang === 'vi' ? 'vi-VN-HoaiMyNeural' : 'en-US-AndrewNeural');
    const displayTokens =
      req.displayTokens && req.displayTokens.length > 0
        ? req.displayTokens
        : req.displayText.trim().split(/\s+/).filter(Boolean);
    const spokenCounts =
      req.spokenWordCounts && req.spokenWordCounts.length === displayTokens.length
        ? req.spokenWordCounts
        : displayTokens.map(() => 1);

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'promo-edge-'));

    try {
      const chunks = splitLongSpokenText(req.spokenText);
      const outDir = path.dirname(req.outPath);
      mkdirSync(outDir, { recursive: true });

      if (chunks.length === 1) {
        const res = await runSingleEdgeChunk({
          text: chunks[0]!,
          voice,
          lang: req.lang,
          rate: req.rate,
          tags: req.tags,
          tmpDir,
          signal,
        });

        const mp3Path = req.outPath.toLowerCase().endsWith('.mp3')
          ? req.outPath
          : req.outPath.replace(/\.[^.]+$/, '.mp3');
        copyFileSync(res.audioFilePath, mp3Path);
        const durationMs = Math.max(400, await probeAudioDurationMs(mp3Path));

        const words =
          res.boundaries.length > 0
            ? alignSpokenBoundariesToDisplay(displayTokens, spokenCounts, res.boundaries, durationMs)
            : evenWordTimingsFallback(displayTokens, durationMs);

        return {
          durationMs,
          words,
          audioPath: mp3Path,
          approx: res.boundaries.length === 0,
        };
      }

      // Concatenate multi-part long lines (>300 chars) via FFmpeg WAV track.
      const chunkPaths: Array<{ audioPath: string; gapAfterMs: number }> = [];
      const mergedBoundaries: WordTiming[] = [];
      let offsetMs = 0;

      for (let i = 0; i < chunks.length; i++) {
        const partDir = path.join(tmpDir, `part-${i}`);
        mkdirSync(partDir, { recursive: true });
        const partRes = await runSingleEdgeChunk({
          text: chunks[i]!,
          voice,
          lang: req.lang,
          rate: req.rate,
          tags: i === 0 ? req.tags : [],
          tmpDir: partDir,
          signal,
        });

        const partDurMs = Math.max(300, await probeAudioDurationMs(partRes.audioFilePath));
        for (const w of partRes.boundaries) {
          mergedBoundaries.push({
            word: w.word,
            startMs: offsetMs + w.startMs,
            endMs: offsetMs + w.endMs,
          });
        }
        chunkPaths.push({
          audioPath: partRes.audioFilePath,
          gapAfterMs: i < chunks.length - 1 ? 80 : 0,
        });
        offsetMs += partDurMs + (i < chunks.length - 1 ? 80 : 0);
      }

      const wavOut = req.outPath.toLowerCase().endsWith('.wav')
        ? req.outPath
        : req.outPath.replace(/\.[^.]+$/, '.wav');
      const concatRes = await concatVoiceClips(chunkPaths, wavOut, signal);
      const durationMs = Math.max(400, concatRes.durationMs || offsetMs);
      const words =
        mergedBoundaries.length > 0
          ? alignSpokenBoundariesToDisplay(displayTokens, spokenCounts, mergedBoundaries, durationMs)
          : evenWordTimingsFallback(displayTokens, durationMs);

      return {
        durationMs,
        words,
        audioPath: wavOut,
        approx: mergedBoundaries.length === 0,
      };
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  },
};

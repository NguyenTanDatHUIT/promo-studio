import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import { fetch as undiciFetch } from 'undici';
import type { WordTiming } from '../../render/RenderEngine';
import { buildElevenLabsTextAndParams } from '../ssml';
import type { TtsProvider, TtsSynthesizeRequest, TtsSynthesizeResult } from './types';

export interface ElevenLabsAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

export function aggregateCharactersToWords(alignment: ElevenLabsAlignment): {
  words: WordTiming[];
  durationMs: number;
} {
  const { characters, character_start_times_seconds, character_end_times_seconds } = alignment;
  const words: WordTiming[] = [];
  let currentWord = '';
  let wordStartSec = -1;
  let wordEndSec = 0;

  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i] ?? '';
    if (!/\s/.test(ch)) {
      if (currentWord === '') {
        wordStartSec = character_start_times_seconds[i] ?? 0;
      }
      currentWord += ch;
      wordEndSec = character_end_times_seconds[i] ?? wordStartSec + 0.05;
    } else if (currentWord !== '') {
      words.push({
        word: currentWord,
        startMs: Math.round(wordStartSec * 1000),
        endMs: Math.round(wordEndSec * 1000),
      });
      currentWord = '';
      wordStartSec = -1;
    }
  }

  if (currentWord !== '') {
    words.push({
      word: currentWord,
      startMs: Math.round(wordStartSec * 1000),
      endMs: Math.round(wordEndSec * 1000),
    });
  }

  const lastEndSec =
    character_end_times_seconds.length > 0
      ? character_end_times_seconds[character_end_times_seconds.length - 1] ?? 1
      : 1;

  return { words, durationMs: Math.max(200, Math.round(lastEndSec * 1000)) };
}

export function estimateElevenLabsCharacters(lines: readonly string[]): number {
  return lines.reduce((sum, line) => sum + line.trim().length, 0);
}

export function createElevenLabsProvider(getApiKey: () => string | null): TtsProvider {
  return {
    id: 'elevenlabs',
    capabilities: {
      ssml: true,
      wordTimestamps: true,
      offline: false,
      voices: () => [
        { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George (Multilingual)', lang: 'en', gender: 'male' },
        { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah (Multilingual)', lang: 'vi', gender: 'female' },
      ],
    },

    async prepare(): Promise<void> {
      const key = getApiKey()?.trim();
      if (!key) {
        throw new AppError('TTS_KEY_INVALID');
      }
    },

    async synthesize(req: TtsSynthesizeRequest, signal: AbortSignal): Promise<TtsSynthesizeResult> {
      const apiKey = getApiKey()?.trim();
      if (!apiKey) {
        throw new AppError('TTS_KEY_INVALID');
      }

      const voiceId = req.voice?.trim() || 'JBFqnCBsd6RMkjVDRZzb';
      const payloadParams = buildElevenLabsTextAndParams({
        text: req.spokenText,
        rate: req.rate,
        tags: req.tags,
      });

      const response = await undiciFetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`,
        {
          method: 'POST',
          signal,
          headers: {
            'xi-api-key': apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            text: payloadParams.text,
            model_id: 'eleven_multilingual_v2',
            voice_settings: {
              stability: payloadParams.stability,
              similarity_boost: 0.8,
              style: 0.15,
              speed: payloadParams.speed,
            },
          }),
        },
      );

      if (response.status === 401 || response.status === 403) {
        throw new AppError('TTS_KEY_INVALID');
      }
      if (!response.ok) {
        throw new AppError('TTS_PROVIDER_FAILED', { status: response.status, provider: 'elevenlabs' });
      }

      const data = (await response.json()) as {
        audio_base64: string;
        alignment: ElevenLabsAlignment;
      };

      const outMp3 = req.outPath.toLowerCase().endsWith('.mp3')
        ? req.outPath
        : req.outPath.replace(/\.[^.]+$/, '.mp3');
      mkdirSync(path.dirname(outMp3), { recursive: true });
      writeFileSync(outMp3, Buffer.from(data.audio_base64, 'base64'));

      const { words, durationMs } = aggregateCharactersToWords(data.alignment);
      return {
        durationMs,
        words,
        audioPath: outMp3,
        approx: false,
      };
    },
  };
}

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import type { WordTiming } from '../../render/RenderEngine';
import type { TtsProvider, TtsSynthesizeRequest, TtsSynthesizeResult } from './types';

const MOCK_SAMPLE_RATE = 48_000;
const MOCK_WORDS_PER_SEC = 2.6;
const MOCK_MIN_DURATION_MS = 1200;

export function encodePcm16MonoWav(samples: Float32Array, sampleRate = MOCK_SAMPLE_RATE): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buffer;
}

function buildMockWordTimings(tokens: string[], durationMs: number): WordTiming[] {
  if (tokens.length === 0) return [];
  const slotMs = durationMs / tokens.length;
  return tokens.map((word, index) => {
    const startMs = Math.round(index * slotMs);
    const endMs = Math.min(durationMs, Math.max(startMs + 30, Math.round((index + 1) * slotMs - 10)));
    return { word, startMs, endMs };
  });
}

function generateWordModulatedTone(durationMs: number, words: WordTiming[]): Float32Array {
  const durationSec = durationMs / 1000;
  const totalSamples = Math.max(1, Math.round(durationSec * MOCK_SAMPLE_RATE));
  const samples = new Float32Array(totalSamples);
  let phase = 0;
  let wordIndex = 0;

  for (let i = 0; i < totalSamples; i++) {
    const tMs = (i / MOCK_SAMPLE_RATE) * 1000;
    while (wordIndex < words.length && tMs > words[wordIndex]!.endMs) {
      wordIndex++;
    }
    const active =
      wordIndex < words.length &&
      tMs >= words[wordIndex]!.startMs &&
      tMs <= words[wordIndex]!.endMs
        ? words[wordIndex]!
        : null;

    let amplitude = 0.04;
    let freqHz = 220;
    if (active) {
      const span = Math.max(30, active.endMs - active.startMs);
      const localProgress = (tMs - active.startMs) / span;
      const env = Math.sin(Math.PI * Math.max(0, Math.min(1, localProgress)));
      amplitude = 0.06 + 0.14 * env;
      freqHz = 240 + (wordIndex % 5) * 24;
    }

    phase += (2 * Math.PI * freqHz) / MOCK_SAMPLE_RATE;
    samples[i] = amplitude * Math.sin(phase);
  }
  return samples;
}

export const mockTtsProvider: TtsProvider = {
  id: 'mock',
  capabilities: {
    ssml: false,
    wordTimestamps: true,
    offline: true,
    voices: (lang) => [
      {
        id: lang === 'vi' ? 'mock-vi-default' : 'mock-en-default',
        name: lang === 'vi' ? 'Mock Vietnamese' : 'Mock English',
        lang,
        gender: 'neutral',
      },
    ],
  },

  async prepare(): Promise<void> {
    // Always ready offline.
  },

  async synthesize(req: TtsSynthesizeRequest, signal: AbortSignal): Promise<TtsSynthesizeResult> {
    if (signal.aborted) {
      throw new AppError('RENDER_CANCELLED');
    }

    const displayTokens =
      req.displayTokens && req.displayTokens.length > 0
        ? req.displayTokens
        : req.displayText.trim().split(/\s+/).filter(Boolean);
    const spokenCount = Math.max(1, req.spokenText.trim().split(/\s+/).filter(Boolean).length);
    const rate = Math.max(0.7, Math.min(1.5, req.rate || 1.0));
    const pauseExtraMs = req.tags.reduce(
      (sum, tag) => (tag.t === 'pause' ? sum + tag.ms : sum),
      0,
    );

    const durationMs = Math.max(
      MOCK_MIN_DURATION_MS,
      Math.round((spokenCount / (MOCK_WORDS_PER_SEC * rate)) * 1000 + pauseExtraMs),
    );

    const words = buildMockWordTimings(displayTokens, durationMs);
    const wavPath = req.outPath.toLowerCase().endsWith('.wav')
      ? req.outPath
      : req.outPath.replace(/\.[^.]+$/, '.wav');

    mkdirSync(path.dirname(wavPath), { recursive: true });
    const samples = generateWordModulatedTone(durationMs, words);
    writeFileSync(wavPath, encodePcm16MonoWav(samples, MOCK_SAMPLE_RATE));

    return {
      durationMs,
      words,
      ...(req.segments ? { segments: req.segments } : {}),
      audioPath: wavPath,
      approx: false,
    };
  },
};

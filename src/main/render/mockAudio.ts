import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { WordTiming } from './RenderEngine';

export function generateMockSpeechWav(
  outPath: string,
  durationSec: number,
  words: WordTiming[],
): string {
  mkdirSync(path.dirname(outPath), { recursive: true });

  const sampleRate = 48000;
  const numChannels = 2;
  const bitsPerSample = 16;
  const totalSamples = Math.round(durationSec * sampleRate);
  const dataByteLength = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataByteLength);

  // Standard RIFF/WAVE PCM header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataByteLength, 40);

  let wordIdx = 0;
  for (let i = 0; i < totalSamples; i++) {
    const tSec = i / sampleRate;
    const tMs = tSec * 1000;

    while (wordIdx < words.length && words[wordIdx]!.endMs < tMs) {
      wordIdx++;
    }
    const activeWord = words[wordIdx];
    const inWord =
      activeWord !== undefined && tMs >= activeWord.startMs && tMs <= activeWord.endMs;

    // Gentle deterministic background pad + soft syllable pulse during spoken words
    const pad = Math.sin(2 * Math.PI * 196 * tSec) * 0.04;
    let voice = 0;
    if (inWord && activeWord) {
      const span = Math.max(1, activeWord.endMs - activeWord.startMs);
      const local = (tMs - activeWord.startMs) / span;
      const env = Math.sin(Math.PI * Math.min(1, Math.max(0, local)));
      const freq = 330 + (wordIdx % 5) * 35;
      voice = Math.sin(2 * Math.PI * freq * tSec) * 0.22 * env;
    }

    const sampleFloat = Math.max(-0.95, Math.min(0.95, pad + voice));
    const sampleInt = Math.round(sampleFloat * 32767);
    const offset = 44 + i * 4;
    buffer.writeInt16LE(sampleInt, offset);
    buffer.writeInt16LE(sampleInt, offset + 2);
  }

  writeFileSync(outPath, buffer);
  return outPath;
}

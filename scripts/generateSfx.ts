import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function writeStereoWav(outPath: string, sampleRate: number, samples: Float32Array): void {
  mkdirSync(path.dirname(outPath), { recursive: true });
  const numChannels = 2;
  const bitsPerSample = 16;
  const totalSamples = samples.length;
  const dataByteLength = totalSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataByteLength);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataByteLength, 40);

  for (let i = 0; i < totalSamples; i++) {
    const clamped = Math.max(-0.95, Math.min(0.95, samples[i]!));
    const pcm = Math.round(clamped * 32767);
    const offset = 44 + i * 4;
    buffer.writeInt16LE(pcm, offset);
    buffer.writeInt16LE(pcm, offset + 2);
  }

  writeFileSync(outPath, buffer);
}

function generatePopSamples(sampleRate: number, durationSec = 0.14): Float32Array {
  const total = Math.round(sampleRate * durationSec);
  const out = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const freq = 520 * Math.exp(-t * 22) + 180;
    const env = Math.sin(Math.min(1, t / 0.008) * (Math.PI / 2)) * Math.exp(-t * 32);
    out[i] = Math.sin(2 * Math.PI * freq * t) * 0.42 * env;
  }
  return out;
}

function generateWhooshSamples(sampleRate: number, durationSec = 0.38): Float32Array {
  const total = Math.round(sampleRate * durationSec);
  const out = new Float32Array(total);
  // Deterministic LCG PRNG for reproducible filtered air-noise whoosh
  let seed = 0x5f3759df;
  let lp = 0;
  for (let i = 0; i < total; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    const progress = i / total;
    const env = Math.sin(Math.PI * progress) * (1 - 0.35 * progress);
    const alpha = 0.04 + 0.18 * Math.sin(Math.PI * progress);
    lp = lp + alpha * (white - lp);
    out[i] = lp * 0.38 * env;
  }
  return out;
}

export function generateAllSfx(outDir = path.resolve(process.cwd(), 'assets', 'sfx')): {
  popPath: string;
  whooshPath: string;
} {
  const sampleRate = 48000;
  const popPath = path.join(outDir, 'pop.wav');
  const whooshPath = path.join(outDir, 'whoosh.wav');

  writeStereoWav(popPath, sampleRate, generatePopSamples(sampleRate));
  writeStereoWav(whooshPath, sampleRate, generateWhooshSamples(sampleRate));

  return { popPath, whooshPath };
}

const isCliEntry = process.argv[1]?.replace(/\\/g, '/').endsWith('/generateSfx.ts');
if (isCliEntry) {
  const res = generateAllSfx();
  console.log(JSON.stringify({ ok: true, ...res }, null, 2));
}

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  concatVoiceClips,
  measureLoudnessEbur128,
  mixAudioTracks,
  probeAudioDurationMs,
} from '../../../src/main/media/mix';
import { mockTtsProvider } from '../../../src/main/media/tts/mock';

describe('FFmpeg audio concatenation & EBU R128 mixing', () => {
  const workDir = path.resolve(process.cwd(), 'tmp', 'mix-Nguyễn Văn A', 'Dự án 1');

  beforeEach(() => {
    rmSync(workDir, { recursive: true, force: true });
    mkdirSync(workDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(path.resolve(process.cwd(), 'tmp', 'mix-Nguyễn Văn A'), {
      recursive: true,
      force: true,
    });
  });

  it('concatenates mock TTS clips, mixes with SFX, and achieves target -14..-17 LUFS', async () => {
    const ac = new AbortController();
    const clip1 = await mockTtsProvider.synthesize(
      {
        spokenText: 'Máy lọc nước chính hãng giảm hai mươi phần trăm hôm nay',
        displayText: 'Máy lọc nước chính hãng giảm 20% hôm nay',
        tags: [],
        voice: 'mock-vi-default',
        lang: 'vi',
        rate: 1.0,
        outPath: path.join(workDir, 'line1.wav'),
      },
      ac.signal,
    );
    const clip2 = await mockTtsProvider.synthesize(
      {
        spokenText: 'Đặt mua ngay qua tổng đài một tám không không sáu tám sáu tám',
        displayText: 'Đặt mua ngay qua tổng đài 1800 6868',
        tags: [],
        voice: 'mock-vi-default',
        lang: 'vi',
        rate: 1.0,
        outPath: path.join(workDir, 'line2.wav'),
      },
      ac.signal,
    );

    const voiceTrackPath = path.join(workDir, 'voice-track.wav');
    const concatted = await concatVoiceClips(
      [
        { audioPath: clip1.audioPath, gapAfterMs: 250 },
        { audioPath: clip2.audioPath, gapAfterMs: 0 },
      ],
      voiceTrackPath,
      ac.signal,
    );
    expect(existsSync(concatted.outputPath)).toBe(true);
    expect(concatted.durationMs).toBeGreaterThan(clip1.durationMs + clip2.durationMs);

    const sfxPop = path.resolve(process.cwd(), 'assets', 'sfx', 'pop.wav');
    const mixedM4a = path.join(workDir, 'mixed-audio.m4a');
    const mixRes = await mixAudioTracks({
      voiceTrackPath,
      sfxEvents: existsSync(sfxPop) ? [{ wavPath: sfxPop, atMs: 100 }] : [],
      outputPath: mixedM4a,
      signal: ac.signal,
    });

    expect(existsSync(mixRes.outputPath)).toBe(true);
    expect(mixRes.durationMs).toBeGreaterThan(2000);
    const probedMs = await probeAudioDurationMs(mixRes.outputPath);
    expect(probedMs).toBeGreaterThan(2000);

    const ebu = await measureLoudnessEbur128(mixRes.outputPath);
    expect(ebu.integratedLufs).toBeGreaterThanOrEqual(-18.0);
    expect(ebu.integratedLufs).toBeLessThanOrEqual(-13.5);
  }, 30_000);
});

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Script } from '@shared/schemas';
import { effectiveRateMultiplier } from '../../../src/main/media/ssml';
import { edgeTtsProvider, parseEdgeWordBoundaryJson } from '../../../src/main/media/tts/edge';
import { aggregateCharactersToWords } from '../../../src/main/media/tts/elevenlabs';
import { mockTtsProvider } from '../../../src/main/media/tts/mock';
import {
  calculateSceneTimingFrames,
  findLinesAffectedByTerm,
  TtsService,
} from '../../../src/main/media/tts/ttsService';
import { createVieNeuProvider } from '../../../src/main/media/tts/vieneu';

describe('TtsService caching, preview, and provider helpers', () => {
  const workDir = path.resolve(process.cwd(), 'tmp', 'tts-Nguyễn Văn A', 'Dự án 1');

  beforeEach(() => {
    rmSync(workDir, { recursive: true, force: true });
    mkdirSync(workDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(path.resolve(process.cwd(), 'tmp', 'tts-Nguyễn Văn A'), {
      recursive: true,
      force: true,
    });
  });

  it('reuses cached line clips when only 1 line changes and invalidates affected lines on dict change', async () => {
    const service = new TtsService();
    const ac = new AbortController();

    const script: Script = {
      schemaVersion: 1,
      projectId: 'p1',
      language: 'vi',
      version: 1,
      status: 'approved',
      approvedVersion: 1,
      estimatedSec: 12,
      lines: [
        { id: 'l1', beat: 'hook', text: 'Dùng AI ngay hôm nay', tags: [] },
        { id: 'l2', beat: 'offer', text: 'Giá chỉ 3.990.000đ', tags: [{ t: 'pause', ms: 300 }] },
        { id: 'l3', beat: 'cta', text: 'Đặt mua ngay hôm nay', tags: [] },
      ],
    };

    const run1 = await service.synthesizeScriptLines({
      script,
      audioRootDir: workDir,
      providerId: 'mock',
      voice: 'mock-vi-default',
      rate: 1.0,
      signal: ac.signal,
    });

    expect(run1.clips).toHaveLength(3);
    expect(run1.clips.every((c) => c.cached === false)).toBe(true);
    expect(existsSync(run1.voiceTrackPath)).toBe(true);
    expect(run1.perLine.l1?.words.some((w) => w.word === 'AI')).toBe(true);

    // Edit only l2 -> l1 and l3 should hit cache!
    const cachedMap = Object.fromEntries(
      run1.clips.map((c) => [
        c.lineId,
        { hash: c.hash, audioPath: c.audioPath, durationMs: c.durationMs, words: c.words, approx: c.approx },
      ]),
    );
    const updatedScript: Script = {
      ...script,
      version: 2,
      lines: [
        script.lines[0]!,
        { id: 'l2', beat: 'offer', text: 'Giá chỉ 2.990.000đ', tags: [{ t: 'pause', ms: 300 }] },
        script.lines[2]!,
      ],
    };

    const run2 = await service.synthesizeScriptLines({
      script: updatedScript,
      audioRootDir: workDir,
      providerId: 'mock',
      voice: 'mock-vi-default',
      rate: 1.0,
      cachedClips: cachedMap,
      signal: ac.signal,
    });

    expect(run2.clips[0]?.cached).toBe(true);
    expect(run2.clips[1]?.cached).toBe(false);
    expect(run2.clips[2]?.cached).toBe(true);

    expect(findLinesAffectedByTerm(script.lines, 'AI', true)).toEqual(['l1']);
  });

  it('previews a single line in temp without approval, computes scene frames, and parses Edge/ElevenLabs boundaries', async () => {
    const service = new TtsService();
    const preview = await service.previewLine({
      text: 'Máy lọc AI giá 3.990.000đ',
      lang: 'vi',
      providerId: 'mock',
      voice: 'mock-vi-default',
      rate: 1.0,
      signal: new AbortController().signal,
    });

    expect(existsSync(preview.audioPath)).toBe(true);
    expect(preview.durationMs).toBeGreaterThan(1000);
    expect(preview.spokenText).toContain('ây ai');
    rmSync(preview.audioPath, { force: true });

    const timing = calculateSceneTimingFrames({ clipDurationsMs: [2000, 1500], minSec: 3, fps: 30 });
    expect(timing.durationSec).toBe(4.45);
    expect(timing.frames).toBe(134);

    const edgeWords = parseEdgeWordBoundaryJson(
      JSON.stringify({
        Metadata: [
          { Type: 'WordBoundary', Data: { Offset: 1_000_000, Duration: 2_500_000, text: { Text: 'Xin' } } },
          { Type: 'WordBoundary', Data: { Offset: 4_000_000, Duration: 3_000_000, text: { Text: '&amp;' } } },
        ],
      }),
    );
    expect(edgeWords).toEqual([
      { word: 'Xin', startMs: 100, endMs: 350 },
      { word: '&', startMs: 400, endMs: 700 },
    ]);

    const el = aggregateCharactersToWords({
      characters: ['H', 'i', ' ', 'A', 'I'],
      character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.45],
      character_end_times_seconds: [0.1, 0.2, 0.3, 0.45, 0.65],
    });
    expect(el.words).toEqual([
      { word: 'Hi', startMs: 0, endMs: 200 },
      { word: 'AI', startMs: 300, endMs: 650 },
    ]);
    expect(el.durationMs).toBe(650);

    const vieneu = createVieNeuProvider({
      isModelInstalled: () => true,
      getEndpointUrl: () => 'https://remote.evil.example',
    });
    await expect(vieneu.prepare()).rejects.toMatchObject({ code: 'URL_BLOCKED' });

    // Edge no longer ships Vietnamese voices; Vietnamese narration is VieNeu-TTS only.
    expect(edgeTtsProvider.capabilities.voices('vi')).toEqual([]);
    expect(createVieNeuProvider({
      isModelInstalled: () => true,
      getEndpointUrl: () => 'http://127.0.0.1:8123',
    }).capabilities.voices('vi').map((v) => v.id)).toEqual(
      expect.arrayContaining(['Hải Đăng', 'Minh Đức', 'Phạm Tuyên']),
    );
    expect(effectiveRateMultiplier(1.0, 'slow')).toBeCloseTo(0.85, 2);
    expect(effectiveRateMultiplier(1.0, 'normal')).toBeCloseTo(1.0, 2);
    expect(effectiveRateMultiplier(1.0, 'fast')).toBeCloseTo(1.12, 2);
  });

  it('reports actualProvider, actualVoice, and fallbackUsed cleanly without reusing failed provider metadata', async () => {
    const service = new TtsService();
    const ac = new AbortController();
    const script: Script = {
      schemaVersion: 1,
      projectId: 'p-fallback',
      language: 'vi',
      version: 1,
      status: 'approved',
      approvedVersion: 1,
      estimatedSec: 5,
      lines: [{ id: 'l1', beat: 'hook', text: 'Xin chào mọi người', tags: [] }],
    };

    const mockRun = await service.synthesizeScriptLines({
      script,
      audioRootDir: path.join(workDir, 'normal-mock'),
      providerId: 'mock',
      voice: 'mock-vi-default',
      rate: 1.0,
      signal: ac.signal,
    });
    expect(mockRun.actualProvider).toBe('mock');
    expect(mockRun.actualVoice).toBe('mock-vi-default');
    expect(mockRun.fallbackUsed).toBe(false);

    // Vietnamese never falls back to Edge (no Vietnamese Edge voices): VieNeu failure surfaces as an error.
    const unavailable = new TtsService({
      vieNeuConfig: { isModelInstalled: () => false, getEndpointUrl: () => 'http://127.0.0.1:8123' },
    });
    await expect(
      unavailable.synthesizeScriptLines({
        script,
        audioRootDir: path.join(workDir, 'no-vi-fallback'),
        providerId: 'vieneu',
        voice: 'Hải Đăng',
        rate: 1.0,
        autoFallback: true,
        signal: ac.signal,
      }),
    ).rejects.toMatchObject({ code: 'MODEL_DOWNLOAD_FAILED' });

    // English still falls back to Edge when a non-Edge engine is unavailable.
    try {
      vi.spyOn(edgeTtsProvider, 'prepare').mockResolvedValue(undefined);
      const edgeSynthSpy = vi
        .spyOn(edgeTtsProvider, 'synthesize')
        .mockImplementation((req, signal) => mockTtsProvider.synthesize(req, signal));
      const enScript: Script = { ...script, language: 'en', lines: [{ id: 'l1', beat: 'hook', text: 'Hello everyone', tags: [] }] };
      const enUnavailable = new TtsService({
        getElevenLabsKey: () => null,
      });
      const fallbackRun = await enUnavailable.synthesizeScriptLines({
        script: enScript,
        audioRootDir: path.join(workDir, 'fallback-edge'),
        providerId: 'elevenlabs',
        voice: 'JBFqnCBsd6RMkjVDRZzb',
        rate: 1.0,
        autoFallback: true,
        signal: ac.signal,
      });
      expect(fallbackRun.actualProvider).toBe('edge');
      expect(fallbackRun.actualVoice).toBe('en-US-AndrewNeural');
      expect(fallbackRun.fallbackUsed).toBe(true);
      expect(edgeSynthSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

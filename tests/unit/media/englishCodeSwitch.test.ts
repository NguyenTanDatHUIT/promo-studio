import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '@shared/errors';
import type { Script } from '@shared/schemas';
import {
  alignLineWords,
  computeLineTtsHash,
  isMultilingualEdgeVoice,
  mockTtsProvider,
  probeAudioDurationMs,
  resolveMatchedEnglishVoice,
  segmentViWithEnglish,
  shouldSegmentCodeSwitch,
  synthesizeCodeSwitchSegments,
  TtsService,
  type TtsProvider,
  type TtsSynthesizeRequest,
} from '../../../src/main/media';

describe('Auto-English Vietnamese Code-Switch Segmentation & TTS', () => {
  const workDir = path.resolve(process.cwd(), 'tmp', 'vitest-codeswitch');

  beforeEach(() => {
    rmSync(workDir, { recursive: true, force: true });
    mkdirSync(workDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('segments mixed Vietnamese + English while prioritizing normalization, dictionary, and overrides', () => {
    const res = segmentViWithEnglish(
      'Máy lọc Aqua Pure dùng AI giá 3.990.000đ trên CapCut Studio Workflow với app online.',
    );

    expect(res.autoEnglishTerms).toEqual(['Aqua', 'Pure', 'CapCut', 'Studio', 'Workflow']);
    expect(res.segments).toEqual([
      { lang: 'vi', text: 'Máy lọc' },
      { lang: 'en', text: 'Aqua Pure' },
      { lang: 'vi', text: 'dùng ây ai giá ba triệu chín trăm chín mươi nghìn đồng trên' },
      { lang: 'en', text: 'CapCut Studio Workflow' },
      { lang: 'vi', text: 'với áp on-lai.' },
    ]);

    // Dedupes repeated English words and excludes ALL-CAPS guessed acronyms
    const repeated = segmentViWithEnglish('Với Aqua, chọn Aqua ZXQP ngay!');
    expect(repeated.autoEnglishTerms).toEqual(['Aqua']);
    expect(repeated.unresolved.some((u) => u.term === 'ZXQP' && u.kind === 'guessed_acronym')).toBe(
      true,
    );
    expect(repeated.segments.every((s) => !s.text.includes('ZXQP'))).toBe(true);

    // Project overrides take full priority over auto_english segmentation
    const overridden = segmentViWithEnglish('Dùng CapCut Studio mỗi ngày', {
      projectOverrides: [{ term: 'CapCut', spoken: 'cáp cắt' }],
    });
    expect(overridden.autoEnglishTerms).toEqual(['Studio']);
    expect(overridden.segments).toEqual([
      { lang: 'vi', text: 'Dùng cáp cắt' },
      { lang: 'en', text: 'Studio' },
      { lang: 'vi', text: 'mỗi ngày' },
    ]);
  });

  it('differentiates computeLineTtsHash by englishMode and routes providers properly', () => {
    const base = {
      spokenText: 'Dùng Aqua mỗi ngày',
      tags: [] as const,
      voice: 'vi-VN-HoaiMyNeural',
      rate: 1.0,
      providerId: 'edge' as const,
      modelVersion: 'v1',
    };
    const hAuto = computeLineTtsHash({ ...base, englishMode: 'auto_english' });
    const hPhonetic = computeLineTtsHash({ ...base, englishMode: 'vietnamese_phonetic' });
    expect(hAuto).not.toBe(hPhonetic);

    expect(resolveMatchedEnglishVoice('vi-VN-HoaiMyNeural')).toBe('en-US-JennyNeural');
    expect(resolveMatchedEnglishVoice('vi-VN-NamMinhNeural')).toBe('en-US-GuyNeural');
    expect(resolveMatchedEnglishVoice('vieneu-vi-north-female')).toBe('en-US-JennyNeural');
    expect(resolveMatchedEnglishVoice('vieneu-vi-south-male')).toBe('en-US-GuyNeural');

    expect(isMultilingualEdgeVoice('en-US-AvaMultilingualNeural')).toBe(true);
    expect(isMultilingualEdgeVoice('vi-VN-HoaiMyNeural')).toBe(false);

    const mixedSegs = [
      { lang: 'vi' as const, text: 'Dùng' },
      { lang: 'en' as const, text: 'Aqua' },
    ];
    expect(
      shouldSegmentCodeSwitch({
        lang: 'vi',
        englishMode: 'auto_english',
        segments: mixedSegs,
        providerId: 'edge',
        voice: 'vi-VN-HoaiMyNeural',
      }),
    ).toBe(true);
    expect(
      shouldSegmentCodeSwitch({
        lang: 'vi',
        englishMode: 'auto_english',
        segments: mixedSegs,
        providerId: 'edge',
        voice: 'en-US-AvaMultilingualNeural',
      }),
    ).toBe(false);
    expect(
      shouldSegmentCodeSwitch({
        lang: 'vi',
        englishMode: 'auto_english',
        segments: mixedSegs,
        providerId: 'elevenlabs',
        voice: 'EXAVITQu4vr4xnSDxMaL',
      }),
    ).toBe(false);
    expect(
      shouldSegmentCodeSwitch({
        lang: 'vi',
        englishMode: 'auto_english',
        segments: mixedSegs,
        providerId: 'vieneu',
        voice: 'vieneu-vi-north-female',
      }),
    ).toBe(true);
    expect(
      shouldSegmentCodeSwitch({
        lang: 'vi',
        englishMode: 'vietnamese_phonetic',
        segments: mixedSegs,
        providerId: 'edge',
        voice: 'vi-VN-HoaiMyNeural',
      }),
    ).toBe(false);
  });

  it(
    'stitches multi-segment clips with FFmpeg acrossfade and remaps WordTiming offsets to displayTokens',
    async () => {
    const lineText = 'Dùng Aqua Pure giá 3.990.000đ ngay.';
    const seg = segmentViWithEnglish(lineText);
    const calls: Array<{ lang: string; voice: string; text: string }> = [];

    const makeStubProvider = (id: 'edge' | 'vieneu'): TtsProvider => ({
      id,
      capabilities: mockTtsProvider.capabilities,
      async prepare() {},
      async synthesize(req: TtsSynthesizeRequest, signal: AbortSignal) {
        calls.push({ lang: req.lang, voice: req.voice, text: req.spokenText });
        return await mockTtsProvider.synthesize(req, signal);
      },
    });

    const outWav = path.join(workDir, 'stitched.wav');
    const ac = new AbortController();
    const stitched = await synthesizeCodeSwitchSegments({
      segments: seg.segments,
      viProvider: makeStubProvider('edge'),
      enProvider: makeStubProvider('edge'),
      viVoice: 'vi-VN-HoaiMyNeural',
      enVoice: 'en-US-JennyNeural',
      rate: 1.0,
      tags: [],
      outPath: outWav,
      signal: ac.signal,
    });

    expect(calls).toEqual([
      { lang: 'vi', voice: 'vi-VN-HoaiMyNeural', text: 'Dùng' },
      { lang: 'en', voice: 'en-US-JennyNeural', text: 'Aqua Pure' },
      {
        lang: 'vi',
        voice: 'vi-VN-HoaiMyNeural',
        text: 'giá ba triệu chín trăm chín mươi nghìn đồng ngay',
      },
    ]);

    expect(existsSync(stitched.audioPath)).toBe(true);
    expect(statSync(stitched.audioPath).size).toBeGreaterThan(1000);
    const probedMs = await probeAudioDurationMs(stitched.audioPath);
    expect(probedMs).toBeGreaterThan(2000);
    expect(Math.abs(probedMs - stitched.durationMs)).toBeLessThan(120);

    // Spoken word timings must be monotonically increasing and bounded within stitched duration
    expect(stitched.spokenWords.length).toBeGreaterThanOrEqual(11);
    for (let i = 0; i < stitched.spokenWords.length; i++) {
      const w = stitched.spokenWords[i]!;
      expect(w.startMs).toBeGreaterThanOrEqual(0);
      expect(w.endMs).toBeGreaterThan(w.startMs);
      expect(w.endMs).toBeLessThanOrEqual(stitched.durationMs);
      if (i > 0) {
        expect(w.startMs).toBeGreaterThanOrEqual(stitched.spokenWords[i - 1]!.endMs);
      }
    }

    // Map spoken timings back to original display tokens ("Dùng", "Aqua", "Pure", "giá", "3.990.000đ", "ngay.")
    const aligned = await alignLineWords({
      displayTokens: seg.displayTokens,
      spokenText: seg.spokenText,
      spokenWordCounts: seg.spokenWordCounts,
      providerWords: stitched.spokenWords,
      durationMs: stitched.durationMs,
      signal: ac.signal,
    });

    expect(aligned.approx).toBe(false);
    expect(aligned.words.map((w) => w.word)).toEqual(seg.displayTokens);
    for (let i = 0; i < aligned.words.length; i++) {
      const w = aligned.words[i]!;
      expect(w.endMs).toBeGreaterThan(w.startMs);
      expect(w.endMs).toBeLessThanOrEqual(stitched.durationMs);
      if (i > 0) {
        expect(w.startMs).toBeGreaterThanOrEqual(aligned.words[i - 1]!.endMs);
      }
    }
  },
  15_000,
  );

  it(
    'gracefully falls back to Vietnamese voice when English Edge provider is offline',
    async () => {
    const seg = segmentViWithEnglish('Trải nghiệm Studio Pro ngay hôm nay');
    const calls: Array<{ lang: string; voice: string }> = [];

    const viProvider: TtsProvider = {
      id: 'vieneu',
      capabilities: mockTtsProvider.capabilities,
      async prepare() {},
      async synthesize(req, signal) {
        calls.push({ lang: req.lang, voice: req.voice });
        return await mockTtsProvider.synthesize(req, signal);
      },
    };
    const offlineEnProvider: TtsProvider = {
      id: 'edge',
      capabilities: mockTtsProvider.capabilities,
      async prepare() {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'edge' });
      },
      async synthesize() {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'edge' });
      },
    };

    const outWav = path.join(workDir, 'offline-fallback.wav');
    const res = await synthesizeCodeSwitchSegments({
      segments: seg.segments,
      viProvider,
      enProvider: offlineEnProvider,
      viVoice: 'vieneu-vi-north-female',
      enVoice: 'en-US-JennyNeural',
      rate: 1.0,
      tags: [],
      outPath: outWav,
      signal: new AbortController().signal,
    });

    expect(existsSync(res.audioPath)).toBe(true);
    expect(res.warnings.some((w) => w.includes('en-US-JennyNeural'))).toBe(true);
    expect(calls).toHaveLength(3);
    expect(calls.every((c) => c.voice === 'vieneu-vi-north-female')).toBe(true);
  },
  15_000,
  );

  it('preserves synthetic segment metadata on mock provider in TtsService previewLine and synthesizeScriptLines', async () => {
    const service = new TtsService();
    const ac = new AbortController();

    const preview = await service.previewLine({
      text: 'Máy lọc Aqua Pure chỉ 3.990.000đ',
      lang: 'vi',
      providerId: 'mock',
      voice: 'mock-vi-default',
      rate: 1.0,
      signal: ac.signal,
    });

    expect(preview.autoEnglishTerms).toEqual(['Aqua', 'Pure']);
    expect(preview.unresolved).toEqual([]);
    expect(preview.segments).toEqual([
      { lang: 'vi', text: 'Máy lọc' },
      { lang: 'en', text: 'Aqua Pure' },
      { lang: 'vi', text: 'chỉ ba triệu chín trăm chín mươi nghìn đồng' },
    ]);
    rmSync(preview.audioPath, { force: true });

    const script: Script = {
      schemaVersion: 1,
      projectId: 'p-cs',
      language: 'vi',
      version: 1,
      status: 'approved',
      approvedVersion: 1,
      estimatedSec: 12,
      lines: [
        { id: 'l1', beat: 'hook', text: 'Trải nghiệm CapCut Studio ngay!', tags: [] },
        { id: 'l2', beat: 'offer', text: 'Chỉ 3.990.000đ mỗi tháng.', tags: [] },
        { id: 'l3', beat: 'cta', text: 'Đặt mua ngay hôm nay.', tags: [] },
      ],
    };

    const synth = await service.synthesizeScriptLines({
      script,
      audioRootDir: workDir,
      providerId: 'mock',
      voice: 'mock-vi-default',
      rate: 1.0,
      signal: ac.signal,
    });

    expect(synth.clips[0]?.autoEnglishTerms).toEqual(['CapCut', 'Studio']);
    expect(synth.clips[0]?.segments).toEqual([
      { lang: 'vi', text: 'Trải nghiệm' },
      { lang: 'en', text: 'CapCut Studio' },
      { lang: 'vi', text: 'ngay' },
    ]);
  });
});

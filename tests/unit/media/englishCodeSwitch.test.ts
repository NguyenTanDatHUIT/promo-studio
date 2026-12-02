import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Script } from '@shared/schemas';
import {
  computeLineTtsHash,
  segmentViWithEnglish,
  TtsService,
} from '../../../src/main/media';

describe('Auto-English Vietnamese segmentation metadata & TTS', () => {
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

  it('differentiates computeLineTtsHash by englishMode', () => {
    const base = {
      spokenText: 'Dùng Aqua mỗi ngày',
      tags: [] as const,
      voice: 'Hải Đăng',
      rate: 1.0,
      providerId: 'vieneu' as const,
      modelVersion: 'v1',
    };
    const hAuto = computeLineTtsHash({ ...base, englishMode: 'auto_english' });
    const hPhonetic = computeLineTtsHash({ ...base, englishMode: 'vietnamese_phonetic' });
    expect(hAuto).not.toBe(hPhonetic);
  });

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

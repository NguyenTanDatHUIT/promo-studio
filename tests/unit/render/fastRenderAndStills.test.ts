import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCHEMA_VERSION } from '@shared/schemas';
import { composeProjectHtml } from '../../../src/main/render/composeHtml';
import {
  clearEncoderProbeCache,
  getSoftwareH264Encoder,
  selectBestH264Encoder,
} from '../../../src/main/render/encoderProbe';
import { generateMockSpeechWav } from '../../../src/main/render/mockAudio';
import { PlaywrightFfmpegEngine } from '../../../src/main/render/playwrightFfmpegEngine';
import type { ComposeRequest, RenderEngine } from '../../../src/main/render/RenderEngine';
import { captureSceneStills } from '../../../src/main/render/stills';
import { getFfmpegPath, getFfprobePath } from '../../../src/main/util/paths';

function buildShortTestRequest(workDir: string, overrides?: Partial<ComposeRequest>): ComposeRequest {
  const audioPath = path.join(workDir, 'mix.wav');
  generateMockSpeechWav(audioPath, 3, [
    { word: 'Xin', startMs: 100, endMs: 400 },
    { word: 'chào', startMs: 450, endMs: 900 },
    { word: 'bạn', startMs: 950, endMs: 1500 },
  ]);

  return {
    workDir,
    includeSampleAssets: true,
    format: '9:16',
    storyboard: {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'fast-render-test',
      scriptVersion: 1,
      themeId: 'clean-blue',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc-hook',
          sceneType: 'HookTitle',
          lineIds: ['l1'],
          props: {
            kicker: 'Test Draft',
            headline: 'Chất lượng cao',
            emphasisWords: ['cao'],
            assetId: 'hero-bg',
          },
          assetIds: [],
          transitionIn: 'fade',
        },
        {
          id: 'sc-hero',
          sceneType: 'ProductHero',
          lineIds: ['l2'],
          props: {
            productName: 'Sản phẩm mẫu',
            tagline: 'Nhanh và sắc nét',
            assetId: 'product-bottle',
          },
          assetIds: [],
          transitionIn: 'zoom',
        },
        {
          id: 'sc-cta',
          sceneType: 'CtaEndcard',
          lineIds: ['l3'],
          props: {
            headline: 'Đặt ngay hôm nay',
            ctaText: 'Mua ngay',
            contact: '0909 123 456',
          },
          assetIds: [],
          transitionIn: 'fade',
        },
      ],
    },
    script: {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'fast-render-test',
      language: 'vi',
      version: 1,
      status: 'approved',
      approvedVersion: 1,
      estimatedSec: 3,
      lines: [
        { id: 'l1', beat: 'hook', text: 'Xin chào', tags: [] },
        { id: 'l2', beat: 'solution', text: 'Sản phẩm mẫu', tags: [] },
        { id: 'l3', beat: 'cta', text: 'Đặt ngay', tags: [] },
      ],
    },
    theme: {
      id: 'clean-blue',
      name: 'Clean Blue',
      primary: '#2563EB',
      secondary: '#0284C7',
      accent: '#B45309',
      background: '#F5F8FF',
      surface: '#FFFFFF',
      text: '#0F1B33',
      textMuted: '#475569',
    },
    brand: { primary: '#2563EB' },
    voice: {
      mixedAudioPath: audioPath,
      perLine: {
        l1: { audioPath, startMs: 0, endMs: 600, words: [{ word: 'Xin', startMs: 100, endMs: 400 }] },
        l2: { audioPath, startMs: 600, endMs: 1200, words: [{ word: 'chào', startMs: 650, endMs: 1000 }] },
        l3: { audioPath, startMs: 1200, endMs: 1800, words: [{ word: 'bạn', startMs: 1250, endMs: 1600 }] },
      },
    },
    assets: [],
    captions: { enabled: true, style: 'karaoke-pill' },
    lang: 'vi',
    fps: 30,
    ...overrides,
  };
}

describe('Render acceleration: encoderProbe, draft 540p, batch & inline stills', () => {
  const originalEnv = process.env.PROMO_RENDER_ENCODER;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.PROMO_RENDER_ENCODER;
    } else {
      process.env.PROMO_RENDER_ENCODER = originalEnv;
    }
    clearEncoderProbeCache();
  });

  it('probes LGPL/hardware H.264 encoder, supports software env override, and falls back on bad ffmpeg path', () => {
    const ffmpegPath = getFfmpegPath();
    const detected = selectBestH264Encoder(ffmpegPath);
    expect(['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_mf', 'libopenh264']).toContain(
      detected.encoder,
    );
    expect(detected.args.join(' ')).not.toMatch(/libx264|libx265/i);

    // Cached call returns identical encoder
    const cached = selectBestH264Encoder(ffmpegPath);
    expect(cached.encoder).toBe(detected.encoder);

    // Env override forces multi-threaded software libopenh264
    process.env.PROMO_RENDER_ENCODER = 'software';
    const forced = selectBestH264Encoder(ffmpegPath);
    expect(forced.encoder).toBe('libopenh264');
    expect(forced.hardware).toBe(false);
    expect(forced.args).toContain('-slices');
    expect(forced.args).toContain('-allow_skip_frames');

    // Invalid ffmpeg path gracefully falls back to libopenh264
    delete process.env.PROMO_RENDER_ENCODER;
    clearEncoderProbeCache();
    const fallback = selectBestH264Encoder('Z:\\non-existent-dir\\ffmpeg-missing.exe');
    expect(fallback).toEqual(getSoftwareH264Encoder());
  });

  it('captures multiple scene stills in one stillsBatch call and falls back for mock engines', async () => {
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-stills-batch');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });

    try {
      const composed = await composeProjectHtml(buildShortTestRequest(tmpRoot));
      const engine = new PlaywrightFfmpegEngine();
      const stills = await captureSceneStills(
        engine,
        composed,
        [
          { sceneId: 'sc-hook', tSec: 0.3 },
          { sceneId: 'sc-hero', tSec: 0.9 },
          { sceneId: 'sc-cta', tSec: 1.5 },
        ],
        tmpRoot,
      );

      expect(stills).toHaveLength(3);
      expect(stills.map((s) => s.sceneId)).toEqual(['sc-hook', 'sc-hero', 'sc-cta']);
      for (const still of stills) {
        expect(existsSync(still.path)).toBe(true);
        expect(statSync(still.path).size).toBeGreaterThan(5000);
      }

      // Mock engine without stillsBatch falls back to per-scene still()
      const stillMock = vi.fn().mockResolvedValue({ productAreaRatio: 0.12, productImages: [] });
      const mockEngine: RenderEngine = {
        id: 'playwright-ffmpeg',
        prepare: vi.fn(),
        compose: vi.fn(),
        still: stillMock,
        render: vi.fn(),
      };
      const fallbackStills = await captureSceneStills(
        mockEngine,
        composed,
        [
          { sceneId: 'sc-hook', tSec: 0.3 },
          { sceneId: 'sc-cta', tSec: 1.5 },
        ],
        tmpRoot,
      );
      expect(stillMock).toHaveBeenCalledTimes(2);
      expect(fallbackStills).toHaveLength(2);
      expect(fallbackStills[0]?.productAreaRatio).toBe(0.12);
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('composes and renders draft 540x960 video with inline stillTargets', async () => {
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-draft-540p');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });

    try {
      const fullComposed = await composeProjectHtml(
        buildShortTestRequest(tmpRoot, { quality: 'full', format: '9:16' }),
      );
      const draftComposed = await composeProjectHtml(
        buildShortTestRequest(tmpRoot, { quality: 'draft', format: '9:16' }),
      );
      const draft16x9 = await composeProjectHtml(
        buildShortTestRequest(tmpRoot, { quality: 'draft', format: '16:9' }),
      );

      expect(draftComposed.width).toBe(540);
      expect(draftComposed.height).toBe(960);
      expect(draftComposed.hash).not.toBe(fullComposed.hash);
      expect(draft16x9.width).toBe(960);
      expect(draft16x9.height).toBe(540);

      const themeCss = readFileSync(path.join(draftComposed.dir, 'styles', 'theme.css'), 'utf8');
      expect(themeCss).toContain('transform: scale(0.5);');
      expect(themeCss).toContain('transform-origin: top left;');

      const engine = new PlaywrightFfmpegEngine();
      const outMp4 = path.join(tmpRoot, 'draft-540p.mp4');
      const inlineStillPath = path.join(tmpRoot, 'inline-sc-hero.png');

      const result = await engine.render(
        draftComposed,
        {
          format: '9:16',
          fps: 30,
          out: outMp4,
          onProgress: () => {},
          stillTargets: [{ sceneId: 'sc-hero', tSec: 0.9, outPath: inlineStillPath }],
        },
        new AbortController().signal,
      );

      expect(existsSync(outMp4)).toBe(true);
      expect(result.sizeBytes).toBeGreaterThan(5000);
      expect(result.capturedStills).toHaveLength(1);
      expect(result.capturedStills?.[0]?.sceneId).toBe('sc-hero');
      expect(existsSync(inlineStillPath)).toBe(true);

      const probe = JSON.parse(
        execFileSync(
          getFfprobePath(),
          ['-v', 'quiet', '-print_format', 'json', '-show_streams', outMp4],
          { encoding: 'utf8', windowsHide: true },
        ),
      ) as { streams?: Array<{ codec_type?: string; width?: number; height?: number; codec_name?: string }> };

      const video = probe.streams?.find((s) => s.codec_type === 'video');
      expect(video?.codec_name).toBe('h264');
      expect(video?.width).toBe(540);
      expect(video?.height).toBe(960);
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  }, 60_000);
});

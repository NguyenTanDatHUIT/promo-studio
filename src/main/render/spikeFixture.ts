import path from 'node:path';
import type { Script, Storyboard } from '@shared/schemas';
import { SCHEMA_VERSION } from '@shared/schemas';
import type { ComposeRequest, Theme, WordTiming } from './RenderEngine';
import { generateMockSpeechWav } from './mockAudio';

const SPIKE_WORDS = [
  'Đừng', 'bỏ', 'lỡ', 'ưu', 'đãi', 'đặc', 'biệt', 'hôm', 'nay!',
  'Promo', 'Video', 'Studio', 'giúp', 'bạn', 'tạo', 'video', 'quảng', 'cáo',
  'tiếng', 'Việt', 'chuẩn', 'dấu,', 'giọng', 'đọc', 'tự', 'nhiên', 'và',
  'chuyển', 'cảnh', 'mượt', 'mà', 'chỉ', 'trong', 'vài', 'phút.',
];

export function buildSpikeWordTimings(durationSec = 15): WordTiming[] {
  const startOffsetMs = 350;
  const endOffsetMs = durationSec * 1000 - 450;
  const spanMs = endOffsetMs - startOffsetMs;
  const slotMs = spanMs / SPIKE_WORDS.length;

  return SPIKE_WORDS.map((word, index) => {
    const startMs = Math.round(startOffsetMs + index * slotMs);
    const endMs = Math.round(startOffsetMs + (index + 0.85) * slotMs);
    return { word, startMs, endMs };
  });
}

export function buildPhase0SpikeRequest(workDir: string): ComposeRequest {
  const durationSec = 15;
  const words = buildSpikeWordTimings(durationSec);
  const mixedAudioPath = path.join(workDir, 'mock-voice-15s.wav');
  generateMockSpeechWav(mixedAudioPath, durationSec, words);

  const script: Script = {
    schemaVersion: SCHEMA_VERSION,
    projectId: 'phase0-spike',
    language: 'vi',
    version: 1,
    status: 'approved',
    approvedVersion: 1,
    lines: [
      {
        id: 's1',
        beat: 'hook',
        text: SPIKE_WORDS.join(' '),
        tags: [],
        onScreenHint: 'Đừng bỏ lỡ ưu đãi đặc biệt hôm nay!',
      },
      {
        id: 's2',
        beat: 'solution',
        text: 'Giải pháp dựng video tự động ngay trên máy tính.',
        tags: [],
      },
      {
        id: 's3',
        beat: 'cta',
        text: 'Dùng thử ngay hôm nay.',
        tags: [],
      },
    ],
    estimatedSec: durationSec,
  };

  const storyboard: Storyboard = {
    schemaVersion: SCHEMA_VERSION,
    projectId: 'phase0-spike',
    scriptVersion: 1,
    themeId: 'midnight-indigo',
    formats: ['9:16'],
    scenes: [
      {
        id: 'scene-hook-1',
        sceneType: 'HookTitle',
        lineIds: ['s1'],
        props: {
          kicker: 'Sản phẩm mới • Độc quyền',
          headline: 'Đừng bỏ lỡ ưu đãi đặc biệt hôm nay!',
          subtext: 'Nguyễn Thị Thương — Phường Phước Hưng • Khung chữ 9:16 rõ dấu',
          emphasisWords: ['ưu', 'đãi', 'đặc', 'biệt'],
        },
        assetIds: [],
        transitionIn: 'fade',
      },
      {
        id: 'scene-hook-2',
        sceneType: 'ProductHero',
        lineIds: ['s2'],
        props: {},
        assetIds: [],
        transitionIn: 'fade',
      },
      {
        id: 'scene-hook-3',
        sceneType: 'CtaEndcard',
        lineIds: ['s3'],
        props: {},
        assetIds: [],
        transitionIn: 'fade',
      },
    ],
  };

  const theme: Theme = {
    id: 'midnight-indigo',
    name: 'Midnight Indigo',
    primary: '#6366f1',
    secondary: '#10b981',
    accent: '#f59e0b',
    background: '#0b1021',
    surface: '#111834',
    text: '#f8fafc',
    textMuted: '#cbd5e1',
  };

  return {
    workDir,
    storyboard,
    script,
    theme,
    brand: {
      primary: '#6366f1',
      secondary: '#10b981',
      accent: '#f59e0b',
      background: '#0b1021',
    },
    voice: {
      perLine: {
        s1: {
          audioPath: mixedAudioPath,
          startMs: 0,
          endMs: durationSec * 1000,
          words,
        },
      },
      mixedAudioPath,
    },
    assets: [],
    captions: { enabled: true, style: 'karaoke' },
    lang: 'vi',
    fps: 30,
  };
}

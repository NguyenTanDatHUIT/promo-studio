import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { SCHEMA_VERSION, type Script, type Storyboard } from '@shared/schemas';
import { OUTRO_TAIL_SEC } from '../src/main/render/composeHtml';
import { selectBestH264Encoder } from '../src/main/render/encoderProbe';
import { generateMockSpeechWav } from '../src/main/render/mockAudio';
import { PlaywrightFfmpegEngine } from '../src/main/render/playwrightFfmpegEngine';
import type { ComposeRequest, WordTiming } from '../src/main/render/RenderEngine';

function build30sScriptAndStoryboard(): {
  script: Script;
  storyboard: Storyboard;
  words: WordTiming[];
  voiceDurationSec: number;
} {
  const voiceDurationSec = 30 - OUTRO_TAIL_SEC;
  const wordsList = [
    'Nước', 'bạn', 'uống', 'hôm', 'nay', 'đến', 'từ', 'đâu?',
    'Nước', 'máy', 'có', 'thể', 'còn', 'cặn', 'và', 'mùi', 'clo.',
    'Máy', 'lọc', 'nước', 'sạch', 'năm', 'cấp', 'lọc', 'ngay', 'tại', 'vòi.',
    'Uống', 'trực', 'tiếp', 'trong', 'lành', 'không', 'cần', 'đun', 'sôi.',
    'Giá', 'ưu', 'đãi', 'hôm', 'nay', 'bảo', 'hành', 'hai', 'tư', 'tháng.',
    'Đặt', 'hàng', 'ngay', 'để', 'cả', 'nhà', 'dùng', 'nước', 'sạch.',
  ];
  const slotMs = Math.floor((voiceDurationSec * 1000 - 800) / wordsList.length);
  const words: WordTiming[] = wordsList.map((word, idx) => ({
    word,
    startMs: 400 + idx * slotMs,
    endMs: 400 + Math.round((idx + 0.85) * slotMs),
  }));

  const script: Script = {
    schemaVersion: SCHEMA_VERSION,
    projectId: 'bench-30s',
    language: 'vi',
    version: 1,
    status: 'approved',
    approvedVersion: 1,
    estimatedSec: 30,
    lines: [
      { id: 's1', beat: 'hook', text: 'Nước bạn uống hôm nay đến từ đâu?', tags: [] },
      { id: 's2', beat: 'problem', text: 'Nước máy có thể còn cặn và mùi.', tags: [] },
      { id: 's3', beat: 'solution', text: 'Máy lọc nước sạch năm cấp ngay tại vòi.', tags: [] },
      { id: 's4', beat: 'features', text: 'Uống trực tiếp không cần đun sôi.', tags: [] },
      { id: 's5', beat: 'offer', text: 'Giá ưu đãi bảo hành 24 tháng.', tags: [] },
      { id: 's6', beat: 'cta', text: 'Đặt hàng ngay hôm nay.', tags: [] },
    ],
  };

  const storyboard: Storyboard = {
    schemaVersion: SCHEMA_VERSION,
    projectId: 'bench-30s',
    scriptVersion: 1,
    themeId: 'clean-blue',
    formats: ['9:16'],
    scenes: [
      {
        id: 'sc1',
        sceneType: 'HookTitle',
        lineIds: ['s1'],
        props: { headline: 'Nước bạn uống từ đâu?', kicker: 'Giải pháp 2026', emphasisWords: ['đâu'], assetId: 'hero-bg' },
        assetIds: [],
        transitionIn: 'fade',
      },
      {
        id: 'sc2',
        sceneType: 'ProblemPain',
        lineIds: ['s2'],
        props: { title: 'Nước máy còn cặn?', pains: ['Cặn vôi bám ấm đun', 'Mùi clo khó chịu'] },
        assetIds: [],
        transitionIn: 'slide',
      },
      {
        id: 'sc3',
        sceneType: 'ProductHero',
        lineIds: ['s3'],
        props: { productName: 'Máy lọc nước Aqua', tagline: 'Sạch tinh khiết tại vòi', assetId: 'product-bottle' },
        assetIds: [],
        transitionIn: 'zoom',
      },
      {
        id: 'sc4',
        sceneType: 'FeatureTriplet',
        lineIds: ['s4'],
        props: {
          title: 'Điểm nổi bật',
          items: [
            { label: 'Lọc 5 cấp', icon: 'shield-check' },
            { label: 'Lắp tại vòi', icon: 'check' },
            { label: 'Không điện', icon: 'zap' },
          ],
        },
        assetIds: [],
        transitionIn: 'fade',
      },
      {
        id: 'sc5',
        sceneType: 'PricingOffer',
        lineIds: ['s5'],
        props: { price: '3.990.000đ', oldPrice: '4.990.000đ', discountBadge: '-20%', note: 'Bảo hành 24 tháng' },
        assetIds: [],
        transitionIn: 'slide',
      },
      {
        id: 'sc6',
        sceneType: 'CtaEndcard',
        lineIds: ['s6'],
        props: { headline: 'Dùng nước sạch ngay', ctaText: 'Đặt hàng hôm nay', contact: '0901 234 567' },
        assetIds: [],
        transitionIn: 'fade',
      },
    ],
  };

  return { script, storyboard, words, voiceDurationSec };
}

function sampleProcessTreeRamMb(): number {
  if (process.platform !== 'win32') {
    return Math.round(process.memoryUsage().rss / (1024 * 1024));
  }
  try {
    const out = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        "(Get-Process -Name 'node','chrome-headless-shell','ffmpeg' -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum",
      ],
      { encoding: 'utf8', windowsHide: true },
    );
    const bytes = Number(String(out.stdout || '').trim());
    if (Number.isFinite(bytes) && bytes > 0) {
      return Math.round(bytes / (1024 * 1024));
    }
  } catch {
    // fallback
  }
  return Math.round(process.memoryUsage().rss / (1024 * 1024));
}

function probeVideo(ffprobePath: string, mp4Path: string): {
  durationSec: number;
  width?: number;
  height?: number;
} {
  const probe = JSON.parse(
    execFileSync(
      ffprobePath,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', mp4Path],
      { encoding: 'utf8', windowsHide: true },
    ),
  ) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string; width?: number; height?: number }> };

  const video = probe.streams?.find((s) => s.codec_type === 'video');
  return {
    durationSec: Number(probe.format?.duration ?? 0),
    width: video?.width,
    height: video?.height,
  };
}

async function main(): Promise<void> {
  const workDir = path.resolve(process.cwd(), 'tmp', 'bench-30s');
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });

  const { script, storyboard, words, voiceDurationSec } = build30sScriptAndStoryboard();
  const audioPath = path.join(workDir, 'voice-30s.wav');
  generateMockSpeechWav(audioPath, 30, words);

  const perLine: Record<string, { audioPath: string; startMs: number; endMs: number; words: WordTiming[] }> = {};
  const lineDurMs = Math.round((voiceDurationSec * 1000) / script.lines.length);
  for (let i = 0; i < script.lines.length; i++) {
    const line = script.lines[i]!;
    const startMs = i * lineDurMs;
    const endMs = i === script.lines.length - 1 ? Math.round(voiceDurationSec * 1000) : (i + 1) * lineDurMs;
    perLine[line.id] = {
      audioPath,
      startMs,
      endMs,
      words: words.filter((w) => w.startMs >= startMs && w.startMs < endMs),
    };
  }

  const engine = new PlaywrightFfmpegEngine();
  const status = await engine.prepare();
  const selectedEncoder = selectBestH264Encoder(status.ffmpegPath);

  const baseComposeReq: ComposeRequest = {
    workDir,
    includeSampleAssets: true,
    storyboard,
    script,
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
    voice: { perLine, mixedAudioPath: audioPath },
    assets: [],
    captions: { enabled: true, style: 'pill' },
    lang: 'vi',
    fps: 30,
    format: '9:16',
  };

  let peakRamMb = sampleProcessTreeRamMb();
  const sampler = setInterval(() => {
    const current = sampleProcessTreeRamMb();
    if (current > peakRamMb) peakRamMb = current;
  }, 1000);

  let fullElapsedMs: number;
  let draftElapsedMs: number;
  let fullSizeBytes: number;
  let draftSizeBytes: number;
  let fullProbe: { durationSec: number; width?: number; height?: number };
  let draftProbe: { durationSec: number; width?: number; height?: number };

  try {
    // 1. Full 1080p 9:16 30s render
    const composedFull = await engine.compose({ ...baseComposeReq, quality: 'full' });
    const fullMp4 = path.join(workDir, 'bench-30s-9x16-full.mp4');
    const fullStart = Date.now();
    const fullRes = await engine.render(
      composedFull,
      { format: '9:16', fps: 30, out: fullMp4, onProgress: () => {} },
      new AbortController().signal,
    );
    fullElapsedMs = Date.now() - fullStart;
    fullSizeBytes = fullRes.sizeBytes;
    fullProbe = probeVideo(status.ffprobePath, fullMp4);

    // 2. Draft 540p 9:16 30s render
    const composedDraft = await engine.compose({ ...baseComposeReq, quality: 'draft' });
    const draftMp4 = path.join(workDir, 'bench-30s-9x16-draft.mp4');
    const draftStart = Date.now();
    const draftRes = await engine.render(
      composedDraft,
      { format: '9:16', fps: 30, out: draftMp4, onProgress: () => {} },
      new AbortController().signal,
    );
    draftElapsedMs = Date.now() - draftStart;
    draftSizeBytes = draftRes.sizeBytes;
    draftProbe = probeVideo(status.ffprobePath, draftMp4);
  } finally {
    clearInterval(sampler);
  }

  const report = {
    ok:
      fullElapsedMs <= 90_000 &&
      peakRamMb <= 2048 &&
      Math.abs(fullProbe.durationSec - 30) <= 0.2 &&
      fullProbe.width === 1080 &&
      fullProbe.height === 1920 &&
      Math.abs(draftProbe.durationSec - 30) <= 0.2 &&
      draftProbe.width === 540 &&
      draftProbe.height === 960,
    encoder: selectedEncoder.encoder,
    hardwareEncoder: selectedEncoder.hardware,
    full1080p: {
      elapsedMs: fullElapsedMs,
      targetMaxMs: 90_000,
      sizeBytes: fullSizeBytes,
      durationSec: fullProbe.durationSec,
      width: fullProbe.width,
      height: fullProbe.height,
    },
    draft540p: {
      elapsedMs: draftElapsedMs,
      sizeBytes: draftSizeBytes,
      durationSec: draftProbe.durationSec,
      width: draftProbe.width,
      height: draftProbe.height,
    },
    peakRamMb,
    targetMaxRamMb: 2048,
  };
  console.log(JSON.stringify(report, null, 2));
  rmSync(workDir, { recursive: true, force: true });
  if (!report.ok) {
    process.exit(1);
  }
}

void main();

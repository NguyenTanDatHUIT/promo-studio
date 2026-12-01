import type { AspectRatio, AssetRef, BrandKit, Lang, Script, Storyboard } from '@shared/schemas';

export interface WordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface LineVoiceTiming {
  audioPath: string;
  startMs: number;
  endMs: number;
  words: WordTiming[];
}

export interface Theme {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  textMuted: string;
}

export interface ComposeRequest {
  workDir: string;
  /** Root folder of the project on disk; used to safely resolve project-relative AssetRef.path values. */
  projectFolder?: string;
  /** Only true for gallery/test smoke runs that intentionally reference `_shared/samples/*`. */
  includeSampleAssets?: boolean;
  storyboard: Storyboard;
  script: Script;
  theme: Theme;
  brand: BrandKit;
  voice: {
    perLine: Record<string, LineVoiceTiming>;
    mixedAudioPath: string;
  };
  assets: AssetRef[];
  captions: {
    enabled: boolean;
    style: string;
  };
  lang: Lang;
  fps: 30 | 60;
  format?: AspectRatio;
}

export interface ComposedProject {
  id: string;
  hash: string;
  format: AspectRatio;
  dir: string;
  indexHtmlPath: string;
  audioPath: string;
  durationSec: number;
  width: number;
  height: number;
  fps: 30 | 60;
}

export interface EngineStatus {
  ready: boolean;
  engineId: 'hyperframes' | 'playwright-ffmpeg';
  ffmpegPath: string;
  ffprobePath: string;
  chromiumPath: string;
  fontsReady: boolean;
}

export interface RenderResult {
  path: string;
  durationMs: number;
  sizeBytes: number;
  elapsedMs: number;
}

export interface ProductImageMetric {
  sceneId: string;
  assetId: string;
  width: number;
  height: number;
  area: number;
  areaRatio: number;
  naturalWidth: number;
  naturalHeight: number;
}

export interface StillCaptureMetadata {
  productAreaRatio: number;
  productImages: ProductImageMetric[];
}

export interface RenderEngine {
  id: 'hyperframes' | 'playwright-ffmpeg';
  prepare(): Promise<EngineStatus>;
  compose(req: ComposeRequest): Promise<ComposedProject>;
  still(
    c: ComposedProject,
    at: { sceneId: string; tSec: number; format: AspectRatio },
    out: string,
  ): Promise<StillCaptureMetadata | void>;
  render(
    c: ComposedProject,
    opts: { format: AspectRatio; fps: 30 | 60; out: string; onProgress(p: number): void },
    signal: AbortSignal,
  ): Promise<RenderResult>;
}

import type { Lang, SpeechTag } from '@shared/schemas';
import type { WordTiming } from '../../render/RenderEngine';
import type { SpokenSegment } from '../englishSegments';

export type TtsProviderId = 'vieneu' | 'edge' | 'elevenlabs' | 'mock';

export interface VoiceInfo {
  id: string;
  name: string;
  lang: Lang;
  gender?: 'male' | 'female' | 'neutral';
}

export interface TtsCapabilities {
  ssml: boolean;
  wordTimestamps: boolean;
  offline: boolean;
  voices: (lang: Lang) => VoiceInfo[];
}

export interface TtsSynthesizeRequest {
  spokenText: string;
  displayText: string;
  displayTokens?: string[];
  spokenWordCounts?: number[];
  segments?: SpokenSegment[];
  tags: SpeechTag[];
  voice: string;
  lang: Lang;
  rate: number;
  outPath: string;
}

export interface TtsSynthesizeResult {
  durationMs: number;
  words?: WordTiming[];
  segments?: SpokenSegment[];
  audioPath: string;
  approx?: boolean;
  warnings?: string[];
}

export interface TtsProvider {
  readonly id: TtsProviderId;
  readonly capabilities: TtsCapabilities;
  prepare(): Promise<void>;
  synthesize(req: TtsSynthesizeRequest, signal: AbortSignal): Promise<TtsSynthesizeResult>;
}

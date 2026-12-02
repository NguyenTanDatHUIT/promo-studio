import type { Lang } from '@shared/schemas';
import { VIENEU_VOICES } from '@shared/vieneuVoices';
import type { TtsProviderId } from './types';

/** Default male Vietnamese VieNeu-TTS preset voice. */
export const DEFAULT_VI_VOICE = 'Hải Đăng';
export const DEFAULT_EN_VOICE = 'en-US-AndrewNeural';

export { VIENEU_VOICES };

const VIENEU_VOICE_IDS = new Set(VIENEU_VOICES.map((v) => v.id));

export function isVieNeuVoice(voice: string): boolean {
  return VIENEU_VOICE_IDS.has(voice.trim());
}

/**
 * Edge Neural no longer ships Vietnamese voices: Vietnamese narration is always VieNeu-TTS
 * (bilingual Vietnamese–English, reads English terms natively). This resolves the effective
 * provider + voice so stale settings (`edge` engine, `vi-VN-*` voice IDs) keep working.
 */
export function resolveTtsRoute(params: {
  lang: Lang;
  providerId: TtsProviderId;
  voice?: string;
}): { providerId: TtsProviderId; voice: string } {
  const voice = params.voice?.trim() ?? '';
  const isLegacyEdgeVoice = /Neural$/i.test(voice) || /^vieneu-/i.test(voice);

  if (params.providerId === 'mock') {
    return { providerId: 'mock', voice };
  }

  if (params.lang === 'vi') {
    if (params.providerId === 'elevenlabs') {
      return { providerId: 'elevenlabs', voice: isLegacyEdgeVoice ? '' : voice };
    }
    // `edge` and `vieneu` both route to VieNeu for Vietnamese.
    return {
      providerId: 'vieneu',
      voice: voice && !isLegacyEdgeVoice ? voice : DEFAULT_VI_VOICE,
    };
  }

  // English narration.
  if (params.providerId === 'elevenlabs') {
    return { providerId: 'elevenlabs', voice: isLegacyEdgeVoice || isVieNeuVoice(voice) ? '' : voice };
  }
  const usable = voice && !/^vi-VN-/i.test(voice) && !isVieNeuVoice(voice) && !/^vieneu-/i.test(voice);
  return { providerId: 'edge', voice: usable ? voice : DEFAULT_EN_VOICE };
}

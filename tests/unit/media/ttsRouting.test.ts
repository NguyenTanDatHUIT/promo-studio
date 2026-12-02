import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EN_VOICE,
  DEFAULT_VI_VOICE,
  resolveTtsRoute,
} from '../../../src/main/media/tts/defaults';

describe('resolveTtsRoute (Vietnamese narration is always VieNeu-TTS)', () => {
  it('routes Vietnamese on edge/vieneu to VieNeu and replaces stale Edge voice IDs', () => {
    expect(resolveTtsRoute({ lang: 'vi', providerId: 'edge', voice: 'vi-VN-HoaiMyNeural' })).toEqual({
      providerId: 'vieneu',
      voice: DEFAULT_VI_VOICE,
    });
    expect(resolveTtsRoute({ lang: 'vi', providerId: 'vieneu', voice: 'vieneu-vi-north-female' })).toEqual({
      providerId: 'vieneu',
      voice: DEFAULT_VI_VOICE,
    });
    expect(resolveTtsRoute({ lang: 'vi', providerId: 'vieneu', voice: 'Minh Đức' })).toEqual({
      providerId: 'vieneu',
      voice: 'Minh Đức',
    });
    expect(resolveTtsRoute({ lang: 'vi', providerId: 'edge' }).voice).toBe(DEFAULT_VI_VOICE);
  });

  it('keeps English on Edge and ignores Vietnamese/VieNeu voice IDs', () => {
    expect(resolveTtsRoute({ lang: 'en', providerId: 'vieneu', voice: 'Hải Đăng' })).toEqual({
      providerId: 'edge',
      voice: DEFAULT_EN_VOICE,
    });
    expect(resolveTtsRoute({ lang: 'en', providerId: 'edge', voice: 'en-US-AvaNeural' })).toEqual({
      providerId: 'edge',
      voice: 'en-US-AvaNeural',
    });
  });

  it('leaves mock untouched and drops Edge voice IDs for ElevenLabs', () => {
    expect(resolveTtsRoute({ lang: 'vi', providerId: 'mock', voice: 'mock-vi-default' })).toEqual({
      providerId: 'mock',
      voice: 'mock-vi-default',
    });
    expect(resolveTtsRoute({ lang: 'vi', providerId: 'elevenlabs', voice: 'vi-VN-NamMinhNeural' }).voice).toBe('');
  });
});

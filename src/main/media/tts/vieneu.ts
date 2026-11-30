import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import { fetch as undiciFetch } from 'undici';
import { buildVieNeuSegments } from '../ssml';
import type { TtsProvider, TtsSynthesizeRequest, TtsSynthesizeResult } from './types';

export interface VieNeuConfig {
  /** Base URL of local 127.0.0.1 OpenAI-compatible VieNeu-TTS v3 server, e.g., http://127.0.0.1:8123 */
  getEndpointUrl: () => string | null;
  isModelInstalled: () => boolean;
}

/**
 * VieNeu-TTS v3 (Apache-2.0) local CPU/ONNX OpenAI-compatible HTTP client.
 * Speaks only to loopback 127.0.0.1; never calls external cloud servers.
 */
export function createVieNeuProvider(config: VieNeuConfig): TtsProvider {
  return {
    id: 'vieneu',
    capabilities: {
      ssml: false,
      wordTimestamps: false,
      offline: true,
      voices: (lang) =>
        lang === 'vi'
          ? [
              { id: 'vieneu-vi-north-female', name: 'VieNeu Nữ Miền Bắc', lang: 'vi', gender: 'female' },
              { id: 'vieneu-vi-south-male', name: 'VieNeu Nam Miền Nam', lang: 'vi', gender: 'male' },
            ]
          : [{ id: 'vieneu-en-default', name: 'VieNeu English', lang: 'en', gender: 'neutral' }],
    },

    async prepare(): Promise<void> {
      if (!config.isModelInstalled()) {
        throw new AppError('MODEL_DOWNLOAD_FAILED', { provider: 'vieneu' });
      }
      const endpoint = config.getEndpointUrl();
      if (!endpoint) {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu', reason: 'server_not_running' });
      }
      const u = new URL(endpoint);
      if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
        throw new AppError('URL_BLOCKED', { url: endpoint });
      }
    },

    async synthesize(req: TtsSynthesizeRequest, signal: AbortSignal): Promise<TtsSynthesizeResult> {
      await this.prepare();
      const endpoint = config.getEndpointUrl()!;
      const { chunks, warnings } = buildVieNeuSegments({
        text: req.spokenText,
        rate: req.rate,
        tags: req.tags,
      });

      const mergedText = chunks.map((c) => c.text).join(', ') || req.spokenText;
      const rate = chunks[0]?.rate ?? req.rate;

      const response = await undiciFetch(`${endpoint.replace(/\/+$/, '')}/v1/audio/speech`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'vieneu-tts-v3',
          input: mergedText,
          voice: req.voice || 'vieneu-vi-north-female',
          speed: rate,
          response_format: 'wav',
        }),
      });

      if (!response.ok) {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu', status: response.status });
      }

      const buf = Buffer.from(await response.arrayBuffer());
      const outWav = req.outPath.toLowerCase().endsWith('.wav')
        ? req.outPath
        : req.outPath.replace(/\.[^.]+$/, '.wav');
      mkdirSync(path.dirname(outWav), { recursive: true });
      writeFileSync(outWav, buf);

      if (!existsSync(outWav) || buf.byteLength <= 44) {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu' });
      }

      const approxWords = Math.max(1, mergedText.split(/\s+/).filter(Boolean).length);
      const durationMs = Math.max(500, Math.round((approxWords / (2.7 * rate)) * 1000));

      return {
        durationMs,
        audioPath: outWav,
        approx: true,
        warnings,
      };
    },
  };
}

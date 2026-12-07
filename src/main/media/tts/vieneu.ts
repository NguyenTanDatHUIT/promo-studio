import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import { fetch as undiciFetch } from 'undici';
import { buildVieNeuSegments } from '../ssml';
import { DEFAULT_VI_VOICE, VIENEU_VOICES } from './defaults';
import type { TtsProvider, TtsSynthesizeRequest, TtsSynthesizeResult } from './types';

export interface VieNeuConfig {
  /** Base URL of the local 127.0.0.1 VieNeu server (`resources/vieneu/server.py`), e.g. http://127.0.0.1:8123 */
  getEndpointUrl: () => string | null;
  isModelInstalled: () => boolean;
  /** Starts the local server on demand if it is not running yet. */
  ensureServer?: () => Promise<void>;
}

/**
 * VieNeu-TTS v3 Turbo (Apache-2.0) — bilingual Vietnamese/English, local CPU/ONNX.
 * Reads English terms inside Vietnamese sentences natively (no phonetic respelling, no
 * per-language segment stitching). Speaks only to loopback; never calls cloud servers.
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
          ? VIENEU_VOICES.map((v) => ({
              id: v.id,
              name: `${v.id} (${v.gender === 'male' ? 'Nam' : 'Nữ'} · ${v.region})`,
              lang: 'vi' as const,
              gender: v.gender,
            }))
          : [],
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
      await config.ensureServer?.();
    },

    async synthesize(req: TtsSynthesizeRequest, signal: AbortSignal): Promise<TtsSynthesizeResult> {
      await this.prepare();
      const endpoint = config.getEndpointUrl()!;
      const { chunks, warnings } = buildVieNeuSegments({
        text: req.spokenText,
        rate: req.rate,
        tags: req.tags,
      });
      const mergedText =
        chunks
          .map((c, idx) => {
            const t = c.text.trim();
            if (!t) return '';
            if (idx < chunks.length - 1 && !/[,;:.!?…]$/.test(t)) {
              return `${t},`;
            }
            return t;
          })
          .filter(Boolean)
          .join(' ') || req.spokenText;

      const response = await undiciFetch(`${endpoint.replace(/\/+$/, '')}/tts`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: mergedText, voice: req.voice || DEFAULT_VI_VOICE }),
      });

      if (!response.ok) {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu', status: response.status });
      }

      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.byteLength <= 44 || buf.toString('ascii', 0, 4) !== 'RIFF') {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu', reason: 'invalid_wav' });
      }
      const outWav = req.outPath.toLowerCase().endsWith('.wav')
        ? req.outPath
        : req.outPath.replace(/\.[^.]+$/, '.wav');
      mkdirSync(path.dirname(outWav), { recursive: true });
      writeFileSync(outWav, buf);
      if (!existsSync(outWav)) {
        throw new AppError('TTS_PROVIDER_FAILED', { provider: 'vieneu' });
      }

      const headerSec = Number(response.headers.get('x-duration-sec'));
      const durationMs =
        Number.isFinite(headerSec) && headerSec > 0
          ? Math.round(headerSec * 1000)
          : Math.max(500, Math.round(((buf.byteLength - 44) / (48_000 * 2)) * 1000));

      return { durationMs, audioPath: outWav, approx: true, warnings };
    },
  };
}

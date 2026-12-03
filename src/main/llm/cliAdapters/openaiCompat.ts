import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fetch } from 'undici';
import type { OpenAiCompatConfig, OpenAiCompatPreset } from '@shared/ipc-contract';
import {
  LlmCliError,
  type CliAdapter,
  type CliDetectResult,
  type CliRequest,
  type CliResult,
} from '../types';

export interface OpenAiCompatRuntime {
  getConfig: () => OpenAiCompatConfig;
  getApiKey: () => string | null;
}

const DEFAULT_CONFIG: OpenAiCompatConfig = {
  preset: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  supportsImages: false,
};

let runtime: OpenAiCompatRuntime = {
  getConfig: () => DEFAULT_CONFIG,
  getApiKey: () => null,
};

export function configureOpenAiCompatRuntime(next: OpenAiCompatRuntime): void {
  runtime = next;
}

export const OPENAI_COMPAT_PRESET_URLS: Record<OpenAiCompatPreset, string> = {
  deepseek: 'https://api.deepseek.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groq: 'https://api.groq.com/openai/v1',
  ollama: 'http://127.0.0.1:11434/v1',
  custom: 'https://api.deepseek.com/v1',
};

export const OPENAI_COMPAT_PRESET_MODELS: Record<OpenAiCompatPreset, readonly string[]> = {
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  openrouter: [
    'deepseek/deepseek-chat',
    'deepseek/deepseek-r1',
    'anthropic/claude-sonnet-4',
    'openai/gpt-4.1-mini',
    'google/gemini-2.5-flash',
  ],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'],
  ollama: ['qwen2.5:7b', 'qwen2.5:14b', 'llama3.2:latest', 'deepseek-r1:8b'],
  custom: ['deepseek-chat', 'gpt-4.1-mini', 'qwen2.5:7b'],
};

export function defaultPresetModel(preset: OpenAiCompatPreset): string {
  switch (preset) {
    case 'deepseek':
      return 'deepseek-chat';
    case 'openrouter':
      return 'deepseek/deepseek-chat';
    case 'gemini':
      return 'gemini-2.5-flash';
    case 'groq':
      return 'llama-3.3-70b-versatile';
    case 'ollama':
      return 'qwen2.5:7b';
    case 'custom':
    default:
      return 'deepseek-chat';
  }
}

export function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}

function isBlockedPrivateOrLinkLocalIp(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  // Localhost is explicitly permitted for local Ollama / LM Studio servers.
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
    return false;
  }

  // Block 0.0.0.0 and other 127.x.x.x? Only allow exact 127.0.0.1 for local loopback.
  if (host === '0.0.0.0') return true;

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    // 169.254.0.0/16 link-local / cloud metadata
    if (a === 169 && b === 254) return true;
    // RFC1918 private LAN ranges
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 100.64.0.0/10 CGNAT / 0.0.0.0/8
    if (a === 0) return true;
    return false;
  }

  // Block IPv6 link-local (fe80::/10) and ULA (fc00::/7)
  if (host.includes(':')) {
    if (host.startsWith('fe8') || host.startsWith('fe9') || host.startsWith('fea') || host.startsWith('feb')) {
      return true;
    }
    if (host.startsWith('fc') || host.startsWith('fd')) {
      return true;
    }
  }

  return false;
}

export function validateOpenAiCompatBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new LlmCliError('LLM_UNAVAILABLE', 'OpenAI-compatible Base URL is empty', {
      cli: 'openai_compat',
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new LlmCliError('LLM_UNAVAILABLE', 'Invalid OpenAI-compatible Base URL', {
      cli: 'openai_compat',
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new LlmCliError(
      'LLM_UNAVAILABLE',
      `Unsupported protocol "${parsed.protocol}" for OpenAI-compatible Base URL`,
      { cli: 'openai_compat' },
    );
  }

  if (isBlockedPrivateOrLinkLocalIp(parsed.hostname)) {
    throw new LlmCliError(
      'LLM_UNAVAILABLE',
      `Blocked private/link-local host "${parsed.hostname}" for OpenAI-compatible Base URL`,
      { cli: 'openai_compat' },
    );
  }

  return trimmed;
}

export function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function guessImageMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.png':
    default:
      return 'image/png';
  }
}

function buildUserContent(
  prompt: string,
  images: string[] | undefined,
  supportsImages: boolean,
): string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> {
  if (!supportsImages || !images || images.length === 0) {
    return prompt;
  }

  const parts: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [{ type: 'text', text: prompt }];

  for (const imgPath of images) {
    const trimmed = imgPath.trim();
    if (!trimmed || !existsSync(trimmed)) continue;
    try {
      const b64 = readFileSync(trimmed).toString('base64');
      const mime = guessImageMimeType(trimmed);
      parts.push({
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${b64}` },
      });
    } catch {
      // Ignore unreadable image attachment
    }
  }

  return parts.length > 1 ? parts : prompt;
}

function extractMessageContent(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part && typeof part.text === 'string') {
          return part.text;
        }
        return '';
      })
      .join('\n');
  }
  return '';
}

function isResponseFormatRejected(status: number, bodyText: string): boolean {
  if (status !== 400) return false;
  return /response_format|json_object|structured|not support/i.test(bodyText);
}

function mapHttpError(status: number, bodyText: string): LlmCliError {
  if (status === 401 || status === 403) {
    return new LlmCliError(
      'CLI_NOT_LOGGED_IN',
      `OpenAI-compatible API authentication failed (HTTP ${status})`,
      { cli: 'openai_compat' },
    );
  }
  if (status === 402 || status === 429) {
    return new LlmCliError(
      'CLI_QUOTA',
      `OpenAI-compatible API quota or rate limit exceeded (HTTP ${status})`,
      { cli: 'openai_compat' },
    );
  }
  const snippet = bodyText.slice(0, 240).replace(/\s+/g, ' ').trim();
  return new LlmCliError(
    'LLM_UNAVAILABLE',
    `OpenAI-compatible API error (HTTP ${status})${snippet ? `: ${snippet}` : ''}`,
    { cli: 'openai_compat' },
  );
}

function guessPresetFromUrl(baseUrl: string): OpenAiCompatPreset {
  const lower = baseUrl.toLowerCase();
  if (lower.includes('deepseek.com')) return 'deepseek';
  if (lower.includes('openrouter.ai')) return 'openrouter';
  if (lower.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (lower.includes('groq.com')) return 'groq';
  if (isLocalhostUrl(baseUrl)) return 'ollama';
  return 'custom';
}

export async function fetchOpenAiCompatModels(
  baseUrl?: string,
  apiKey?: string | null,
  presetOverride?: OpenAiCompatPreset,
): Promise<{ models: string[]; source: 'remote' | 'preset' }> {
  const cfg = runtime.getConfig();
  const targetUrl = (baseUrl?.trim() || cfg.baseUrl).trim();
  const effectivePreset = presetOverride ?? (baseUrl ? guessPresetFromUrl(targetUrl) : cfg.preset);
  const fallbackModels = [...OPENAI_COMPAT_PRESET_MODELS[effectivePreset]];

  let normalizedUrl: string;
  try {
    normalizedUrl = validateOpenAiCompatBaseUrl(targetUrl);
  } catch {
    return { models: fallbackModels, source: 'preset' };
  }

  const key = apiKey !== undefined ? apiKey : runtime.getApiKey();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (key?.trim()) {
      headers.Authorization = `Bearer ${key.trim()}`;
    }

    const response = await fetch(`${normalizedUrl}/models`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      return { models: fallbackModels, source: 'preset' };
    }

    const payload = (await response.json()) as {
      data?: Array<{ id?: unknown }>;
      models?: Array<{ id?: unknown; name?: unknown }>;
    };

    const rawIds: string[] = [];
    if (Array.isArray(payload?.data)) {
      for (const item of payload.data) {
        if (typeof item?.id === 'string' && item.id.trim()) {
          rawIds.push(item.id.trim());
        }
      }
    } else if (Array.isArray(payload?.models)) {
      for (const item of payload.models) {
        const id = typeof item?.id === 'string' ? item.id : typeof item?.name === 'string' ? item.name : '';
        if (id.trim()) {
          rawIds.push(id.trim());
        }
      }
    }

    const unique = Array.from(new Set(rawIds)).sort((a, b) => a.localeCompare(b));
    if (unique.length > 0) {
      return { models: unique, source: 'remote' };
    }
    return { models: fallbackModels, source: 'preset' };
  } catch {
    return { models: fallbackModels, source: 'preset' };
  } finally {
    clearTimeout(timer);
  }
}

export const openaiCompatAdapter: CliAdapter = {
  id: 'openai_compat',

  get supportsImages(): boolean {
    return Boolean(runtime.getConfig().supportsImages);
  },

  async detect(): Promise<CliDetectResult> {
    const config = runtime.getConfig();
    let normalizedUrl: string;
    try {
      normalizedUrl = validateOpenAiCompatBaseUrl(config.baseUrl);
    } catch {
      return {
        id: 'openai_compat',
        found: false,
        loggedIn: false,
        supportsImages: Boolean(config.supportsImages),
        errorCode: 'LLM_UNAVAILABLE',
      };
    }

    const apiKey = runtime.getApiKey()?.trim() || null;

    if (isLocalhostUrl(normalizedUrl)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (apiKey) {
          headers.Authorization = `Bearer ${apiKey}`;
        }
        const res = await fetch(`${normalizedUrl}/models`, {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        if (res.ok) {
          return {
            id: 'openai_compat',
            found: true,
            path: normalizedUrl,
            version: config.preset,
            loggedIn: true,
            supportsImages: Boolean(config.supportsImages),
          };
        }
        return {
          id: 'openai_compat',
          found: false,
          path: normalizedUrl,
          version: config.preset,
          loggedIn: false,
          supportsImages: Boolean(config.supportsImages),
          errorCode: 'CLI_NOT_FOUND',
        };
      } catch {
        return {
          id: 'openai_compat',
          found: false,
          path: normalizedUrl,
          version: config.preset,
          loggedIn: false,
          supportsImages: Boolean(config.supportsImages),
          errorCode: 'CLI_NOT_FOUND',
        };
      } finally {
        clearTimeout(timer);
      }
    }

    const hasKey = Boolean(apiKey);
    return {
      id: 'openai_compat',
      found: true,
      path: normalizedUrl,
      version: config.preset,
      loggedIn: hasKey,
      supportsImages: Boolean(config.supportsImages),
      ...(hasKey ? {} : { errorCode: 'CLI_NOT_LOGGED_IN' as const }),
    };
  },

  async run(req: CliRequest, signal: AbortSignal): Promise<CliResult> {
    const config = runtime.getConfig();
    const normalizedUrl = validateOpenAiCompatBaseUrl(config.baseUrl);
    const apiKey = runtime.getApiKey()?.trim() || null;
    const isLocal = isLocalhostUrl(normalizedUrl);

    if (!isLocal && !apiKey) {
      throw new LlmCliError(
        'CLI_NOT_LOGGED_IN',
        'OpenAI-compatible API key is not configured',
        { cli: 'openai_compat' },
      );
    }

    const model = req.model?.trim() || defaultPresetModel(config.preset);
    const messages: Array<{
      role: 'system' | 'user';
      content:
        | string
        | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
    }> = [];

    if (req.system?.trim()) {
      messages.push({ role: 'system', content: req.system.trim() });
    }
    messages.push({
      role: 'user',
      content: buildUserContent(req.prompt, req.images, Boolean(config.supportsImages)),
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const startedAt = Date.now();
    const timeoutMs = Math.max(5_000, Math.floor(req.timeoutSec * 1000));

    const executeRequest = async (useResponseFormat: boolean) => {
      const controller = new AbortController();
      let timedOut = false;

      const onExternalAbort = (): void => controller.abort();
      if (signal.aborted) {
        throw new LlmCliError('RENDER_CANCELLED', 'OpenAI-compatible request cancelled', {
          cli: 'openai_compat',
        });
      }
      signal.addEventListener('abort', onExternalAbort, { once: true });

      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      const body: Record<string, unknown> = {
        model,
        messages,
      };
      if (useResponseFormat) {
        body.response_format = { type: 'json_object' };
      }

      try {
        const res = await fetch(`${normalizedUrl}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const rawText = await res.text();
        return { status: res.status, ok: res.ok, rawText };
      } catch (err) {
        if (signal.aborted) {
          throw new LlmCliError('RENDER_CANCELLED', 'OpenAI-compatible request cancelled', {
            cli: 'openai_compat',
          });
        }
        if (timedOut || (err instanceof Error && err.name === 'AbortError')) {
          throw new LlmCliError(
            'CLI_TIMEOUT',
            `OpenAI-compatible request timed out after ${req.timeoutSec}s`,
            { cli: 'openai_compat' },
            err,
          );
        }
        throw new LlmCliError(
          'LLM_UNAVAILABLE',
          `OpenAI-compatible request failed: ${err instanceof Error ? err.message : String(err)}`,
          { cli: 'openai_compat' },
          err,
        );
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', onExternalAbort);
      }
    };

    const wantJsonObject = Boolean(req.jsonSchema);
    let response = await executeRequest(wantJsonObject);

    if (wantJsonObject && !response.ok && isResponseFormatRejected(response.status, response.rawText)) {
      response = await executeRequest(false);
    }

    if (!response.ok) {
      throw mapHttpError(response.status, response.rawText);
    }

    let parsed: {
      model?: string;
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    try {
      parsed = JSON.parse(response.rawText) as {
        model?: string;
        choices?: Array<{ message?: { content?: unknown } }>;
      };
    } catch (err) {
      throw new LlmCliError(
        'LLM_BAD_JSON',
        'OpenAI-compatible API did not return valid JSON response envelope',
        { cli: 'openai_compat' },
        err,
      );
    }

    const rawContent = extractMessageContent(parsed?.choices?.[0]?.message?.content);
    const cleanedText = stripThinkBlocks(rawContent);

    if (!cleanedText) {
      throw new LlmCliError(
        'LLM_BAD_JSON',
        'OpenAI-compatible API returned empty message content',
        { cli: 'openai_compat' },
      );
    }

    return {
      text: cleanedText,
      raw: response.rawText,
      durationMs: Date.now() - startedAt,
      model: parsed.model?.trim() || model,
    };
  },
};

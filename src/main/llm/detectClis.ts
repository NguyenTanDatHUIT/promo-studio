import type { CliTestResult } from '@shared/ipc-contract';
import { agyAdapter } from './cliAdapters/agy';
import { claudeAdapter } from './cliAdapters/claude';
import { codexAdapter } from './cliAdapters/codex';
import {
  OPENAI_COMPAT_PRESET_MODELS,
  openaiCompatAdapter,
} from './cliAdapters/openaiCompat';
import { extractJson } from './extractJson';
import { cleanupTempDir, createIsolatedTempDir } from './spawnCli';
import { LlmCliError, type CliAdapter, type CliDetectResult, type CliId } from './types';

// Default preference order per 05-LLM-CLI-ADAPTERS.md §5: claude > codex > agy > openai_compat.
const ORDERED_ADAPTERS: readonly CliAdapter[] = [
  claudeAdapter,
  codexAdapter,
  agyAdapter,
  openaiCompatAdapter,
];

export const CLI_PRESET_MODELS: Record<CliId, readonly string[]> = {
  claude: ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5'],
  codex: ['gpt-5.3-codex', 'gpt-5.2-codex', 'gpt-5-mini', 'o3'],
  agy: ['gemini-2.5-pro', 'gemini-2.5-flash', 'claude-sonnet-4-6'],
  openai_compat: OPENAI_COMPAT_PRESET_MODELS.deepseek,
};

let cachedDetection: CliDetectResult[] | null = null;

export function getCliAdapter(id: CliId): CliAdapter {
  const found = ORDERED_ADAPTERS.find((a) => a.id === id);
  if (!found) {
    throw new LlmCliError('INTERNAL', `Unsupported CLI adapter id: ${String(id)}`);
  }
  return found;
}

export function getAllCliAdapters(): readonly CliAdapter[] {
  return ORDERED_ADAPTERS;
}

export function clearDetectCache(): void {
  cachedDetection = null;
}

export async function detectClis(options?: {
  forceRefresh?: boolean;
  customPaths?: Partial<Record<CliId, string>>;
}): Promise<CliDetectResult[]> {
  if (cachedDetection && !options?.forceRefresh && !options?.customPaths) {
    // Always re-evaluate openai_compat so settings/secret changes take effect immediately.
    const freshOpenAi = await openaiCompatAdapter.detect();
    return cachedDetection.map((entry) =>
      entry.id === 'openai_compat' ? freshOpenAi : entry,
    );
  }

  const results = await Promise.all(
    ORDERED_ADAPTERS.map((adapter) => adapter.detect(options?.customPaths?.[adapter.id])),
  );

  if (!options?.customPaths) {
    cachedDetection = results;
  }

  return results;
}

export async function testCliConnection(params: {
  cliId: CliId;
  customPath?: string;
  model?: string;
  timeoutSec?: number;
  signal?: AbortSignal;
}): Promise<CliTestResult> {
  const adapter = getCliAdapter(params.cliId);
  const detectResult = await adapter.detect(params.customPath);
  if (!detectResult.found) {
    throw new LlmCliError('CLI_NOT_FOUND', `${params.cliId} CLI not found`, {
      cli: params.cliId,
    });
  }
  if (detectResult.loggedIn === false) {
    throw new LlmCliError('CLI_NOT_LOGGED_IN', `${params.cliId} CLI is not logged in`, {
      cli: params.cliId,
    });
  }

  const tempDir = createIsolatedTempDir(`promo-test-${params.cliId}-`);
  const controller = new AbortController();
  const forwardAbort = (): void => controller.abort();
  params.signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    const res = await adapter.run(
      {
        prompt: 'Return JSON {"ok":true} and nothing else.',
        jsonSchema: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
          additionalProperties: false,
        },
        model: params.model,
        timeoutSec: params.timeoutSec ?? 30,
        cwd: tempDir,
      },
      controller.signal,
      params.customPath,
    );

    const parsed = extractJson(res.text) as { ok?: unknown };
    if (parsed?.ok !== true) {
      throw new LlmCliError('LLM_BAD_JSON', `${params.cliId} connection test did not return {"ok":true}`);
    }

    return {
      cliId: params.cliId,
      latencyMs: res.durationMs,
      parsedOk: true,
      version: detectResult.version,
      model: params.model?.trim() || undefined,
    };
  } catch (err) {
    if (err instanceof LlmCliError) throw err;
    throw new LlmCliError('LLM_BAD_JSON', `${params.cliId} connection test returned invalid JSON`, {
      cli: params.cliId,
    }, err);
  } finally {
    params.signal?.removeEventListener('abort', forwardAbort);
    cleanupTempDir(tempDir);
  }
}

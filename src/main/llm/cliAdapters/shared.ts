import os from 'node:os';
import {
  classifyCliErrorText,
  HARD_TIMEOUT_GRACE_SEC,
  resolveCliExecutable,
  runCliProcess,
} from '../spawnCli';
import { LlmCliError, type CliDetectResult, type CliId } from '../types';

export const DETECT_TIMEOUT_MS = 10_000;

export function normalizeObjectJsonSchema(
  schema?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!schema) return undefined;
  const copy: Record<string, unknown> = { ...schema };
  delete copy.$schema;
  if (copy.type !== 'object') {
    return undefined;
  }
  return copy;
}

export function composeCombinedPrompt(system: string | undefined, prompt: string): string {
  const trimmedSystem = system?.trim();
  if (!trimmedSystem) return prompt;
  return `<system_instructions>\n${trimmedSystem}\n</system_instructions>\n\n${prompt}`;
}

export function computeHardTimeoutMs(timeoutSec: number): number {
  const safeSec = Number.isFinite(timeoutSec) && timeoutSec > 0 ? timeoutSec : 300;
  return (safeSec + HARD_TIMEOUT_GRACE_SEC) * 1000;
}

export function parseVersionString(output: string): string | undefined {
  const trimmed = output.trim();
  if (!trimmed) return undefined;
  const firstLine = trimmed.split(/\r?\n/)[0]?.trim() ?? '';
  const match = /\d+\.\d+\.\d+(?:[-+.\w]*)?/.exec(firstLine);
  return match ? match[0] : firstLine || undefined;
}

export async function runDetectBase(
  id: CliId,
  supportsImages: boolean,
  customPath?: string,
  checkAuth?: (resolvedPath: string) => Promise<{ loggedIn: boolean; errorCode?: 'CLI_NOT_LOGGED_IN' }>,
): Promise<CliDetectResult> {
  const resolvedPath = await resolveCliExecutable(id, customPath);
  if (!resolvedPath) {
    return {
      id,
      found: false,
      supportsImages,
      errorCode: 'CLI_NOT_FOUND',
    };
  }

  try {
    const versionRes = await runCliProcess({
      commandPath: resolvedPath,
      args: ['--version'],
      cwd: os.tmpdir(),
      timeoutMs: DETECT_TIMEOUT_MS,
    });
    const version = parseVersionString(versionRes.stdout || versionRes.stderr);

    if (checkAuth) {
      const auth = await checkAuth(resolvedPath);
      return {
        id,
        found: true,
        path: resolvedPath,
        version,
        loggedIn: auth.loggedIn,
        supportsImages,
        ...(auth.errorCode ? { errorCode: auth.errorCode } : {}),
      };
    }

    return {
      id,
      found: true,
      path: resolvedPath,
      version,
      supportsImages,
    };
  } catch (err) {
    if (err instanceof LlmCliError) {
      return {
        id,
        found: true,
        path: resolvedPath,
        supportsImages,
        errorCode: err.code,
      };
    }
    return {
      id,
      found: true,
      path: resolvedPath,
      supportsImages,
      errorCode: 'LLM_UNAVAILABLE',
    };
  }
}

export function requireResolvedPath(
  cliId: CliId,
  resolvedPath: string | null,
): string {
  if (!resolvedPath) {
    throw new LlmCliError('CLI_NOT_FOUND', `${cliId} CLI executable not found`, {
      cli: cliId,
    });
  }
  return resolvedPath;
}

export function throwIfFailedExit(
  cliId: CliId,
  exitCode: number | null,
  stdout: string,
  stderr: string,
): void {
  if (exitCode === 0) return;
  throw classifyCliErrorText(cliId, exitCode, `${stderr}\n${stdout}`);
}

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  classifyCliErrorText,
  cleanupTempDir,
  createIsolatedTempDir,
  resolveCliExecutable,
  runCliProcess,
} from '../spawnCli';
import { LlmCliError, type CliAdapter, type CliDetectResult, type CliRequest, type CliResult } from '../types';
import {
  composeCombinedPrompt,
  computeHardTimeoutMs,
  DETECT_TIMEOUT_MS,
  normalizeObjectJsonSchema,
  requireResolvedPath,
  runDetectBase,
  throwIfFailedExit,
} from './shared';

function isUnsupportedReasoningEffortError(text: string): boolean {
  return (
    /model_reasoning_effort|reasoning_effort|reasoning\.effort|effort\s+(is\s+)?not\s+supported|unsupported\s+.*effort/i.test(
      text,
    )
  );
}

export const codexAdapter: CliAdapter = {
  id: 'codex',
  supportsImages: true,

  async detect(customPath?: string): Promise<CliDetectResult> {
    return runDetectBase('codex', true, customPath, async (resolvedPath) => {
      try {
        const loginRes = await runCliProcess({
          commandPath: resolvedPath,
          args: ['login', 'status'],
          cwd: os.tmpdir(),
          timeoutMs: DETECT_TIMEOUT_MS,
        });
        const combined = `${loginRes.stdout}\n${loginRes.stderr}`;
        if (loginRes.exitCode === 0 && /logged in/i.test(combined)) {
          return { loggedIn: true };
        }
        if (/not logged in|login|unauthorized/i.test(combined) || loginRes.exitCode !== 0) {
          return { loggedIn: false, errorCode: 'CLI_NOT_LOGGED_IN' };
        }
      } catch {
        // Ignore auth check failures if fake/custom CLI doesn't implement `login status`.
      }
      return { loggedIn: true };
    });
  },

  async run(req: CliRequest, signal: AbortSignal, customPath?: string): Promise<CliResult> {
    const commandPath = requireResolvedPath(
      'codex',
      await resolveCliExecutable('codex', customPath),
    );
    const tempDir = createIsolatedTempDir('promo-codex-');
    const outPath = path.join(tempDir, 'last-message.txt');

    try {
      const normalizedSchema = normalizeObjectJsonSchema(req.jsonSchema);
      let schemaPath: string | null = null;
      if (normalizedSchema) {
        schemaPath = path.join(tempDir, 'schema.json');
        writeFileSync(schemaPath, JSON.stringify(normalizedSchema), 'utf8');
      }

      const stdinText = composeCombinedPrompt(req.system, req.prompt);

      const invokeCodex = async (includeEffort: boolean) => {
        const args: string[] = [
          'exec',
          '--sandbox',
          'read-only',
          '--ephemeral',
          '--skip-git-repo-check',
          '--color',
          'never',
          '-o',
          outPath,
        ];

        if (req.model?.trim()) {
          args.push('--model', req.model.trim());
        }
        if (includeEffort && req.effort) {
          args.push('-c', `model_reasoning_effort="${req.effort}"`);
        }

        if (schemaPath) {
          args.push('--output-schema', schemaPath);
        }

        for (const imgPath of req.images ?? []) {
          if (imgPath.trim()) {
            args.push('-i', imgPath);
          }
        }

        // Read prompt from stdin.
        args.push('-');

        return await runCliProcess({
          commandPath,
          args,
          cwd: req.cwd,
          stdinText,
          timeoutMs: computeHardTimeoutMs(req.timeoutSec),
          signal,
        });
      };

      let res = await invokeCodex(Boolean(req.effort));
      if (
        req.effort &&
        res.exitCode !== 0 &&
        isUnsupportedReasoningEffortError(`${res.stderr}\n${res.stdout}`)
      ) {
        res = await invokeCodex(false);
      }

      const fileOutput = existsSync(outPath) ? readFileSync(outPath, 'utf8').trim() : '';
      const fallbackStdout = res.stdout.trim();

      if (res.exitCode !== 0) {
        throw classifyCliErrorText(
          'codex',
          res.exitCode,
          `${res.stderr}\n${fallbackStdout}\n${fileOutput}`,
        );
      }

      const text = fileOutput || fallbackStdout;
      if (!text) {
        throwIfFailedExit('codex', res.exitCode, res.stdout, res.stderr);
        throw new LlmCliError('LLM_BAD_JSON', 'codex CLI returned empty output', {
          cli: 'codex',
        });
      }

      return {
        text,
        raw: fileOutput || res.stdout,
        durationMs: res.durationMs,
        model: req.model?.trim() || undefined,
      };
    } finally {
      cleanupTempDir(tempDir);
    }
  },
};

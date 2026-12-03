import os from 'node:os';
import { z } from 'zod';
import { classifyCliErrorText, resolveCliExecutable, runCliProcess } from '../spawnCli';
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

const MAX_INLINE_ARGV_SYSTEM_CHARS = 4000;
const MAX_INLINE_ARGV_SCHEMA_CHARS = 8000;

const ClaudeJsonEnvelopeSchema = z.object({
  type: z.string().optional(),
  is_error: z.boolean().optional(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  error: z.string().optional(),
});

const ClaudeAuthStatusSchema = z.object({
  loggedIn: z.boolean(),
});

function parseClaudeEnvelope(stdout: string): z.infer<typeof ClaudeJsonEnvelopeSchema> {
  const trimmed = stdout.trim();
  if (!trimmed) {
    throw new LlmCliError('LLM_BAD_JSON', 'claude CLI returned empty stdout', { cli: 'claude' });
  }

  try {
    return ClaudeJsonEnvelopeSchema.parse(JSON.parse(trimmed));
  } catch {
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('{') && line.endsWith('}'));
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (!line) continue;
      try {
        return ClaudeJsonEnvelopeSchema.parse(JSON.parse(line));
      } catch {
        // Scan backwards for JSON result object.
      }
    }
  }

  throw new LlmCliError('LLM_BAD_JSON', 'claude CLI did not return valid JSON output', {
    cli: 'claude',
  });
}

function isUnsupportedEffortError(text: string): boolean {
  return (
    /--effort|effort\s+(is\s+)?not\s+supported|unknown\s+option.*effort|invalid\s+effort|does\s+not\s+support\s+effort/i.test(
      text,
    )
  );
}

export const claudeAdapter: CliAdapter = {
  id: 'claude',
  supportsImages: false,

  async detect(customPath?: string): Promise<CliDetectResult> {
    return runDetectBase('claude', false, customPath, async (resolvedPath) => {
      try {
        const authRes = await runCliProcess({
          commandPath: resolvedPath,
          args: ['auth', 'status'],
          cwd: os.tmpdir(),
          timeoutMs: DETECT_TIMEOUT_MS,
        });
        const parsed = ClaudeAuthStatusSchema.safeParse(JSON.parse(authRes.stdout.trim()));
        if (parsed.success) {
          return parsed.data.loggedIn
            ? { loggedIn: true }
            : { loggedIn: false, errorCode: 'CLI_NOT_LOGGED_IN' };
        }
      } catch {
        // Fallback when fake/older CLI does not support `auth status`.
      }
      return { loggedIn: true };
    });
  },

  async run(req: CliRequest, signal: AbortSignal, customPath?: string): Promise<CliResult> {
    const commandPath = requireResolvedPath(
      'claude',
      await resolveCliExecutable('claude', customPath),
    );

    const invokeClaude = async (includeEffort: boolean) => {
      const args: string[] = [
        '-p',
        '--output-format',
        'json',
        '--tools',
        '',
        '--strict-mcp-config',
        '--disable-slash-commands',
        '--no-session-persistence',
        '--permission-prompts',
        'none',
      ];

      if (req.model?.trim()) {
        args.push('--model', req.model.trim());
      }
      if (includeEffort && req.effort) {
        args.push('--effort', req.effort);
      }

      const systemText = req.system?.trim();
      let stdinPrompt = req.prompt;
      if (systemText) {
        if (systemText.length <= MAX_INLINE_ARGV_SYSTEM_CHARS) {
          args.push('--system-prompt', systemText);
        } else {
          stdinPrompt = composeCombinedPrompt(systemText, req.prompt);
        }
      }

      const normalizedSchema = normalizeObjectJsonSchema(req.jsonSchema);
      if (normalizedSchema) {
        const schemaStr = JSON.stringify(normalizedSchema);
        if (schemaStr.length <= MAX_INLINE_ARGV_SCHEMA_CHARS) {
          args.push('--json-schema', schemaStr);
        }
      }

      return await runCliProcess({
        commandPath,
        args,
        cwd: req.cwd,
        stdinText: stdinPrompt,
        timeoutMs: computeHardTimeoutMs(req.timeoutSec),
        signal,
      });
    };

    let res = await invokeClaude(Boolean(req.effort));
    if (
      req.effort &&
      res.exitCode !== 0 &&
      isUnsupportedEffortError(`${res.stderr}\n${res.stdout}`)
    ) {
      res = await invokeClaude(false);
    }

    if (!res.stdout.trim()) {
      throwIfFailedExit('claude', res.exitCode, res.stdout, res.stderr);
    }

    let envelope: z.infer<typeof ClaudeJsonEnvelopeSchema>;
    try {
      envelope = parseClaudeEnvelope(res.stdout);
    } catch (parseErr) {
      if (res.exitCode !== 0) {
        throwIfFailedExit('claude', res.exitCode, res.stdout, res.stderr);
      }
      throw parseErr;
    }

    if (envelope.is_error) {
      throw classifyCliErrorText(
        'claude',
        res.exitCode,
        `${envelope.error ?? ''}\n${envelope.result ?? ''}\n${res.stderr}`,
      );
    }

    throwIfFailedExit('claude', res.exitCode, res.stdout, res.stderr);

    const text =
      envelope.structured_output !== undefined && envelope.structured_output !== null
        ? JSON.stringify(envelope.structured_output)
        : (envelope.result ?? '').trim();

    if (!text) {
      throw new LlmCliError('LLM_BAD_JSON', 'claude CLI returned empty result', {
        cli: 'claude',
      });
    }

    return {
      text,
      raw: res.stdout,
      durationMs: res.durationMs,
      model: req.model?.trim() || undefined,
    };
  },
};

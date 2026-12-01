import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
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
  normalizeObjectJsonSchema,
  requireResolvedPath,
  runDetectBase,
  throwIfFailedExit,
} from './shared';

const AgyResultPayloadSchema = z.object({
  conversation_id: z.string().optional(),
  status: z.string(),
  response: z.string().optional().default(''),
  error: z.string().optional(),
  finished_reason: z.string().optional(),
});

const AgyStreamEventSchema = z.object({
  event: z.string(),
  result: AgyResultPayloadSchema.optional(),
});

interface ParsedAgyResult {
  status: string;
  response: string;
  error?: string;
  finishedReason?: string;
}

function parseAgyOutput(stdout: string): ParsedAgyResult {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{') && line.endsWith('}'));

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    try {
      const rawObj: unknown = JSON.parse(line);
      const streamParsed = AgyStreamEventSchema.safeParse(rawObj);
      if (streamParsed.success && streamParsed.data.event === 'result' && streamParsed.data.result) {
        return {
          status: streamParsed.data.result.status,
          response: streamParsed.data.result.response,
          error: streamParsed.data.result.error,
          finishedReason: streamParsed.data.result.finished_reason,
        };
      }

      const directParsed = AgyResultPayloadSchema.safeParse(rawObj);
      if (directParsed.success) {
        return {
          status: directParsed.data.status,
          response: directParsed.data.response,
          error: directParsed.data.error,
          finishedReason: directParsed.data.finished_reason,
        };
      }
    } catch {
      // Keep scanning backwards for the final JSON result event.
    }
  }

  throw new LlmCliError('LLM_BAD_JSON', 'agy CLI did not emit a valid JSON result event', {
    cli: 'agy',
  });
}

function isUnsupportedEffortError(text: string): boolean {
  return (
    /--effort\s+is\s+not\s+supported/i.test(text) ||
    /invalid\s+model\s+selection[\s\S]*--effort/i.test(text)
  );
}

export const agyAdapter: CliAdapter = {
  id: 'agy',
  supportsImages: false,

  async detect(customPath?: string): Promise<CliDetectResult> {
    return runDetectBase('agy', false, customPath);
  },

  async run(req: CliRequest, signal: AbortSignal, customPath?: string): Promise<CliResult> {
    const commandPath = requireResolvedPath('agy', await resolveCliExecutable('agy', customPath));
    const tempDir = createIsolatedTempDir('promo-agy-');

    try {
      const timeoutSec = Math.max(1, Math.floor(req.timeoutSec));
      const normalizedSchema = normalizeObjectJsonSchema(req.jsonSchema);
      let schemaPath: string | null = null;
      if (normalizedSchema) {
        schemaPath = path.join(tempDir, 'schema.json');
        writeFileSync(schemaPath, JSON.stringify(normalizedSchema), 'utf8');
      }

      const combinedPrompt = composeCombinedPrompt(req.system, req.prompt);
      const stdinPayload = `${JSON.stringify({
        event: 'user',
        message: { role: 'user', content: combinedPrompt },
      })}\n`;

      const invokeAgy = async (includeEffort: boolean) => {
        const args: string[] = [
          '--input-format',
          'stream-json',
          '--output-format',
          'stream-json',
          '--disable-slash-commands',
          '--print-timeout',
          `${timeoutSec}s`,
          '--sandbox',
          '--mode',
          'plan',
        ];
        if (req.model?.trim()) {
          args.push('--model', req.model.trim());
        }
        if (includeEffort && req.effort) {
          args.push('--effort', req.effort);
        }
        if (schemaPath) {
          args.push('--json-schema', schemaPath);
        }

        return await runCliProcess({
          commandPath,
          args,
          cwd: req.cwd,
          stdinText: stdinPayload,
          timeoutMs: computeHardTimeoutMs(timeoutSec),
          signal,
        });
      };

      let res = await invokeAgy(Boolean(req.effort));
      if (
        req.effort &&
        res.exitCode !== 0 &&
        isUnsupportedEffortError(`${res.stderr}\n${res.stdout}`)
      ) {
        res = await invokeAgy(false);
      }

      if (!res.stdout.trim()) {
        throwIfFailedExit('agy', res.exitCode, res.stdout, res.stderr);
      }

      let parsed: ParsedAgyResult;
      try {
        parsed = parseAgyOutput(res.stdout);
      } catch (parseErr) {
        if (res.exitCode !== 0) {
          throwIfFailedExit('agy', res.exitCode, res.stdout, res.stderr);
        }
        throw parseErr;
      }

      if (parsed.finishedReason === 'print_timeout') {
        throw new LlmCliError('CLI_TIMEOUT', 'agy CLI hit --print-timeout before completion', {
          cli: 'agy',
        });
      }

      if (parsed.status.toUpperCase() !== 'SUCCESS') {
        throw classifyCliErrorText(
          'agy',
          res.exitCode,
          `${parsed.error ?? ''}\n${res.stderr}\n${res.stdout}`,
        );
      }

      throwIfFailedExit('agy', res.exitCode, res.stdout, res.stderr);

      const text = parsed.response.trim();
      if (!text) {
        throw new LlmCliError('LLM_BAD_JSON', 'agy CLI returned empty response text', {
          cli: 'agy',
        });
      }

      return {
        text,
        raw: res.stdout,
        durationMs: res.durationMs,
        model: req.model?.trim() || undefined,
      };
    } finally {
      cleanupTempDir(tempDir);
    }
  },
};

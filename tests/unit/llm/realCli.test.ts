import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { detectClis, generateJson, getCliAdapter, LlmCliError } from '../../../src/main/llm';

const PingSchema = z.object({
  ok: z.literal(true),
});

const PING_JSON_SCHEMA = {
  type: 'object',
  properties: { ok: { type: 'boolean' } },
  required: ['ok'],
  additionalProperties: false,
};

describe.skipIf(process.env.REAL_CLI !== '1')('Real CLI contract smoke test (REAL_CLI=1)', () => {
  it('verifies installed logged-in CLIs return valid {"ok":true} JSON', async () => {
    const detected = await detectClis({ forceRefresh: true });
    const available = detected.filter((d) => d.found && d.loggedIn !== false);
    expect(available.length).toBeGreaterThan(0);

    for (const cli of available) {
      const tmpDir = mkdtempSync(path.join(os.tmpdir(), `promo-real-${cli.id}-`));
      try {
        const model =
          cli.id === 'codex' ? process.env.REAL_CLI_CODEX_MODEL : undefined;
        try {
          const res = await generateJson({
            agent: 'smoke',
            adapter: getCliAdapter(cli.id),
            prompt: 'Return JSON {"ok":true}',
            schema: PingSchema,
            jsonSchema: PING_JSON_SCHEMA,
            model,
            timeoutSec: 30,
            cwd: tmpDir,
          });
          expect(res).toEqual({ ok: true });
        } catch (err) {
          // Local ~/.codex/config.toml may pin a model unsupported by ChatGPT OAuth; retry with supported model.
          if (
            cli.id === 'codex' &&
            err instanceof LlmCliError &&
            /not supported/i.test(err.message)
          ) {
            const fallbackRes = await generateJson({
              agent: 'smoke',
              adapter: getCliAdapter('codex'),
              prompt: 'Return JSON {"ok":true}',
              schema: PingSchema,
              jsonSchema: PING_JSON_SCHEMA,
              model: 'gpt-6-luna',
              timeoutSec: 30,
              cwd: tmpDir,
            });
            expect(fallbackRes).toEqual({ ok: true });
            continue;
          }
          throw err;
        }
      } finally {
        rmSync(tmpDir, { recursive: true, force: true });
      }
    }
  }, 120_000);
});

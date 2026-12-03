import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { agyAdapter } from '../../../src/main/llm/cliAdapters/agy';
import { claudeAdapter } from '../../../src/main/llm/cliAdapters/claude';
import { codexAdapter } from '../../../src/main/llm/cliAdapters/codex';
import { clearDetectCache, detectClis, testCliConnection } from '../../../src/main/llm/detectClis';
import { generateJson } from '../../../src/main/llm/generateJson';
import { buildSpawnSpec } from '../../../src/main/llm/spawnCli';
import type { CliAdapter, CliId } from '../../../src/main/llm/types';

const FAKE_CLI_PATH = path.resolve(process.cwd(), 'tests', 'fixtures', 'cli', 'fake-cli.mjs');

const OutputSchema = z.object({
  ok: z.boolean(),
  title: z.string(),
  score: z.number(),
});

const SAMPLE_JSON_SCHEMA = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    title: { type: 'string' },
    score: { type: 'number' },
  },
  required: ['ok', 'title', 'score'],
};

interface FakeLogEntry {
  mode: string;
  scenario: string;
  argv: string[];
  cwd: string;
  stdin: string;
  schemaFileContent: string | null;
}

describe('CLI adapters (fake Node runner)', () => {
  let tempRoot = '';
  let emptyCwd = '';
  let logFile = '';
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of [
      'FAKE_CLI_MODE',
      'FAKE_CLI_SCENARIO',
      'FAKE_CLI_LOG',
      'FAKE_CLI_LOGGED_IN',
      'FAKE_CLI_SPAWN_CHILD',
    ]) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }

    tempRoot = mkdtempSync(path.join(os.tmpdir(), 'promo-cli-test-'));
    emptyCwd = path.join(tempRoot, 'empty-cwd');
    logFile = path.join(tempRoot, 'calls.jsonl');
    process.env.FAKE_CLI_LOG = logFile;
    clearDetectCache();
  });

  afterEach(() => {
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
    rmSync(tempRoot, { recursive: true, force: true });
  });

  function readLogs(): FakeLogEntry[] {
    if (!existsSync(logFile)) return [];
    return readFileSync(logFile, 'utf8')
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as FakeLogEntry);
  }

  it('builds safe Windows cmd.exe vs direct exe spawn specs without shell interpolation', () => {
    const exeSpec = buildSpawnSpec('C:\\Tools\\agy.exe', ['--version']);
    expect(exeSpec).toEqual({ command: 'C:\\Tools\\agy.exe', args: ['--version'] });

    if (process.platform === 'win32') {
      const cmdSpec = buildSpawnSpec('C:\\Users\\test\\npm\\codex.cmd', ['exec', '-']);
      expect(cmdSpec.command.toLowerCase()).toContain('cmd.exe');
      expect(cmdSpec.args).toEqual(['/d', '/s', '/c', 'C:\\Users\\test\\npm\\codex.cmd', 'exec', '-']);
    }
  });

  it.each<[CliId, CliAdapter]>([
    ['agy', agyAdapter],
    ['claude', claudeAdapter],
    ['codex', codexAdapter],
  ])('%s adapter sends prompt via stdin, strips $schema, and cleans up temp files', async (id, adapter) => {
    process.env.FAKE_CLI_MODE = id;
    process.env.FAKE_CLI_SCENARIO = 'success';

    const longPrompt = `Analyze $(whoami) & | > < " '\n${'x'.repeat(40_000)}`;
    const parsed = await generateJson({
      agent: 'scriptwriter',
      adapter,
      system: 'Keep it concise.',
      prompt: longPrompt,
      schema: OutputSchema,
      jsonSchema: SAMPLE_JSON_SCHEMA,
      model: 'test-model',
      effort: 'medium',
      cwd: emptyCwd,
      customPath: FAKE_CLI_PATH,
      images: id === 'codex' ? ['C:\\tmp\\shot.png'] : undefined,
    });

    expect(parsed).toEqual({ ok: true, title: 'Smart Water Bottle', score: 9 });

    const logs = readLogs();
    expect(logs).toHaveLength(1);
    const call = logs[0]!;
    expect(call.cwd).toBe(emptyCwd);
    expect(call.argv.join(' ')).not.toContain('Analyze $(whoami)');

    if (id === 'agy') {
      expect(call.argv).not.toContain('-p');
      expect(call.argv).not.toContain('--print');
      expect(call.argv).toContain('--input-format');
      expect(call.argv).toContain('--output-format');
      expect(call.argv).toContain('--sandbox');
      expect(call.argv).toContain('--mode');
      expect(call.argv).toContain('plan');
      expect(call.argv).toContain('--effort');
      expect(call.argv).toContain('medium');
      const stdinPayload = JSON.parse(call.stdin.trim()) as { event: string; message: { content: string } };
      expect(stdinPayload.event).toBe('user');
      expect(stdinPayload.message.content).toContain('Keep it concise.');
      expect(stdinPayload.message.content).toContain(longPrompt);
      const schemaIdx = call.argv.indexOf('--json-schema');
      expect(schemaIdx).toBeGreaterThan(-1);
      expect(existsSync(call.argv[schemaIdx + 1]!)).toBe(false);
    } else if (id === 'claude') {
      expect(call.stdin).toContain(longPrompt);
      expect(call.argv).toContain('-p');
      expect(call.argv).not.toContain('--bare');
      expect(call.argv).toContain('--tools');
      expect(call.argv).toContain('--strict-mcp-config');
      expect(call.argv).toContain('--permission-prompts');
      expect(call.argv).toContain('--json-schema');
    } else {
      expect(call.stdin).toContain(longPrompt);
      expect(call.argv).toContain('exec');
      expect(call.argv).toContain('--sandbox');
      expect(call.argv).toContain('read-only');
      expect(call.argv).toContain('--skip-git-repo-check');
      expect(call.argv).toContain('-i');
      expect(call.argv.at(-1)).toBe('-');
      const outIdx = call.argv.indexOf('-o');
      const schemaIdx = call.argv.indexOf('--output-schema');
      expect(existsSync(call.argv[outIdx + 1]!)).toBe(false);
      expect(existsSync(call.argv[schemaIdx + 1]!)).toBe(false);
    }

    expect(call.schemaFileContent).toBeTruthy();
    expect(JSON.parse(call.schemaFileContent!)).not.toHaveProperty('$schema');
  });

  it.each<[CliId, CliAdapter]>([
    ['agy', agyAdapter],
    ['claude', claudeAdapter],
    ['codex', codexAdapter],
  ])('%s handles fenced, chatty, repair-then-success, not-logged-in, quota, and >5MB stdout', async (id, adapter) => {
    process.env.FAKE_CLI_MODE = id;

    for (const scenario of ['fenced', 'chatty', 'repair-then-success'] as const) {
      process.env.FAKE_CLI_SCENARIO = scenario;
      const res = await generateJson({
        agent: 'strategist',
        adapter,
        prompt: 'Test',
        schema: OutputSchema,
        cwd: emptyCwd,
        customPath: FAKE_CLI_PATH,
      });
      expect(res.ok).toBe(true);
    }

    process.env.FAKE_CLI_SCENARIO = 'not-logged-in';
    await expect(
      adapter.run({ prompt: 'Test', timeoutSec: 10, cwd: emptyCwd }, new AbortController().signal, FAKE_CLI_PATH),
    ).rejects.toMatchObject({ code: 'CLI_NOT_LOGGED_IN' });

    process.env.FAKE_CLI_SCENARIO = 'quota';
    await expect(
      adapter.run({ prompt: 'Test', timeoutSec: 10, cwd: emptyCwd }, new AbortController().signal, FAKE_CLI_PATH),
    ).rejects.toMatchObject({ code: 'CLI_QUOTA' });

    process.env.FAKE_CLI_SCENARIO = 'huge';
    await expect(
      adapter.run({ prompt: 'Test', timeoutSec: 10, cwd: emptyCwd }, new AbortController().signal, FAKE_CLI_PATH),
    ).rejects.toMatchObject({ code: 'LLM_BAD_JSON' });
  });

  it('kills process tree on AbortSignal and on agy print_timeout', async () => {
    process.env.FAKE_CLI_MODE = 'agy';
    process.env.FAKE_CLI_SCENARIO = 'timeout';
    process.env.FAKE_CLI_SPAWN_CHILD = '1';

    const ac = new AbortController();
    setTimeout(() => ac.abort(), 150);
    await expect(
      agyAdapter.run({ prompt: 'Hang', timeoutSec: 10, cwd: emptyCwd }, ac.signal, FAKE_CLI_PATH),
    ).rejects.toMatchObject({ code: 'RENDER_CANCELLED' });

    process.env.FAKE_CLI_SPAWN_CHILD = '0';
    process.env.FAKE_CLI_SCENARIO = 'print-timeout';
    await expect(
      agyAdapter.run({ prompt: 'Timeout', timeoutSec: 10, cwd: emptyCwd }, new AbortController().signal, FAKE_CLI_PATH),
    ).rejects.toMatchObject({ code: 'CLI_TIMEOUT' });
  });

  it('detects version, auth status, and runs connection test {"ok":true}', async () => {
    process.env.FAKE_CLI_MODE = 'claude';
    process.env.FAKE_CLI_SCENARIO = 'success';
    process.env.FAKE_CLI_LOGGED_IN = '1';

    const detected = await detectClis({
      customPaths: {
        claude: FAKE_CLI_PATH,
        codex: 'C:\\non-existent-path\\codex.exe',
        agy: 'C:\\non-existent-path\\agy.exe',
      },
    });

    const claudeDetect = detected.find((d) => d.id === 'claude');
    expect(claudeDetect).toMatchObject({
      id: 'claude',
      found: true,
      version: '2.1.332',
      loggedIn: true,
      supportsImages: false,
    });
    expect(detected.find((d) => d.id === 'codex')?.found).toBe(false);

    const conn = await testCliConnection({ cliId: 'claude', customPath: FAKE_CLI_PATH });
    expect(conn.cliId).toBe('claude');
    expect(conn.parsedOk).toBe(true);
    expect(conn.latencyMs).toBeGreaterThanOrEqual(0);
    expect(conn.version).toBe('2.1.332');

    process.env.FAKE_CLI_LOGGED_IN = '0';
    await expect(
      testCliConnection({ cliId: 'claude', customPath: FAKE_CLI_PATH }),
    ).rejects.toMatchObject({ code: 'CLI_NOT_LOGGED_IN' });
  });

  it('retries agy once without --effort when current model rejects --effort', async () => {
    process.env.FAKE_CLI_MODE = 'agy';
    process.env.FAKE_CLI_SCENARIO = 'unsupported-effort';

    const res = await agyAdapter.run(
      { prompt: 'Build storyboard', effort: 'medium', timeoutSec: 15, cwd: emptyCwd },
      new AbortController().signal,
      FAKE_CLI_PATH,
    );

    expect(JSON.parse(res.text)).toMatchObject({ ok: true });
    const logs = readLogs();
    expect(logs).toHaveLength(2);
    expect(logs[0]?.argv).toContain('--effort');
    expect(logs[1]?.argv).not.toContain('--effort');
  });

  it('retries claude once without --effort and codex once without model_reasoning_effort when rejected', async () => {
    process.env.FAKE_CLI_MODE = 'claude';
    process.env.FAKE_CLI_SCENARIO = 'unsupported-effort';

    const claudeRes = await claudeAdapter.run(
      { prompt: 'Build script', effort: 'high', timeoutSec: 15, cwd: emptyCwd },
      new AbortController().signal,
      FAKE_CLI_PATH,
    );
    expect(JSON.parse(claudeRes.text)).toMatchObject({ ok: true });
    const claudeLogs = readLogs();
    expect(claudeLogs).toHaveLength(2);
    expect(claudeLogs[0]?.argv).toContain('--effort');
    expect(claudeLogs[1]?.argv).not.toContain('--effort');

    const codexScriptPath = path.join(tempRoot, 'fake-codex-effort.mjs');
    const codexLogPath = path.join(tempRoot, 'codex-calls.jsonl');
    writeFileSync(
      codexScriptPath,
      [
        `import { appendFileSync, writeFileSync } from 'node:fs';`,
        `const args = process.argv.slice(2);`,
        `appendFileSync(${JSON.stringify(codexLogPath)}, JSON.stringify(args) + '\\n');`,
        `if (args.some((a) => a.includes('model_reasoning_effort'))) {`,
        `  process.stderr.write('error: model_reasoning_effort is not supported for this model\\n');`,
        `  process.exit(1);`,
        `}`,
        `const outIdx = args.indexOf('-o');`,
        `if (outIdx >= 0 && args[outIdx + 1]) writeFileSync(args[outIdx + 1], '{"ok":true}', 'utf8');`,
        `process.exit(0);`,
      ].join('\n'),
      'utf8',
    );

    const codexRes = await codexAdapter.run(
      { prompt: 'Build script', effort: 'high', timeoutSec: 15, cwd: emptyCwd },
      new AbortController().signal,
      codexScriptPath,
    );
    expect(JSON.parse(codexRes.text)).toEqual({ ok: true });
    const codexCalls = readFileSync(codexLogPath, 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line) as string[]);
    expect(codexCalls).toHaveLength(2);
    expect(codexCalls[0]?.some((a) => a.includes('model_reasoning_effort'))).toBe(true);
    expect(codexCalls[1]?.some((a) => a.includes('model_reasoning_effort'))).toBe(false);
  });
});

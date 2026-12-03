import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { runRoleJson } from '../../../src/main/agents/cliRunner';
import { buildDefaultSettings } from '../../../src/main/db/repos/settingsRepo';
import {
  configureOpenAiCompatRuntime,
  fetchOpenAiCompatModels,
  openaiCompatAdapter,
  stripThinkBlocks,
  validateOpenAiCompatBaseUrl,
} from '../../../src/main/llm/cliAdapters/openaiCompat';
import type { GenerateJsonParams } from '../../../src/main/llm/types';

interface RecordedRequest {
  method: string;
  url: string;
  auth: string | undefined;
  body: Record<string, unknown> | null;
}

describe('openaiCompatAdapter & cliRunner integration', () => {
  let server: http.Server;
  let baseUrl = '';
  let scenario:
    | 'ok'
    | 'reject-response-format-once'
    | 'think-block'
    | 'auth-401'
    | 'quota-429'
    | 'models-ok'
    | 'models-500' = 'ok';
  let requests: RecordedRequest[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        let parsedBody: Record<string, unknown> | null = null;
        if (rawBody) {
          try {
            parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
          } catch {
            parsedBody = null;
          }
        }
        requests.push({
          method: req.method ?? 'GET',
          url: req.url ?? '/',
          auth: req.headers.authorization,
          body: parsedBody,
        });

        if (req.url === '/v1/models') {
          if (scenario === 'models-500') {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'server error' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              object: 'list',
              data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }],
            }),
          );
          return;
        }

        if (req.url === '/v1/chat/completions') {
          if (scenario === 'auth-401') {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { message: 'Invalid API key' } }));
            return;
          }
          if (scenario === 'quota-429') {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { message: 'Rate limit exceeded' } }));
            return;
          }
          if (scenario === 'reject-response-format-once' && parsedBody?.response_format) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                error: { message: 'response_format json_object is not supported for this model' },
              }),
            );
            return;
          }
          const content =
            scenario === 'think-block'
              ? '<think>step 1\nstep 2</think>\n{"ok":true,"title":"DeepSeek R1"}'
              : '{"ok":true,"title":"DeepSeek Chat"}';
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'chatcmpl-test',
              model: String(parsedBody?.model ?? 'deepseek-chat'),
              choices: [{ index: 0, message: { role: 'assistant', content } }],
            }),
          );
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}/v1`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  afterEach(() => {
    requests = [];
    scenario = 'ok';
    configureOpenAiCompatRuntime({
      getConfig: () => ({
        preset: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        supportsImages: false,
      }),
      getApiKey: () => null,
    });
  });

  it('enforces SSRF URL validation while allowing localhost/127.0.0.1 and public HTTPS', () => {
    expect(validateOpenAiCompatBaseUrl('https://api.deepseek.com/v1/')).toBe(
      'https://api.deepseek.com/v1',
    );
    expect(validateOpenAiCompatBaseUrl('http://127.0.0.1:11434/v1')).toBe(
      'http://127.0.0.1:11434/v1',
    );
    expect(validateOpenAiCompatBaseUrl('http://localhost:11434/v1')).toBe(
      'http://localhost:11434/v1',
    );

    expect(() => validateOpenAiCompatBaseUrl('file:///etc/passwd')).toThrow();
    expect(() => validateOpenAiCompatBaseUrl('http://169.254.169.254/latest')).toThrow();
    expect(() => validateOpenAiCompatBaseUrl('http://10.0.0.5/v1')).toThrow();
    expect(() => validateOpenAiCompatBaseUrl('http://192.168.1.10/v1')).toThrow();
    expect(() => validateOpenAiCompatBaseUrl('http://172.16.0.4/v1')).toThrow();
  });

  it('sends DeepSeek JSON request with Bearer token and parses response', async () => {
    configureOpenAiCompatRuntime({
      getConfig: () => ({ preset: 'deepseek', baseUrl, supportsImages: true }),
      getApiKey: () => 'sk-test-secret',
    });

    expect(openaiCompatAdapter.supportsImages).toBe(true);
    const detected = await openaiCompatAdapter.detect();
    expect(detected).toMatchObject({
      id: 'openai_compat',
      found: true,
      loggedIn: true,
      supportsImages: true,
    });

    const result = await openaiCompatAdapter.run(
      {
        system: 'Be concise.',
        prompt: 'Return JSON',
        jsonSchema: { type: 'object', properties: { ok: { type: 'boolean' } } },
        model: 'deepseek-chat',
        timeoutSec: 15,
        cwd: process.cwd(),
      },
      new AbortController().signal,
    );

    expect(JSON.parse(result.text)).toEqual({ ok: true, title: 'DeepSeek Chat' });
    expect(requests.at(-1)?.auth).toBe('Bearer sk-test-secret');
    expect(requests.at(-1)?.body?.model).toBe('deepseek-chat');
    expect(requests.at(-1)?.body?.response_format).toEqual({ type: 'json_object' });
  });

  it('retries once without response_format when HTTP 400 rejects it and strips <think> blocks', async () => {
    configureOpenAiCompatRuntime({
      getConfig: () => ({ preset: 'deepseek', baseUrl, supportsImages: false }),
      getApiKey: () => 'sk-test-secret',
    });

    scenario = 'reject-response-format-once';
    const retryRes = await openaiCompatAdapter.run(
      {
        prompt: 'Return JSON',
        jsonSchema: { type: 'object', properties: { ok: { type: 'boolean' } } },
        model: 'deepseek-reasoner',
        timeoutSec: 15,
        cwd: process.cwd(),
      },
      new AbortController().signal,
    );
    expect(JSON.parse(retryRes.text)).toMatchObject({ ok: true });
    expect(requests).toHaveLength(2);
    expect(requests[0]?.body?.response_format).toEqual({ type: 'json_object' });
    expect(requests[1]?.body?.response_format).toBeUndefined();

    requests = [];
    scenario = 'think-block';
    const thinkRes = await openaiCompatAdapter.run(
      {
        prompt: 'Return JSON',
        model: 'deepseek-reasoner',
        timeoutSec: 15,
        cwd: process.cwd(),
      },
      new AbortController().signal,
    );
    expect(stripThinkBlocks('<think>abc</think>{"a":1}')).toBe('{"a":1}');
    expect(JSON.parse(thinkRes.text)).toEqual({ ok: true, title: 'DeepSeek R1' });
  });

  it('maps HTTP 401/429 to CLI_NOT_LOGGED_IN / CLI_QUOTA and fetches remote /models with preset fallback', async () => {
    configureOpenAiCompatRuntime({
      getConfig: () => ({ preset: 'deepseek', baseUrl, supportsImages: false }),
      getApiKey: () => 'sk-test-secret',
    });

    scenario = 'auth-401';
    await expect(
      openaiCompatAdapter.run(
        { prompt: 'Hi', timeoutSec: 15, cwd: process.cwd() },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'CLI_NOT_LOGGED_IN' });

    scenario = 'quota-429';
    await expect(
      openaiCompatAdapter.run(
        { prompt: 'Hi', timeoutSec: 15, cwd: process.cwd() },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'CLI_QUOTA' });

    scenario = 'models-ok';
    const remoteModels = await fetchOpenAiCompatModels(baseUrl, 'sk-test-secret', 'deepseek');
    expect(remoteModels).toEqual({
      models: ['deepseek-chat', 'deepseek-reasoner'],
      source: 'remote',
    });

    scenario = 'models-500';
    const fallbackModels = await fetchOpenAiCompatModels(baseUrl, 'sk-test-secret', 'deepseek');
    expect(fallbackModels.source).toBe('preset');
    expect(fallbackModels.models).toContain('deepseek-chat');
  });

  it('cliRunner passes customPath and resolves defaultModels vs per-role model override', async () => {
    const settings = buildDefaultSettings('en');
    settings.defaultCli = 'claude';
    settings.cliCustomPaths.claude = 'C:\\Custom\\claude.exe';
    settings.defaultModels.claude = 'claude-sonnet-4-6';
    settings.defaultModels.openai_compat = 'deepseek-chat';
    settings.agentAssignments.scriptwriter = { cli: 'openai_compat', model: 'deepseek-reasoner' };

    const captured: Array<{ customPath?: string; model?: string; adapterId: string }> = [];
    const fakeInvoke = async <T,>(
      params: GenerateJsonParams<T>,
    ): Promise<T> => {
      captured.push({
        customPath: params.customPath,
        model: params.model,
        adapterId: params.adapter.id,
      });
      return { ok: true } as T;
    };

    const res1 = await runRoleJson({
      role: 'strategist',
      schema: z.object({ ok: z.boolean() }),
      prompt: 'Plan',
      promptVersion: 1,
      ctx: {
        settings,
        signal: new AbortController().signal,
        generateJsonImpl: fakeInvoke,
      },
    });
    expect(res1.model).toBe('claude-sonnet-4-6');
    expect(res1.producedBy).toBe('claude:claude-sonnet-4-6@promptV1');
    expect(captured[0]).toEqual({
      adapterId: 'claude',
      customPath: 'C:\\Custom\\claude.exe',
      model: 'claude-sonnet-4-6',
    });

    const res2 = await runRoleJson({
      role: 'scriptwriter',
      schema: z.object({ ok: z.boolean() }),
      prompt: 'Write',
      promptVersion: 2,
      ctx: {
        settings,
        signal: new AbortController().signal,
        generateJsonImpl: fakeInvoke,
      },
    });
    expect(res2.model).toBe('deepseek-reasoner');
    expect(res2.producedBy).toBe('openai_compat:deepseek-reasoner@promptV2');
    expect(captured[1]).toEqual({
      adapterId: 'openai_compat',
      customPath: undefined,
      model: 'deepseek-reasoner',
    });
  });
});

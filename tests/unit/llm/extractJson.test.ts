import { describe, expect, it } from 'vitest';
import { extractJson } from '../../../src/main/llm/extractJson';
import { LlmCliError } from '../../../src/main/llm/types';

describe('extractJson', () => {
  it('parses clean JSON object and array directly', () => {
    expect(extractJson('{"ok":true,"count":3}')).toEqual({ ok: true, count: 3 });
    expect(extractJson('[{"id":1},{"id":2}]')).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('strips markdown json and bare code fences', () => {
    const fencedJson = 'Here you go:\n```json\n{"ok":true,"title":"Sản phẩm"}\n```\nDone.';
    expect(extractJson(fencedJson)).toEqual({ ok: true, title: 'Sản phẩm' });

    const bareFence = '```\n{"nested":{"arr":[1,2,3]}}\n```';
    expect(extractJson(bareFence)).toEqual({ nested: { arr: [1, 2, 3] } });
  });

  it('extracts valid JSON despite surrounding prose, stray braces, and escaped quotes inside strings', () => {
    const chatty = [
      'Analyzing {context} before answering...',
      'Result: {"message":"Value with {braces} and \\"quotes\\" inside","items":[{"n":1},{"n":2}]}',
      'Trailing commentary {ignored}.',
    ].join('\n');

    expect(extractJson(chatty)).toEqual({
      message: 'Value with {braces} and "quotes" inside',
      items: [{ n: 1 }, { n: 2 }],
    });
  });

  it('throws LLM_BAD_JSON on empty or non-JSON input', () => {
    expect(() => extractJson('   ')).toThrowError(LlmCliError);
    try {
      extractJson('No JSON here {broken');
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(LlmCliError);
      expect((err as LlmCliError).code).toBe('LLM_BAD_JSON');
    }
  });
});

import { LlmCliError } from './types';

function tryParseJson(candidate: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch {
    return { ok: false };
  }
}

function findBalancedJsonCandidates(text: string): string[] {
  const candidates: string[] = [];

  for (let start = 0; start < text.length; start++) {
    const openChar = text[start];
    if (openChar !== '{' && openChar !== '[') continue;

    const closeChar = openChar === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];

      if (escaped) {
        escaped = false;
        continue;
      }

      if (inString) {
        if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        continue;
      }

      if (ch === openChar) {
        depth++;
      } else if (ch === closeChar) {
        depth--;
        if (depth === 0) {
          candidates.push(text.slice(start, i + 1));
          break;
        }
      }
    }
  }

  return candidates;
}

/**
 * Extracts and parses the first valid JSON object or array from raw LLM text,
 * handling markdown code fences, surrounding prose, escaped strings, and nested braces.
 */
export function extractJson(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new LlmCliError('LLM_BAD_JSON', 'Model returned empty output when JSON was expected');
  }

  const direct = tryParseJson(trimmed);
  if (direct.ok && typeof direct.value === 'object' && direct.value !== null) {
    return direct.value;
  }

  // Prefer explicit ```json ... ``` or ``` ... ``` blocks first.
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)\s*```/gi;
  let fenceMatch: RegExpExecArray | null;
  while ((fenceMatch = fenceRegex.exec(trimmed)) !== null) {
    const block = fenceMatch[1]?.trim();
    if (!block) continue;

    const parsedBlock = tryParseJson(block);
    if (parsedBlock.ok && typeof parsedBlock.value === 'object' && parsedBlock.value !== null) {
      return parsedBlock.value;
    }

    for (const candidate of findBalancedJsonCandidates(block)) {
      const parsed = tryParseJson(candidate);
      if (parsed.ok) {
        return parsed.value;
      }
    }
  }

  // Fallback: scan the full text for the first balanced JSON block that parses cleanly.
  for (const candidate of findBalancedJsonCandidates(trimmed)) {
    const parsed = tryParseJson(candidate);
    if (parsed.ok) {
      return parsed.value;
    }
  }

  throw new LlmCliError('LLM_BAD_JSON', 'Could not extract valid JSON from model response');
}

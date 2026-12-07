import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getKnowledgeDir, getPromptsDir } from '../util/paths';

export type PromptName =
  | 'strategist'
  | 'algo-strategist'
  | 'scriptwriter'
  | 'algo-scriptwriter'
  | 'critic'
  | 'algo-critic'
  | 'read-aloud-reviewer'
  | 'storyboarder'
  | 'algo-storyboarder'
  | 'visual-qa';

export interface LoadedPrompt {
  name: PromptName;
  version: number;
  raw: string;
}

const PROMPT_VERSION_RE = /^<!--\s*promptVersion:\s*(\d+)\s*-->/i;

export function parsePromptVersion(content: string): number {
  const firstLine = content.split(/\r?\n/, 1)[0] ?? '';
  const match = PROMPT_VERSION_RE.exec(firstLine.trim());
  if (!match || !match[1]) {
    throw new Error('Prompt missing <!-- promptVersion: N --> header on first line');
  }
  return Number(match[1]);
}

export function getPromptVersion(name: PromptName): number {
  return loadPrompt(name).version;
}

export function loadPrompt(name: PromptName): LoadedPrompt {
  const filePath = path.join(getPromptsDir(), `${name}.md`);
  if (!existsSync(filePath)) {
    throw new Error(`Prompt file missing: ${filePath}`);
  }
  const raw = readFileSync(filePath, 'utf8');
  return {
    name,
    version: parsePromptVersion(raw),
    raw,
  };
}

export function loadKnowledge(name: string): string {
  const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(getKnowledgeDir(), `${safeName}.md`);
  if (!existsSync(filePath)) {
    throw new Error(`Knowledge file missing: ${filePath}`);
  }
  return readFileSync(filePath, 'utf8');
}

export function renderPrompt(
  name: PromptName,
  vars: Record<string, string>,
): { version: number; text: string } {
  const loaded = loadPrompt(name);

  let text = loaded.raw.replace(
    /\{\{knowledge:([a-zA-Z0-9_-]+)\}\}/g,
    (_, kName: string) => loadKnowledge(kName),
  );

  text = text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (full, key: string) =>
    key in vars ? vars[key]! : full,
  );

  return {
    version: loaded.version,
    text,
  };
}

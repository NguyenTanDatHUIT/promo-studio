import type { ZodType } from 'zod';

export type CliId = 'agy' | 'claude' | 'codex';

export type CliEffort = 'low' | 'medium' | 'high';

export type LlmErrorCode =
  | 'CLI_NOT_FOUND'
  | 'CLI_NOT_LOGGED_IN'
  | 'CLI_QUOTA'
  | 'CLI_TIMEOUT'
  | 'LLM_BAD_JSON'
  | 'LLM_UNAVAILABLE'
  | 'RENDER_CANCELLED'
  | 'INTERNAL';

export class LlmCliError extends Error {
  readonly code: LlmErrorCode;
  readonly params?: Record<string, string | number>;
  override readonly cause?: unknown;

  constructor(
    code: LlmErrorCode,
    message: string,
    params?: Record<string, string | number>,
    cause?: unknown,
  ) {
    super(message);
    this.name = 'LlmCliError';
    this.code = code;
    this.params = params;
    this.cause = cause;
  }
}

export interface CliDetectResult {
  id: CliId;
  found: boolean;
  path?: string;
  version?: string;
  loggedIn?: boolean;
  supportsImages: boolean;
  errorCode?: LlmErrorCode;
}

export interface CliRequest {
  system?: string;
  prompt: string;
  jsonSchema?: Record<string, unknown>;
  model?: string;
  effort?: CliEffort;
  timeoutSec: number;
  cwd: string;
  images?: string[];
}

export interface CliResult {
  text: string;
  raw: string;
  durationMs: number;
  model?: string;
}

export interface CliAdapter {
  readonly id: CliId;
  readonly supportsImages: boolean;
  detect(customPath?: string): Promise<CliDetectResult>;
  run(req: CliRequest, signal: AbortSignal, customPath?: string): Promise<CliResult>;
}

export interface GenerateJsonParams<T> {
  agent: string;
  adapter: CliAdapter;
  system?: string;
  prompt: string;
  schema: ZodType<T>;
  jsonSchema?: Record<string, unknown>;
  model?: string;
  effort?: CliEffort;
  timeoutSec?: number;
  cwd?: string;
  images?: string[];
  customPath?: string;
  maxRetries?: number;
  signal?: AbortSignal;
}

export interface LlmRunLogMeta {
  cli: CliId;
  agent: string;
  model?: string;
  durationMs: number;
  inputChars: number;
  outputChars: number;
  attempt: number;
}

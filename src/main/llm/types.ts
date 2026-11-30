import { AppError, type ErrorCode, type ErrorParams } from '@shared/errors';
import type { CliDetectEntry, CliId, EffortLevel } from '@shared/ipc-contract';
import type { ZodType } from 'zod';

export type { CliId };
export type CliEffort = EffortLevel;

export type LlmErrorCode = Extract<
  ErrorCode,
  | 'CLI_NOT_FOUND'
  | 'CLI_NOT_LOGGED_IN'
  | 'CLI_QUOTA'
  | 'CLI_TIMEOUT'
  | 'LLM_BAD_JSON'
  | 'LLM_UNAVAILABLE'
  | 'RENDER_CANCELLED'
  | 'INTERNAL'
>;

export class LlmCliError extends AppError {
  declare readonly code: LlmErrorCode;

  constructor(
    code: LlmErrorCode,
    message: string,
    params?: ErrorParams,
    cause?: unknown,
  ) {
    super(code, params, cause);
    this.name = 'LlmCliError';
    this.message = message;
  }
}

export interface CliDetectResult extends CliDetectEntry {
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

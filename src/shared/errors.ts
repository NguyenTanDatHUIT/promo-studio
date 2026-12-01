import { z } from 'zod';
import type { NodeId } from './schemas/common';

export const ErrorCode = z.enum([
  'CLI_NOT_FOUND',
  'CLI_NOT_LOGGED_IN',
  'CLI_QUOTA',
  'CLI_TIMEOUT',
  'LLM_BAD_JSON',
  'LLM_UNAVAILABLE',
  'GATE_SCRIPT_NOT_APPROVED',
  'GATE_STORYBOARD_NOT_APPROVED',
  'GATE_VERSION_MISMATCH',
  'INPUT_TOO_LARGE',
  'INPUT_UNSUPPORTED',
  'INPUT_EMPTY',
  'URL_BLOCKED',
  'URL_FETCH_FAILED',
  'IMAGE_BG_REMOVE_FAILED',
  'MODEL_DOWNLOAD_FAILED',
  'PRON_UNRESOLVED',
  'FACT_NOT_IN_INPUT',
  'TTS_PROVIDER_FAILED',
  'TTS_KEY_INVALID',
  'ALIGN_FAILED',
  'SLOT_OVERFLOW',
  'PRODUCT_COVERAGE',
  'ASSET_MISSING',
  'ASSET_NOT_LOADED',
  'THEME_UNKNOWN',
  'ENGINE_NOT_READY',
  'RENDER_FAILED',
  'RENDER_CANCELLED',
  'DISK_FULL',
  'PATH_NOT_WRITABLE',
  'INTERRUPTED',
  'DB_ERROR',
  'SCHEMA_TOO_NEW',
  'INTERNAL',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export type ErrorUserAction =
  | 'retry'
  | 'fix_input'
  | 'change_setting'
  | 'install_cli'
  | 'open_review'
  | 'contact_support'
  | 'none';

export interface ErrorMeta {
  code: ErrorCode;
  i18nKey: string;
  retryable: boolean;
  userAction: ErrorUserAction;
  node?: NodeId;
}

export function errorCodeToI18nKey(code: ErrorCode): string {
  const camel = code
    .toLowerCase()
    .replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
  return `error.${camel}`;
}

export const ERROR_CATALOG: Record<ErrorCode, ErrorMeta> = {
  CLI_NOT_FOUND: { code: 'CLI_NOT_FOUND', i18nKey: errorCodeToI18nKey('CLI_NOT_FOUND'), retryable: true, userAction: 'install_cli' },
  CLI_NOT_LOGGED_IN: { code: 'CLI_NOT_LOGGED_IN', i18nKey: errorCodeToI18nKey('CLI_NOT_LOGGED_IN'), retryable: true, userAction: 'install_cli' },
  CLI_QUOTA: { code: 'CLI_QUOTA', i18nKey: errorCodeToI18nKey('CLI_QUOTA'), retryable: false, userAction: 'change_setting' },
  CLI_TIMEOUT: { code: 'CLI_TIMEOUT', i18nKey: errorCodeToI18nKey('CLI_TIMEOUT'), retryable: true, userAction: 'retry' },
  LLM_BAD_JSON: { code: 'LLM_BAD_JSON', i18nKey: errorCodeToI18nKey('LLM_BAD_JSON'), retryable: true, userAction: 'retry' },
  LLM_UNAVAILABLE: { code: 'LLM_UNAVAILABLE', i18nKey: errorCodeToI18nKey('LLM_UNAVAILABLE'), retryable: true, userAction: 'change_setting' },
  GATE_SCRIPT_NOT_APPROVED: { code: 'GATE_SCRIPT_NOT_APPROVED', i18nKey: errorCodeToI18nKey('GATE_SCRIPT_NOT_APPROVED'), retryable: false, userAction: 'open_review', node: 'script_approval' },
  GATE_STORYBOARD_NOT_APPROVED: { code: 'GATE_STORYBOARD_NOT_APPROVED', i18nKey: errorCodeToI18nKey('GATE_STORYBOARD_NOT_APPROVED'), retryable: false, userAction: 'open_review', node: 'storyboard_approval' },
  GATE_VERSION_MISMATCH: { code: 'GATE_VERSION_MISMATCH', i18nKey: errorCodeToI18nKey('GATE_VERSION_MISMATCH'), retryable: false, userAction: 'open_review', node: 'script_approval' },
  INPUT_TOO_LARGE: { code: 'INPUT_TOO_LARGE', i18nKey: errorCodeToI18nKey('INPUT_TOO_LARGE'), retryable: false, userAction: 'fix_input', node: 'ingest' },
  INPUT_UNSUPPORTED: { code: 'INPUT_UNSUPPORTED', i18nKey: errorCodeToI18nKey('INPUT_UNSUPPORTED'), retryable: false, userAction: 'fix_input', node: 'ingest' },
  INPUT_EMPTY: { code: 'INPUT_EMPTY', i18nKey: errorCodeToI18nKey('INPUT_EMPTY'), retryable: false, userAction: 'fix_input', node: 'ingest' },
  URL_BLOCKED: { code: 'URL_BLOCKED', i18nKey: errorCodeToI18nKey('URL_BLOCKED'), retryable: false, userAction: 'fix_input', node: 'ingest' },
  URL_FETCH_FAILED: { code: 'URL_FETCH_FAILED', i18nKey: errorCodeToI18nKey('URL_FETCH_FAILED'), retryable: true, userAction: 'retry', node: 'ingest' },
  IMAGE_BG_REMOVE_FAILED: { code: 'IMAGE_BG_REMOVE_FAILED', i18nKey: errorCodeToI18nKey('IMAGE_BG_REMOVE_FAILED'), retryable: false, userAction: 'none', node: 'ingest' },
  MODEL_DOWNLOAD_FAILED: { code: 'MODEL_DOWNLOAD_FAILED', i18nKey: errorCodeToI18nKey('MODEL_DOWNLOAD_FAILED'), retryable: true, userAction: 'retry' },
  PRON_UNRESOLVED: { code: 'PRON_UNRESOLVED', i18nKey: errorCodeToI18nKey('PRON_UNRESOLVED'), retryable: false, userAction: 'open_review', node: 'script_approval' },
  FACT_NOT_IN_INPUT: { code: 'FACT_NOT_IN_INPUT', i18nKey: errorCodeToI18nKey('FACT_NOT_IN_INPUT'), retryable: false, userAction: 'open_review', node: 'script_approval' },
  TTS_PROVIDER_FAILED: { code: 'TTS_PROVIDER_FAILED', i18nKey: errorCodeToI18nKey('TTS_PROVIDER_FAILED'), retryable: true, userAction: 'change_setting', node: 'voice' },
  TTS_KEY_INVALID: { code: 'TTS_KEY_INVALID', i18nKey: errorCodeToI18nKey('TTS_KEY_INVALID'), retryable: false, userAction: 'change_setting', node: 'voice' },
  ALIGN_FAILED: { code: 'ALIGN_FAILED', i18nKey: errorCodeToI18nKey('ALIGN_FAILED'), retryable: false, userAction: 'none', node: 'align' },
  SLOT_OVERFLOW: { code: 'SLOT_OVERFLOW', i18nKey: errorCodeToI18nKey('SLOT_OVERFLOW'), retryable: false, userAction: 'open_review', node: 'storyboard_review' },
  PRODUCT_COVERAGE: { code: 'PRODUCT_COVERAGE', i18nKey: errorCodeToI18nKey('PRODUCT_COVERAGE'), retryable: false, userAction: 'open_review', node: 'storyboard_review' },
  ASSET_MISSING: { code: 'ASSET_MISSING', i18nKey: errorCodeToI18nKey('ASSET_MISSING'), retryable: false, userAction: 'fix_input', node: 'compose' },
  ASSET_NOT_LOADED: { code: 'ASSET_NOT_LOADED', i18nKey: errorCodeToI18nKey('ASSET_NOT_LOADED'), retryable: true, userAction: 'fix_input', node: 'render' },
  THEME_UNKNOWN: { code: 'THEME_UNKNOWN', i18nKey: errorCodeToI18nKey('THEME_UNKNOWN'), retryable: false, userAction: 'open_review', node: 'storyboard_review' },
  ENGINE_NOT_READY: { code: 'ENGINE_NOT_READY', i18nKey: errorCodeToI18nKey('ENGINE_NOT_READY'), retryable: true, userAction: 'retry', node: 'render' },
  RENDER_FAILED: { code: 'RENDER_FAILED', i18nKey: errorCodeToI18nKey('RENDER_FAILED'), retryable: true, userAction: 'retry', node: 'render' },
  RENDER_CANCELLED: { code: 'RENDER_CANCELLED', i18nKey: errorCodeToI18nKey('RENDER_CANCELLED'), retryable: false, userAction: 'none', node: 'render' },
  DISK_FULL: { code: 'DISK_FULL', i18nKey: errorCodeToI18nKey('DISK_FULL'), retryable: true, userAction: 'retry' },
  PATH_NOT_WRITABLE: { code: 'PATH_NOT_WRITABLE', i18nKey: errorCodeToI18nKey('PATH_NOT_WRITABLE'), retryable: false, userAction: 'change_setting' },
  INTERRUPTED: { code: 'INTERRUPTED', i18nKey: errorCodeToI18nKey('INTERRUPTED'), retryable: true, userAction: 'retry' },
  DB_ERROR: { code: 'DB_ERROR', i18nKey: errorCodeToI18nKey('DB_ERROR'), retryable: true, userAction: 'contact_support' },
  SCHEMA_TOO_NEW: { code: 'SCHEMA_TOO_NEW', i18nKey: errorCodeToI18nKey('SCHEMA_TOO_NEW'), retryable: false, userAction: 'contact_support' },
  INTERNAL: { code: 'INTERNAL', i18nKey: errorCodeToI18nKey('INTERNAL'), retryable: true, userAction: 'contact_support' },
};

export type ErrorParams = Record<string, string | number>;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly params?: ErrorParams;

  constructor(code: ErrorCode, params?: ErrorParams, cause?: unknown) {
    super(code, cause !== undefined ? { cause } : undefined);
    this.name = 'AppError';
    this.code = code;
    this.params = params;
  }
}

export interface IpcFailure {
  ok: false;
  code: ErrorCode;
  params?: ErrorParams;
}

export interface IpcSuccess<T> {
  ok: true;
  data: T;
}

export type IpcResult<T> = IpcSuccess<T> | IpcFailure;

export function toIpcFailure(err: unknown): IpcFailure {
  if (err instanceof AppError) {
    return {
      ok: false,
      code: err.code,
      ...(err.params ? { params: err.params } : {}),
    };
  }
  return {
    ok: false,
    code: 'INTERNAL',
  };
}

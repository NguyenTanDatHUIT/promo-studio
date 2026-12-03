import { AppError } from '@shared/errors';
import type { AgentRoleId, AppSettings, CliId } from '@shared/ipc-contract';
import type { ZodType, ZodTypeDef } from 'zod';
import {
  detectClis,
  generateJson,
  getCliAdapter,
  PROMPT_INJECTION_SYSTEM_GUARD,
  type CliAdapter,
  type GenerateJsonParams,
  type LlmRunLogMeta,
} from '../llm';

export interface AgentRunContext {
  settings: AppSettings;
  signal: AbortSignal;
  timeoutSecOverride?: number;
  onLog?: (meta: LlmRunLogMeta) => void;
  generateJsonImpl?: <T>(
    params: GenerateJsonParams<T> & { onLog?: (meta: LlmRunLogMeta) => void },
  ) => Promise<T>;
  resolveAdapterImpl?: (cliId: CliId) => Promise<CliAdapter>;
}

export async function runRoleJson<T>(params: {
  role: AgentRoleId;
  schema: ZodType<T, ZodTypeDef, unknown>;
  prompt: string;
  promptVersion: number;
  timeoutSecOverride?: number;
  images?: string[];
  ctx: AgentRunContext;
}): Promise<{ data: T; producedBy: string; cliId: CliId; model?: string }> {
  const assignment = params.ctx.settings.agentAssignments[params.role];
  let cliId: CliId | null = assignment.cli ?? params.ctx.settings.defaultCli;

  if (!cliId && !params.ctx.resolveAdapterImpl) {
    const detected = await detectClis({
      customPaths: params.ctx.settings.cliCustomPaths,
    });
    const firstReady = detected.find((d) => d.found && d.loggedIn !== false);
    cliId = firstReady?.id ?? null;
  }

  if (!cliId && !params.ctx.resolveAdapterImpl) {
    throw new AppError('LLM_UNAVAILABLE', { role: params.role });
  }

  const effectiveCliId: CliId = cliId ?? 'agy';
  const adapter = params.ctx.resolveAdapterImpl
    ? await params.ctx.resolveAdapterImpl(effectiveCliId)
    : getCliAdapter(effectiveCliId);

  const timeoutSec =
    params.timeoutSecOverride ??
    params.ctx.timeoutSecOverride ??
    params.ctx.settings.cliTimeoutSec ??
    300;
  const invoke = params.ctx.generateJsonImpl ?? generateJson;

  const effectiveModel =
    assignment.model?.trim() ||
    params.ctx.settings.defaultModels?.[effectiveCliId]?.trim() ||
    undefined;
  const customPath =
    effectiveCliId !== 'openai_compat'
      ? params.ctx.settings.cliCustomPaths[effectiveCliId]
      : undefined;

  const data = (await invoke({
    agent: params.role,
    adapter,
    schema: params.schema as ZodType<T>,
    system: PROMPT_INJECTION_SYSTEM_GUARD,
    prompt: params.prompt,
    model: effectiveModel,
    effort: assignment.effort,
    timeoutSec,
    images: params.images,
    customPath,
    signal: params.ctx.signal,
    onLog: params.ctx.onLog,
  })) as T;

  const modelLabel = effectiveModel || 'default';
  return {
    data,
    producedBy: `${effectiveCliId}:${modelLabel}@promptV${params.promptVersion}`,
    cliId: effectiveCliId,
    model: effectiveModel,
  };
}

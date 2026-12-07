import { CreativeBrief, ProjectInput, ReviewReport, Script } from '@shared/schemas';
import { wrapUserContent } from '../llm';
import { runRoleJson, type AgentRunContext } from './cliRunner';
import { renderPrompt } from './promptLoader';

export interface ScriptwriterOutput {
  script: Script;
  promptVersion: number;
  producedBy: string;
}

export async function runScriptwriter(
  params: {
    input: ProjectInput;
    brief: CreativeBrief;
    previousReview?: ReviewReport | null;
    userComment?: string;
    /** Bản lời thoại trước (khi viết lại): sửa trên bản này thay vì viết mới hoàn toàn. */
    previousScript?: Script | null;
    nextVersion?: number;
  },
  ctx: AgentRunContext,
): Promise<ScriptwriterOutput> {
  const { input, brief, previousReview, userComment, previousScript, nextVersion = 1 } = params;

  const userPayload = JSON.stringify(
    {
      userBrief: input.userBrief,
      facts: input.facts.map((f) => f.text),
      offer: input.offer,
      ...(userComment ? { userRevisionComment: userComment } : {}),
      ...(previousScript
        ? {
            previousScriptLines: previousScript.lines.map((l) => ({
              id: l.id,
              beat: l.beat,
              text: l.text,
              ...(l.onScreenHint ? { onScreenHint: l.onScreenHint } : {}),
            })),
          }
        : {}),
    },
    null,
    2,
  );

  const promptName = input.purpose === 'algorithm' ? 'algo-scriptwriter' : 'scriptwriter';
  const { version, text } = renderPrompt(promptName, {
    targetDurationSec: String(input.targetDurationSec),
    language: input.language,
    tone: input.tone,
    project_input_json: JSON.stringify({
      projectId: input.projectId,
      title: input.title,
      language: input.language,
      targetDurationSec: input.targetDurationSec,
      purpose: input.purpose,
      tone: input.tone,
      offer: input.offer,
      facts: input.facts,
    }),
    creative_brief_json: JSON.stringify(brief),
    review_report_json_or_empty: previousReview ? JSON.stringify(previousReview) : '',
    user_content: wrapUserContent(userPayload),
  });

  const res = await runRoleJson<Script>({
    role: 'scriptwriter',
    schema: Script,
    prompt: text,
    promptVersion: version,
    ctx,
  });

  const parsed = Script.parse(res.data);
  const normalizedScript: Script = {
    ...parsed,
    projectId: input.projectId,
    language: input.language,
    version: nextVersion,
    status: 'draft',
  };

  return {
    script: normalizedScript,
    promptVersion: version,
    producedBy: res.producedBy,
  };
}

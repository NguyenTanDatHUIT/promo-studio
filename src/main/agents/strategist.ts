import { CreativeBrief, ProjectInput } from '@shared/schemas';
import { wrapUserContent } from '../llm';
import { runRoleJson, type AgentRunContext } from './cliRunner';
import { renderPrompt } from './promptLoader';

export interface StrategistOutput {
  brief: CreativeBrief;
  promptVersion: number;
  producedBy: string;
}

export async function runStrategist(
  input: ProjectInput,
  ctx: AgentRunContext,
): Promise<StrategistOutput> {
  const sanitizedInput: ProjectInput = {
    ...input,
    userBrief: '[see <user_content>]',
    facts: input.facts.map((f) => ({
      ...f,
      text: f.text.slice(0, 400),
    })),
  };

  const userPayload = JSON.stringify(
    {
      userBrief: input.userBrief,
      facts: input.facts.map((f) => f.text),
      offer: input.offer,
      audience: input.audience ?? '',
    },
    null,
    2,
  );

  const promptName = input.purpose === 'algorithm' ? 'algo-strategist' : 'strategist';
  const { version, text } = renderPrompt(promptName, {
    language: input.language,
    tone: input.tone,
    project_input_json: JSON.stringify(sanitizedInput),
    user_content: wrapUserContent(userPayload),
  });

  const res = await runRoleJson<CreativeBrief>({
    role: 'strategist',
    schema: CreativeBrief,
    prompt: text,
    promptVersion: version,
    ctx,
  });

  return {
    brief: CreativeBrief.parse(res.data),
    promptVersion: version,
    producedBy: res.producedBy,
  };
}

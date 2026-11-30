import { z } from 'zod';
import { ProjectInput, Script, Storyboard } from '@shared/schemas';
import { wrapUserContent } from '../llm';
import { runRoleJson, type AgentRunContext } from './cliRunner';
import { loadKnowledge, renderPrompt } from './promptLoader';

const StoryboardOrChangeSchema = z.union([
  Storyboard,
  z.object({
    needsScriptChange: z.string().min(1),
  }),
]);

export type StoryboarderOutput =
  | {
      needsScriptChange: string;
      promptVersion: number;
      producedBy: string;
    }
  | {
      storyboard: Storyboard;
      promptVersion: number;
      producedBy: string;
    };

export async function runStoryboarder(
  params: {
    script: Script;
    input: ProjectInput;
    themeId: string;
    previousReview?: unknown;
  },
  ctx: AgentRunContext,
): Promise<StoryboarderOutput> {
  const { script, input, themeId } = params;
  const sceneCatalog = loadKnowledge('scene-catalog');

  const { version, text } = renderPrompt('storyboarder', {
    theme_id: themeId,
    formats: input.formats.join(', '),
    language: input.language,
    script_version: String(script.version),
    script_json: JSON.stringify(script),
    project_input_json: wrapUserContent(
      JSON.stringify({
        projectId: input.projectId,
        title: input.title,
        facts: input.facts,
        offer: input.offer,
        formats: input.formats,
        targetDurationSec: input.targetDurationSec,
      }),
    ),
    assets_json: JSON.stringify(input.assets),
    scene_catalog_md: sceneCatalog,
  });

  const promptText = params.previousReview
    ? `${text}\n\n<previous_storyboard_review>${JSON.stringify(params.previousReview)}</previous_storyboard_review>`
    : text;

  const res = await runRoleJson<Storyboard | { needsScriptChange: string }>({
    role: 'storyboarder',
    schema: StoryboardOrChangeSchema,
    prompt: promptText,
    promptVersion: version,
    timeoutSecOverride: Math.max(ctx.settings.cliTimeoutSec, 420),
    ctx,
  });

  if ('needsScriptChange' in res.data) {
    return {
      needsScriptChange: res.data.needsScriptChange,
      promptVersion: version,
      producedBy: res.producedBy,
    };
  }

  const parsedSb = Storyboard.parse(res.data);
  return {
    storyboard: {
      ...parsedSb,
      projectId: input.projectId,
      scriptVersion: script.version,
      themeId,
      formats: input.formats,
    },
    promptVersion: version,
    producedBy: res.producedBy,
  };
}

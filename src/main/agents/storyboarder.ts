import { z } from 'zod';
import {
  AspectRatio,
  ProjectInput,
  SCHEMA_VERSION,
  SceneTypeId,
  Script,
  Storyboard,
} from '@shared/schemas';
import { wrapUserContent } from '../llm';
import { listAvailableThemeIds } from '../render/themeResolver';
import { runRoleJson, type AgentRunContext } from './cliRunner';
import { loadKnowledge, renderPrompt } from './promptLoader';

export const StoryboarderSceneResponseSchema = z.object({
  id: z.string().min(1),
  sceneType: SceneTypeId,
  lineIds: z.array(z.string()).min(1),
  props: z.record(z.unknown()).default({}),
  assetIds: z.array(z.string()).nullable().optional(),
  transitionIn: z.enum(['cut', 'fade', 'slide', 'zoom', 'wipe']).nullable().optional(),
  minSec: z.number().positive().nullable().optional(),
});

export const StoryboarderResponseSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION).optional(),
    projectId: z.string().optional(),
    scriptVersion: z.number().int().optional(),
    themeId: z.string().optional(),
    formats: z.array(AspectRatio).min(1).optional(),
    scenes: z.array(StoryboarderSceneResponseSchema).nullable().optional(),
    needsScriptChange: z.string().nullable().optional(),
  })
  .refine(
    (v) => Boolean(v.needsScriptChange?.trim()) || (Array.isArray(v.scenes) && v.scenes.length >= 3),
    {
      message:
        'Provide either scenes (at least 3 StoryboardScene items) or a non-empty needsScriptChange string.',
    },
  );

export type StoryboarderResponse = z.infer<typeof StoryboarderResponseSchema>;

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
  const validThemeIds = listAvailableThemeIds();
  const effectiveDefaultThemeId = validThemeIds.includes(themeId)
    ? themeId
    : validThemeIds.includes('clean-blue')
      ? 'clean-blue'
      : (validThemeIds[0] ?? themeId);

  const { version, text } = renderPrompt('storyboarder', {
    theme_id: effectiveDefaultThemeId,
    valid_themes: validThemeIds.join(', '),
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

  const res = await runRoleJson<StoryboarderResponse>({
    role: 'storyboarder',
    schema: StoryboarderResponseSchema,
    prompt: promptText,
    promptVersion: version,
    timeoutSecOverride: Math.max(ctx.settings.cliTimeoutSec, 420),
    ctx,
  });

  const changeReason = res.data.needsScriptChange?.trim();
  if (changeReason) {
    return {
      needsScriptChange: changeReason,
      promptVersion: version,
      producedBy: res.producedBy,
    };
  }

  const normalizedScenes = (res.data.scenes ?? []).map((s) => ({
    id: s.id,
    sceneType: s.sceneType,
    lineIds: s.lineIds,
    props: s.props ?? {},
    assetIds: s.assetIds ?? [],
    transitionIn: s.transitionIn ?? ('fade' as const),
    ...(s.minSec != null ? { minSec: s.minSec } : {}),
  }));

  const resolvedThemeId =
    typeof res.data.themeId === 'string' && res.data.themeId.trim().length > 0
      ? res.data.themeId.trim()
      : effectiveDefaultThemeId;

  const parsedSb = Storyboard.parse({
    schemaVersion: SCHEMA_VERSION,
    projectId: input.projectId,
    scriptVersion: script.version,
    themeId: resolvedThemeId,
    formats: input.formats,
    scenes: normalizedScenes,
  });

  return {
    storyboard: parsedSb,
    promptVersion: version,
    producedBy: res.producedBy,
  };
}

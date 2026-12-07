import {
  type CreativeBrief,
  ProjectInput,
  ReviewReport,
  SCHEMA_VERSION,
  Script,
  Storyboard,
  type ReviewIssue,
} from '@shared/schemas';
import { runRoleJson, type AgentRunContext } from './cliRunner';
import { evaluateStoryboardGuard } from './guards';
import { loadKnowledge, renderPrompt } from './promptLoader';

export interface StoryboardReviewOutput {
  report: ReviewReport;
  promptVersion: number;
  producedBy: string;
}

export async function runStoryboardReview(
  params: {
    storyboard: Storyboard;
    storyboardVersion: number;
    script: Script;
    input: ProjectInput;
    brief?: CreativeBrief | null;
    skipLlm?: boolean;
  },
  ctx: AgentRunContext,
): Promise<StoryboardReviewOutput> {
  const { storyboard, storyboardVersion, script, input, brief = null, skipLlm = false } = params;
  const guardIssues = evaluateStoryboardGuard(
    storyboard,
    script,
    input,
    undefined,
    ctx.settings.uiLanguage,
  );

  if (skipLlm) {
    const hasCritical = guardIssues.some(
      (i) => i.severity === 'blocker' || i.severity === 'major',
    );
    return {
      report: {
        schemaVersion: SCHEMA_VERSION,
        target: 'storyboard',
        targetVersion: storyboardVersion,
        passed: !hasCritical,
        scores: {
          plainLanguage: hasCritical ? 5 : 8,
        },
        issues: guardIssues.slice(0, 12),
        unresolvedTerms: [],
      },
      promptVersion: 0,
      producedBy: 'guard-only',
    };
  }

  const sceneCatalog = loadKnowledge('scene-catalog');
  const criticPromptName = input.purpose === 'algorithm' ? 'algo-critic' : 'critic';
  const { version, text } = renderPrompt(criticPromptName, {
    ui_language: ctx.settings.uiLanguage,
    target: 'storyboard',
    version: String(storyboardVersion),
    target_json: JSON.stringify(storyboard),
    project_input_json: JSON.stringify({
      projectId: input.projectId,
      title: input.title,
      purpose: input.purpose,
      userBrief: input.userBrief,
      facts: input.facts,
      offer: input.offer,
      assets: input.assets,
    }),
    creative_brief_json: brief ? JSON.stringify(brief) : '',
    script_json_if_storyboard: JSON.stringify(script),
    guard_issues_json: JSON.stringify(guardIssues),
    scene_catalog_if_storyboard: sceneCatalog,
  });

  const criticRes = await runRoleJson({
    role: 'storyboard_review',
    schema: ReviewReport,
    prompt: text,
    promptVersion: version,
    ctx,
  });

  const seen = new Set<string>();
  const combined: ReviewIssue[] = [];
  for (const issue of [...guardIssues, ...criticRes.data.issues]) {
    const key = `${issue.code}|${issue.sceneId ?? ''}|${issue.lineId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(issue);
    if (combined.length >= 16) break;
  }

  const hasCritical = combined.some(
    (i) => i.severity === 'blocker' || i.severity === 'major',
  );
  const plainScore = criticRes.data.scores.plainLanguage ?? 7;

  return {
    report: {
      schemaVersion: SCHEMA_VERSION,
      target: 'storyboard',
      targetVersion: storyboardVersion,
      passed: !hasCritical && plainScore >= 7,
      scores: criticRes.data.scores,
      issues: combined,
      unresolvedTerms: [],
    },
    promptVersion: version,
    producedBy: criticRes.producedBy,
  };
}

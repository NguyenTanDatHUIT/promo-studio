import {
  type CreativeBrief,
  ProjectInput,
  ReviewReport,
  SCHEMA_VERSION,
  Script,
  type ReviewIssue,
} from '@shared/schemas';
import type { NormalizedScriptLine } from '@shared/ipc-contract';
import { loadBuiltInPronDict, type NormalizeViContext } from '../media/normalizeVi';
import { runRoleJson, type AgentRunContext } from './cliRunner';
import { evaluateScriptGuard } from './guards';
import { renderPrompt } from './promptLoader';

export interface ScriptReviewOutput {
  report: ReviewReport;
  normalizedLines: NormalizedScriptLine[];
  estimatedSec: number;
  promptVersion: number;
  producedBy: string;
}

function mergeIssues(guardIssues: ReviewIssue[], llmIssues: ReviewIssue[]): ReviewIssue[] {
  const seen = new Set<string>();
  const merged: ReviewIssue[] = [];

  for (const issue of [...guardIssues, ...llmIssues]) {
    const key = `${issue.code}|${issue.lineId ?? ''}|${issue.sceneId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(issue);
    if (merged.length >= 16) break;
  }
  return merged;
}

export async function runScriptReview(
  params: {
    script: Script;
    input: ProjectInput;
    brief?: CreativeBrief | null;
    normCtx: NormalizeViContext;
    skipLlm?: boolean;
    shortCircuitOnGuardBlocker?: boolean;
  },
  ctx: AgentRunContext,
): Promise<ScriptReviewOutput> {
  const {
    script,
    input,
    brief = null,
    normCtx,
    skipLlm = false,
    shortCircuitOnGuardBlocker = false,
  } = params;
  const guard = evaluateScriptGuard(script, input, normCtx);

  const hasGuardBlocker = guard.issues.some((i) => i.severity === 'blocker');
  if (skipLlm || (shortCircuitOnGuardBlocker && hasGuardBlocker)) {
    const hasCritical = guard.issues.some(
      (i) => i.severity === 'blocker' || i.severity === 'major',
    );
    return {
      report: {
        schemaVersion: SCHEMA_VERSION,
        target: 'script',
        targetVersion: script.version,
        passed: !hasCritical,
        scores: {
          plainLanguage: hasCritical ? 5 : 8,
          readAloud: hasCritical ? 5 : 8,
          hook: hasCritical ? 5 : 8,
          cta: hasCritical ? 5 : 8,
        },
        issues: guard.issues.slice(0, 12),
        unresolvedTerms: guard.unresolvedTerms,
      },
      normalizedLines: guard.normalizedLines,
      estimatedSec: guard.estimatedSec,
      promptVersion: 0,
      producedBy: skipLlm ? 'guard-only' : 'guard-short-circuit',
    };
  }

  const dict = normCtx.dict ?? loadBuiltInPronDict();
  const dictExcerpt = JSON.stringify(dict.entries.slice(0, 25));

  const criticPromptName = input.purpose === 'algorithm' ? 'algo-critic' : 'critic';
  const criticPrompt = renderPrompt(criticPromptName, {
    ui_language: ctx.settings.uiLanguage,
    target: 'script',
    version: String(script.version),
    target_json: JSON.stringify(script),
    project_input_json: JSON.stringify({
      projectId: input.projectId,
      title: input.title,
      purpose: input.purpose,
      userBrief: input.userBrief,
      facts: input.facts,
      offer: input.offer,
      targetDurationSec: input.targetDurationSec,
    }),
    creative_brief_json: brief ? JSON.stringify(brief) : '',
    script_json_if_storyboard: '',
    guard_issues_json: JSON.stringify(guard.issues),
    scene_catalog_if_storyboard: '',
  });

  const readAloudPrompt = renderPrompt('read-aloud-reviewer', {
    language: script.language,
    ui_language: ctx.settings.uiLanguage,
    english_mode: normCtx.englishMode ?? 'auto_english',
    version: String(script.version),
    script_json: JSON.stringify(script),
    normalized_lines_json: JSON.stringify(
      guard.normalizedLines.map((l) => ({
        lineId: l.lineId,
        text: l.displayText,
        spoken: l.spokenText,
        autoEnglishTerms: l.autoEnglishTerms ?? [],
        unresolved: l.unresolved,
      })),
    ),
    dict_excerpt: dictExcerpt,
  });

  const [criticRes, readAloudRes] = await Promise.all([
    runRoleJson<ReviewReport>({
      role: 'script_review',
      schema: ReviewReport,
      prompt: criticPrompt.text,
      promptVersion: criticPrompt.version,
      ctx,
    }),
    runRoleJson<ReviewReport>({
      role: 'script_review',
      schema: ReviewReport,
      prompt: readAloudPrompt.text,
      promptVersion: readAloudPrompt.version,
      ctx,
    }),
  ]);

  const combinedIssues = mergeIssues(guard.issues, [
    ...criticRes.data.issues,
    ...readAloudRes.data.issues,
  ]);

  const unresolvedMap = new Map<string, { term: string; lineId: string; suggestedSpoken?: string }>();
  for (const item of [
    ...guard.unresolvedTerms,
    ...(criticRes.data.unresolvedTerms ?? []),
    ...(readAloudRes.data.unresolvedTerms ?? []),
  ]) {
    const k = `${item.lineId}|${item.term.toLowerCase()}`;
    const prev = unresolvedMap.get(k);
    unresolvedMap.set(k, {
      term: item.term,
      lineId: item.lineId,
      suggestedSpoken:
        ('suggestedSpoken' in item && typeof item.suggestedSpoken === 'string'
          ? item.suggestedSpoken
          : undefined) ?? prev?.suggestedSpoken,
    });
  }

  const plainScore = criticRes.data.scores.plainLanguage ?? readAloudRes.data.scores.plainLanguage ?? 7;
  const readAloudScore = readAloudRes.data.scores.readAloud ?? 7;
  const hasBlockerOrMajor = combinedIssues.some(
    (i) => i.severity === 'blocker' || i.severity === 'major',
  );

  const report: ReviewReport = {
    schemaVersion: SCHEMA_VERSION,
    target: 'script',
    targetVersion: script.version,
    passed: !hasBlockerOrMajor && plainScore >= 7 && readAloudScore >= 7,
    scores: {
      plainLanguage: plainScore,
      readAloud: readAloudScore,
      ...(criticRes.data.scores.hook !== undefined ? { hook: criticRes.data.scores.hook } : {}),
      ...(criticRes.data.scores.cta !== undefined ? { cta: criticRes.data.scores.cta } : {}),
    },
    issues: combinedIssues,
    unresolvedTerms: Array.from(unresolvedMap.values()),
  };

  return {
    report,
    normalizedLines: guard.normalizedLines,
    estimatedSec: guard.estimatedSec,
    promptVersion: Math.max(criticPrompt.version, readAloudPrompt.version),
    producedBy: `${criticRes.producedBy}+${readAloudRes.producedBy}`,
  };
}

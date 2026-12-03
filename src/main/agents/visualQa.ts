import type { AppSettings } from '@shared/ipc-contract';
import {
  ReviewReport,
  SCHEMA_VERSION,
  type Storyboard,
} from '@shared/schemas';
import { getCliAdapter } from '../llm';
import type { ComposedProject, ProductImageMetric, RenderEngine } from '../render/RenderEngine';
import { captureSceneStills, type SceneTimingTarget } from '../render/stills';
import { runRoleJson, type AgentRunContext } from './cliRunner';
import { renderPrompt } from './promptLoader';

export interface StillInspectionEntry {
  sceneId: string;
  format: string;
  path: string;
  productAreaRatio: number;
  productImages: ProductImageMetric[];
}

export interface VisualQaResult {
  skipped: boolean;
  reason?: string;
  report?: ReviewReport;
  stillPaths: string[];
  stillInspections?: StillInspectionEntry[];
  promptVersion?: number;
  producedBy?: string;
}

export function supportsVisualQaCli(settings: AppSettings): { supported: boolean; cliId: string | null } {
  const assignment = settings.agentAssignments.visual_qa;
  const cliId = assignment.cli ?? settings.defaultCli;
  if (!cliId) {
    return { supported: false, cliId: null };
  }
  const adapter = getCliAdapter(cliId);
  return { supported: adapter.supportsImages, cliId };
}

export function buildSceneMidTimings(
  storyboard: Storyboard,
  totalDurationSec: number,
): SceneTimingTarget[] {
  const count = Math.max(1, storyboard.scenes.length);
  const slotSec = Math.max(0.5, totalDurationSec / count);
  return storyboard.scenes.map((scene, idx) => ({
    sceneId: scene.id,
    tSec: Number(((idx + 0.5) * slotSec).toFixed(2)),
  }));
}

export async function runVisualQa(params: {
  composedProjects: ComposedProject[];
  storyboard: Storyboard;
  storyboardVersion: number;
  projectDir: string;
  engine: RenderEngine;
  ctx: AgentRunContext;
  forceSupportCheck?: boolean;
  preCapturedStills?: StillInspectionEntry[];
}): Promise<VisualQaResult> {
  const { composedProjects, storyboard, storyboardVersion, projectDir, engine, ctx } = params;

  const support = supportsVisualQaCli(ctx.settings);
  if (!params.forceSupportCheck && !support.supported) {
    return {
      skipped: true,
      reason: support.cliId
        ? `Assigned CLI "${support.cliId}" does not support image inputs`
        : 'No visual_qa CLI configured',
      stillPaths: [],
    };
  }

  const allStills: StillInspectionEntry[] = [];
  if (params.preCapturedStills && params.preCapturedStills.length > 0) {
    allStills.push(...params.preCapturedStills);
  } else {
    for (const composed of composedProjects) {
      const targets = buildSceneMidTimings(storyboard, composed.durationSec);
      const captured = await captureSceneStills(engine, composed, targets, projectDir);
      for (const s of captured) {
        allStills.push({
          sceneId: s.sceneId,
          format: composed.format,
          path: s.path,
          productAreaRatio: s.productAreaRatio,
          productImages: s.productImages,
        });
      }
    }
  }

  const stillPaths = allStills.map((s) => s.path);
  const manifest = allStills
    .map(
      (s, idx) =>
        `Image ${idx + 1}: sceneId=${s.sceneId}, format=${s.format}, productAreaRatio=${s.productAreaRatio.toFixed(4)}, productImages=${JSON.stringify(s.productImages)}`,
    )
    .join('\n');

  const domInspection = allStills.map((s) => ({
    sceneId: s.sceneId,
    format: s.format,
    productAreaRatio: s.productAreaRatio,
    productImages: s.productImages,
  }));

  const { version, text } = renderPrompt('visual-qa', {});
  const promptText = `${text}\n\n## Captured Stills\n${manifest}\n\n<dom_inspection>${JSON.stringify(domInspection)}</dom_inspection>\nTarget storyboard version: ${storyboardVersion}`;

  const res = await runRoleJson<ReviewReport>({
    role: 'visual_qa',
    schema: ReviewReport,
    prompt: promptText,
    promptVersion: version,
    images: stillPaths,
    ctx,
  });

  const parsed = ReviewReport.parse({
    ...res.data,
    schemaVersion: SCHEMA_VERSION,
    target: 'visual',
    targetVersion: storyboardVersion,
  });

  return {
    skipped: false,
    report: parsed,
    stillPaths,
    stillInspections: allStills,
    promptVersion: version,
    producedBy: res.producedBy,
  };
}

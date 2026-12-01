import type { DatabaseSync } from 'node:sqlite';
import { AppError } from '@shared/errors';
import type { AppSettings, NormalizedScriptLine } from '@shared/ipc-contract';
import type { Approval, NodeId, ProjectInput, ReviewReport, Script, Storyboard } from '@shared/schemas';
import { evaluateScriptGuard } from '../agents/guards';
import { ApprovalsRepo } from '../db/repos/approvalsRepo';
import { ArtifactsRepo } from '../db/repos/artifactsRepo';
import { PronunciationRepo } from '../db/repos/pronunciationRepo';
import type { NormalizeViContext } from '../media/normalizeVi';

export interface ApprovedScriptState {
  script: Script;
  approval: Approval;
}

export interface ApprovedStoryboardState {
  script: Script;
  storyboard: Storyboard;
  storyboardVersion: number;
}

const PRODUCTION_NODES: ReadonlySet<NodeId> = new Set([
  'voice',
  'align',
  'compose',
  'render',
  'visual_qa',
  'done',
]);

export function isProductionNode(node: NodeId): boolean {
  return PRODUCTION_NODES.has(node);
}

export function buildNormalizeContext(
  db: DatabaseSync,
  projectId: string,
  settings: AppSettings,
): NormalizeViContext {
  const pronRepo = new PronunciationRepo(db);
  const allOverrides = pronRepo.list(projectId);
  return {
    globalOverrides: allOverrides
      .filter((e) => e.scope === 'global')
      .map((e) => ({ term: e.term, spoken: e.spoken, caseSensitive: e.caseSensitive })),
    projectOverrides: allOverrides
      .filter((e) => e.scope === 'project' && e.projectId === projectId)
      .map((e) => ({ term: e.term, spoken: e.spoken, caseSensitive: e.caseSensitive })),
    englishMode: settings.voiceEnglishMode,
    numberStyle: {
      four: settings.voiceNumberStyle.four,
      zeroTen: settings.voiceNumberStyle.zero,
      thousand: settings.voiceNumberStyle.thousand,
    },
  };
}

export function assertCanApproveScript(params: {
  db: DatabaseSync;
  projectId: string;
  script: Script;
  input: ProjectInput | null;
  review: ReviewReport | null;
  settings: AppSettings;
}): { normalizedLines: NormalizedScriptLine[] } {
  const normCtx = buildNormalizeContext(params.db, params.projectId, params.settings);
  const guard = params.input
    ? evaluateScriptGuard(params.script, params.input, normCtx)
    : null;

  const hasBlockerInGuard = guard?.issues.some((i) => i.severity === 'blocker') ?? false;
  const hasBlockerInReview =
    params.review?.issues.some((i) => i.severity === 'blocker') ?? false;

  if (hasBlockerInGuard || hasBlockerInReview) {
    throw new AppError('FACT_NOT_IN_INPUT', {
      reason: 'Script still has blocker issues and cannot be approved',
    });
  }

  const unresolvedTermsList =
    guard?.unresolvedTerms ?? params.review?.unresolvedTerms ?? [];
  if (unresolvedTermsList.length > 0) {
    const terms = Array.from(new Set(unresolvedTermsList.map((u) => u.term))).join(', ');
    throw new AppError('PRON_UNRESOLVED', { terms });
  }

  return {
    normalizedLines: guard?.normalizedLines ?? [],
  };
}

export function assertScriptApproved(db: DatabaseSync, projectId: string): ApprovedScriptState {
  const artifacts = new ArtifactsRepo(db);
  const approvals = new ApprovalsRepo(db);

  const latestArtifact = artifacts.getLatest<Script>(projectId, 'script');
  if (!latestArtifact) {
    throw new AppError('GATE_SCRIPT_NOT_APPROVED');
  }

  const script = latestArtifact.data;
  const approval = approvals.getLatest(projectId, 'script_approval');

  // Script was edited or new version exists after prior approval
  if (
    approval &&
    approval.decision === 'approved' &&
    (approval.version !== script.version ||
      approval.version !== latestArtifact.version ||
      (script.approvedVersion !== undefined && script.approvedVersion !== script.version))
  ) {
    throw new AppError('GATE_VERSION_MISMATCH', {
      approvedVersion: approval.version,
      currentVersion: script.version,
    });
  }

  if (
    script.status !== 'approved' ||
    !approval ||
    approval.decision !== 'approved' ||
    approval.version !== script.version ||
    script.approvedVersion !== script.version
  ) {
    throw new AppError('GATE_SCRIPT_NOT_APPROVED');
  }

  return { script, approval };
}

export function assertStoryboardReady(
  db: DatabaseSync,
  projectId: string,
  settings: AppSettings,
): ApprovedStoryboardState {
  const { script } = assertScriptApproved(db, projectId);
  const artifacts = new ArtifactsRepo(db);
  const approvals = new ApprovalsRepo(db);

  const latestSb = artifacts.getLatest<Storyboard>(projectId, 'storyboard');
  if (!latestSb) {
    throw new AppError('GATE_STORYBOARD_NOT_APPROVED');
  }

  if (latestSb.data.scriptVersion !== script.version) {
    throw new AppError('GATE_VERSION_MISMATCH', {
      storyboardScriptVersion: latestSb.data.scriptVersion,
      scriptVersion: script.version,
    });
  }

  if (settings.reviewStoryboard) {
    const sbApproval = approvals.getLatest(projectId, 'storyboard_approval');
    if (sbApproval && sbApproval.decision === 'approved' && sbApproval.version !== latestSb.version) {
      throw new AppError('GATE_VERSION_MISMATCH', {
        approvedVersion: sbApproval.version,
        currentVersion: latestSb.version,
      });
    }
    if (!sbApproval || sbApproval.decision !== 'approved' || sbApproval.version !== latestSb.version) {
      throw new AppError('GATE_STORYBOARD_NOT_APPROVED');
    }
  }

  return {
    script,
    storyboard: latestSb.data,
    storyboardVersion: latestSb.version,
  };
}

export function assertApprovedForNode(
  db: DatabaseSync,
  projectId: string,
  targetNode: NodeId,
  settings: AppSettings,
): void {
  if (!isProductionNode(targetNode)) return;
  assertStoryboardReady(db, projectId, settings);
}

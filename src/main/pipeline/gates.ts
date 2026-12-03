import type { DatabaseSync } from 'node:sqlite';
import { AppError } from '@shared/errors';
import type { AppSettings, NormalizedScriptLine } from '@shared/ipc-contract';
import type { Approval, NodeId, ProjectInput, ReviewReport, Script, Storyboard } from '@shared/schemas';
import { evaluateScriptGuard } from '../agents/guards';
import { ApprovalsRepo } from '../db/repos/approvalsRepo';
import { ArtifactsRepo, type StoredArtifact } from '../db/repos/artifactsRepo';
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

const MAX_USER_NOTES = 10;
const USER_NOTE_PREFIX = 'Người dùng yêu cầu: ';

/**
 * Các ghi chú "Yêu cầu sửa" người dùng đã gửi (lời thoại + cảnh). Đây là thông tin
 * do chính người dùng cung cấp nên được coi như dữ kiện hợp lệ, vd. "đổi tên công
 * dụng thành X" thì X không bị báo là thông tin bịa.
 */
export function listUserRevisionNotes(db: DatabaseSync, projectId: string): string[] {
  const notes = new ApprovalsRepo(db)
    .listForProject(projectId)
    .filter((a) => a.decision === 'changes_requested')
    .map((a) => a.comment?.trim() ?? '')
    .filter((c) => c.length > 0);
  return Array.from(new Set(notes)).slice(-MAX_USER_NOTES);
}

export function withUserRevisionNotes(
  db: DatabaseSync,
  projectId: string,
  input: ProjectInput,
): ProjectInput {
  const notes = listUserRevisionNotes(db, projectId);
  if (notes.length === 0) return input;
  return {
    ...input,
    facts: [
      ...input.facts,
      ...notes.map((note) => ({
        text: (USER_NOTE_PREFIX + note).slice(0, 400),
        source: 'brief' as const,
        sourceRef: 'user_revision_note',
      })),
    ],
  };
}

/** project_input mới nhất, đã gộp ghi chú yêu cầu sửa của người dùng vào facts. */
export function loadProjectInputWithNotes(
  db: DatabaseSync,
  projectId: string,
): StoredArtifact<ProjectInput> | null {
  const art = new ArtifactsRepo(db).getLatest<ProjectInput>(projectId, 'project_input');
  return art ? { ...art, data: withUserRevisionNotes(db, projectId, art.data) } : null;
}

/**
 * Ghi chú "Yêu cầu sửa" đang chờ áp dụng cho bản mới nhất của lời thoại/cảnh
 * (chỉ khi người dùng gửi cho đúng bản hiện tại).
 */
export function getPendingRevisionNote(
  db: DatabaseSync,
  projectId: string,
  gate: 'script_approval' | 'storyboard_approval',
): string | undefined {
  const kind = gate === 'script_approval' ? 'script' : 'storyboard';
  const latest = new ArtifactsRepo(db).getLatest(projectId, kind);
  const approval = new ApprovalsRepo(db).getLatest(projectId, gate);
  if (!latest || approval?.decision !== 'changes_requested') return undefined;
  if (approval.version !== latest.version) return undefined;
  const note = approval.comment?.trim();
  return note ? note : undefined;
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

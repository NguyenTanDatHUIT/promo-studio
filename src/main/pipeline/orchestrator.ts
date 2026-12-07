import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { AppError } from '@shared/errors';
import type { AppSettings, CliId, VoiceEngineId } from '@shared/ipc-contract';
import type {
  CreativeBrief,
  NodeId,
  ProjectInput,
  ReviewReport,
  Script,
  Storyboard,
} from '@shared/schemas';
import { SCHEMA_VERSION } from '@shared/schemas';
import type { WorkflowEvent } from '@shared/workflow';
import type { AgentRunContext } from '../agents/cliRunner';
import { getPromptVersion } from '../agents/promptLoader';
import { runScriptReview } from '../agents/scriptReview';
import { runScriptwriter } from '../agents/scriptwriter';
import { runStoryboardReview } from '../agents/storyboardReview';
import { runStoryboarder } from '../agents/storyboarder';
import { runStrategist } from '../agents/strategist';
import {
  buildSceneMidTimings,
  runVisualQa,
  supportsVisualQaCli,
  type StillInspectionEntry,
} from '../agents/visualQa';
import { ApprovalsRepo } from '../db/repos/approvalsRepo';
import { ArtifactsRepo, type StoredArtifact } from '../db/repos/artifactsRepo';
import { EventsRepo } from '../db/repos/eventsRepo';
import { ProjectsRepo } from '../db/repos/projectsRepo';
import { RendersRepo } from '../db/repos/rendersRepo';
import { SettingsRepo } from '../db/repos/settingsRepo';
import { VoiceClipsRepo } from '../db/repos/voiceClipsRepo';
import { DEFAULT_EN_VOICE, DEFAULT_VI_VOICE, mixAudioTracks, TtsService } from '../media';
import type {
  ComposeRequest,
  ComposedProject,
  RenderEngine,
  RenderStillTarget,
} from '../render/RenderEngine';
import { PlaywrightFfmpegEngine } from '../render/playwrightFfmpegEngine';
import { loadThemeById } from '../render/themeResolver';
import { getSfxDir, resolveProjectPath } from '../util/paths';
import {
  computeStepInputHash,
  invalidateDownstreamCache,
  readStepCache,
  writeStepCacheFile,
} from './cache';
import { evaluateStoryboardGuard } from '../agents/guards';
import {
  assertApprovedForNode,
  assertCanApproveScript,
  assertScriptApproved,
  buildNormalizeContext,
  getPendingRevisionNote,
  isProductionNode,
  withUserRevisionNotes,
} from './gates';

export interface PipelineRunDeps {
  db: DatabaseSync;
  emitEvent?: (event: WorkflowEvent) => void;
  agentCtxOverrides?: Partial<AgentRunContext>;
  ttsService?: TtsService;
  getElevenLabsKey?: () => string | null;
  renderEngine?: RenderEngine;
  skipLlmReview?: boolean;
  skipRenderExecution?: boolean;
  forceVisualQa?: boolean;
}

const MAX_AUTO_RETRIES = 2;

function resolveEffectiveModel(
  settings: AppSettings,
  cliUsed: CliId | null | undefined,
  roleModel?: string | null,
): string | null {
  const trimmedRole = roleModel?.trim();
  if (trimmedRole) return trimmedRole;
  if (!cliUsed) return null;
  const defaultModel = settings.defaultModels?.[cliUsed]?.trim();
  return defaultModel || null;
}

/**
 * Điểm "độ nặng" của một bản review: càng nhỏ càng tốt. Blocker/từ chưa có
 * cách đọc gần như loại bản đó; major nặng hơn minor nhiều.
 */
function reviewRank(report: ReviewReport): number {
  let rank = (report.unresolvedTerms?.length ?? 0) > 0 ? 500 : 0;
  for (const issue of report.issues) {
    if (issue.severity === 'blocker') rank += 1000;
    else if (issue.severity === 'major') rank += 10;
    else rank += 1;
  }
  return rank;
}

/** Bản review không có blocker và không còn từ chưa biết cách đọc → được phép tự duyệt. */
function isAutoApprovable(report: ReviewReport): boolean {
  return (
    !report.issues.some((i) => i.severity === 'blocker') &&
    (report.unresolvedTerms?.length ?? 0) === 0
  );
}

function countNonBlocking(report: ReviewReport | null | undefined): number {
  return report?.issues.filter((i) => i.severity !== 'blocker').length ?? 0;
}

const AGENT_TO_NODE: Record<string, NodeId> = {
  strategist: 'strategy',
  scriptwriter: 'script',
  critic: 'script_review',
  'read-aloud-reviewer': 'script_review',
  script_review: 'script_review',
  storyboarder: 'storyboard',
  storyboard_review: 'storyboard_review',
  'visual-qa': 'visual_qa',
  visual_qa: 'visual_qa',
};

export class PipelineOrchestrator {
  private readonly db: DatabaseSync;
  private readonly emitEvent?: (event: WorkflowEvent) => void;
  private readonly deps: PipelineRunDeps;
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(deps: PipelineRunDeps) {
    this.db = deps.db;
    this.emitEvent = deps.emitEvent;
    this.deps = deps;
  }

  private emit(projectId: string, event: WorkflowEvent): void {
    const eventsRepo = new EventsRepo(this.db);
    eventsRepo.appendEvent(projectId, event);
    this.emitEvent?.(event);
  }

  private emitLog(
    projectId: string,
    node: NodeId,
    level: 'info' | 'warn' | 'error',
    text: string,
  ): void {
    this.emit(projectId, {
      type: 'log',
      projectId,
      node,
      level,
      text,
      at: Date.now(),
    });
  }

  private createAgentContext(settings: AppSettings, signal: AbortSignal, projectId: string): AgentRunContext {
    return {
      settings,
      signal,
      onLog: (meta) => {
        const node = AGENT_TO_NODE[meta.agent] ?? 'script';
        this.emitLog(
          projectId,
          node,
          'info',
          `${meta.cli}:${meta.agent}:${meta.model ?? 'default'} (${meta.durationMs}ms, attempt=${meta.attempt})`,
        );
      },
      ...this.deps.agentCtxOverrides,
    };
  }

  cancel(projectId: string): boolean {
    const controller = this.activeControllers.get(projectId);
    const projects = new ProjectsRepo(this.db);
    const existing = projects.getById(projectId);
    if (!controller) {
      if (existing && existing.status === 'running') {
        projects.updateState(projectId, 'cancelled', existing.currentNode);
        return true;
      }
      return false;
    }
    controller.abort();
    if (existing) {
      projects.updateState(projectId, 'cancelled', existing.currentNode);
    }
    return true;
  }

  cancelAll(): void {
    for (const projectId of [...this.activeControllers.keys()]) {
      this.cancel(projectId);
    }
  }

  isRunning(projectId: string): boolean {
    return this.activeControllers.has(projectId);
  }

  async start(projectId: string): Promise<void> {
    await this.runFrom(projectId, 'ingest');
  }

  async resume(projectId: string): Promise<void> {
    const settings = new SettingsRepo(this.db).get();
    const artifacts = new ArtifactsRepo(this.db);
    const approvals = new ApprovalsRepo(this.db);

    const scriptArt = artifacts.getLatest<Script>(projectId, 'script');
    const scriptApproval = approvals.getLatest(projectId, 'script_approval');
    const scriptApproved =
      scriptArt &&
      scriptArt.data.status === 'approved' &&
      scriptApproval?.decision === 'approved' &&
      scriptApproval.version === scriptArt.version;

    if (!scriptApproved) {
      await this.runFrom(projectId, scriptArt ? 'script_review' : 'strategy');
      return;
    }

    const sbArt = artifacts.getLatest<Storyboard>(projectId, 'storyboard');
    const sbValid = sbArt && sbArt.data.scriptVersion === scriptArt.version;
    if (!sbValid) {
      await this.runFrom(projectId, 'storyboard');
      return;
    }

    if (settings.reviewStoryboard) {
      const sbApproval = approvals.getLatest(projectId, 'storyboard_approval');
      const sbApproved =
        sbApproval?.decision === 'approved' && sbApproval.version === sbArt.version;
      if (!sbApproved) {
        await this.runFrom(projectId, 'storyboard_review');
        return;
      }
    }

    await this.runFrom(projectId, 'voice');
  }

  async retryNode(projectId: string, node: NodeId): Promise<void> {
    const settings = new SettingsRepo(this.db).get();
    if (isProductionNode(node)) {
      assertApprovedForNode(this.db, projectId, node, settings);
    }
    const project = new ProjectsRepo(this.db).getById(projectId);
    if (project) {
      invalidateDownstreamCache({
        db: this.db,
        projectId,
        projectFolder: project.folder,
        fromNode: node,
      });
    }
    await this.runFrom(projectId, node);
  }

  /**
   * Chế độ miễn duyệt: tự ghi bản duyệt lời thoại khi KHÔNG có lỗi chặn (blocker/thuật ngữ chưa xử lý).
   * Trả về false nếu cần người dùng xem lại.
   */
  private tryAutoApproveScript(
    projectId: string,
    input: ProjectInput,
    settings: AppSettings,
  ): boolean {
    try {
      const artifacts = new ArtifactsRepo(this.db);
      const art = artifacts.getLatest<Script>(projectId, 'script');
      if (!art) return false;
      const review = artifacts.getLatestReview(projectId, 'script', art.version);
      assertCanApproveScript({
        db: this.db,
        projectId,
        script: art.data,
        input,
        review: (review?.data as ReviewReport | undefined) ?? null,
        settings,
      });
      const approved: Script = { ...art.data, status: 'approved', approvedVersion: art.version };
      artifacts.updateStatus({
        projectId,
        kind: 'script',
        version: art.version,
        status: 'approved',
        data: approved,
      });
      new ApprovalsRepo(this.db).record({
        projectId,
        gate: 'script_approval',
        version: art.version,
        decision: 'approved',
      });
      this.emit(projectId, {
        type: 'node',
        projectId,
        node: 'script_approval',
        state: 'done',
        at: Date.now(),
      });
      return true;
    } catch {
      return false;
    }
  }

  /** Tự duyệt storyboard khi guard không có blocker và bản review (nếu có) đã đạt. */
  private tryAutoApproveStoryboard(
    projectId: string,
    version: number,
    input: ProjectInput,
    settings: AppSettings,
  ): boolean {
    try {
      const artifacts = new ArtifactsRepo(this.db);
      const sb = artifacts.getLatest<Storyboard>(projectId, 'storyboard');
      const script = artifacts.getLatest<Script>(projectId, 'script');
      if (!sb || !script || sb.version !== version) return false;
      const issues = evaluateStoryboardGuard(sb.data, script.data, input, undefined, settings.uiLanguage);
      if (issues.some((i) => i.severity === 'blocker')) return false;
      const review = artifacts.getLatestReview(projectId, 'storyboard', version)?.data as
        | ReviewReport
        | undefined;
      // Chỉ blocker mới chặn tự duyệt; major/minor được ghi lại trong log.
      if (review && review.issues.some((i) => i.severity === 'blocker')) {
        return false;
      }
      new ApprovalsRepo(this.db).record({
        projectId,
        gate: 'storyboard_approval',
        version,
        decision: 'approved',
      });
      return true;
    } catch {
      return false;
    }
  }

  private async runFrom(projectId: string, startNode: NodeId): Promise<void> {
    if (this.activeControllers.has(projectId)) {
      throw new AppError('INTERNAL', { reason: 'Pipeline already running for project' });
    }

    const projects = new ProjectsRepo(this.db);
    const project = projects.getById(projectId);
    if (!project) {
      throw new AppError('INPUT_EMPTY', { projectId });
    }

    const artifacts = new ArtifactsRepo(this.db);
    const inputArtifact = artifacts.getLatest<ProjectInput>(projectId, 'project_input');
    if (!inputArtifact) {
      throw new AppError('INPUT_EMPTY', { projectId });
    }
    // Ghi chú "Yêu cầu sửa" của người dùng được coi là dữ kiện hợp lệ cho cả bước viết lẫn bước kiểm tra.
    const input = withUserRevisionNotes(this.db, projectId, inputArtifact.data);

    const settings = new SettingsRepo(this.db).get();
    const controller = new AbortController();
    this.activeControllers.set(projectId, controller);
    projects.updateState(projectId, 'running', startNode);

    const eventsRepo = new EventsRepo(this.db);
    const ctx = this.createAgentContext(settings, controller.signal, projectId);
    let activeNode: NodeId = startNode;

    try {
      let currentNode: NodeId = startNode;
      if (currentNode === 'ingest') {
        activeNode = 'ingest';
        const ingestRunId = eventsRepo.startNodeRun({ projectId, node: 'ingest', attempt: 1 });
        this.emit(projectId, { type: 'node', projectId, node: 'ingest', state: 'running', at: Date.now() });
        this.emitLog(
          projectId,
          'ingest',
          'info',
          `Loaded input (${input.facts.length} facts, ${input.assets.length} assets, formats=${input.formats.join(',')})`,
        );
        eventsRepo.finishNodeRun({ id: ingestRunId, state: 'done' });
        this.emit(projectId, {
          type: 'node',
          projectId,
          node: 'ingest',
          state: 'done',
          at: Date.now(),
        });
        this.emit(projectId, { type: 'edge', projectId, from: 'ingest', to: 'strategy', active: true });
        currentNode = 'strategy';
      }

      if (currentNode === 'strategy') {
        activeNode = 'strategy';
        await this.executeStrategy(projectId, project.folder, input, settings, ctx, eventsRepo);
        this.emit(projectId, { type: 'edge', projectId, from: 'strategy', to: 'script', active: true });
        currentNode = 'script';
      }

      if (currentNode === 'script' || currentNode === 'script_review') {
        activeNode = currentNode;
        const passed = await this.executeScriptStage(
          projectId,
          project.folder,
          input,
          settings,
          ctx,
          eventsRepo,
          currentNode === 'script_review',
          (node) => {
            activeNode = node;
          },
        );

        const latestScript = artifacts.getLatest<Script>(projectId, 'script');
        const version = latestScript?.version ?? 1;
        this.emit(projectId, {
          type: 'edge',
          projectId,
          from: 'script_review',
          to: 'script_approval',
          active: true,
        });

        // Tự duyệt: chỉ dừng khi còn blocker (thông tin bịa, từ chưa biết đọc);
        // lỗi major/minor (vd. lệch thời lượng, câu chữ) không chặn.
        if (settings.autoApproveAll && this.tryAutoApproveScript(projectId, input, settings)) {
          const remaining = countNonBlocking(
            artifacts.getLatestReview(projectId, 'script', version)?.data as ReviewReport | undefined,
          );
          this.emitLog(
            projectId,
            'script_approval',
            passed ? 'info' : 'warn',
            passed
              ? `Script v${version} auto-approved (auto-approve is on).`
              : `Script v${version} auto-approved with ${remaining} non-blocking review note(s).`,
          );
          currentNode = 'script_approval';
        } else {
          if (settings.autoApproveAll) {
            this.emitLog(
              projectId,
              'script_approval',
              'warn',
              'Auto-approve skipped: the script still has blocking issues (facts not in your input or unknown pronunciations) after all retries.',
            );
          }
        this.emit(projectId, {
          type: 'node',
          projectId,
          node: 'script_approval',
          state: 'waiting',
          at: Date.now(),
          message: passed ? undefined : 'Review issues require manual edits',
        });
        this.emitLog(
          projectId,
          'script_approval',
          'info',
          `Script v${version} ready for your approval`,
        );
        this.emit(projectId, {
          type: 'gate',
          projectId,
          node: 'script_approval',
          version,
        });
        projects.updateState(projectId, 'waiting', 'script_approval');
        return;
        }
      }

      if (currentNode === 'script_approval') {
        activeNode = 'script_approval';
        // Chỉ cần lời thoại đã duyệt để sang bước cảnh (storyboard chưa có ở đây).
        assertScriptApproved(this.db, projectId);
        currentNode = 'storyboard';
      }

      if (currentNode === 'storyboard' || currentNode === 'storyboard_review') {
        activeNode = currentNode;
        const latestScript = artifacts.getLatest<Script>(projectId, 'script');
        if (!latestScript || latestScript.data.status !== 'approved') {
          throw new AppError('GATE_SCRIPT_NOT_APPROVED');
        }

        await this.executeStoryboardStage(
          projectId,
          project.folder,
          project.themeId,
          input,
          latestScript.data,
          settings,
          ctx,
          eventsRepo,
          currentNode === 'storyboard_review',
          (node) => {
            activeNode = node;
          },
        );

        const latestSb = artifacts.getLatest<Storyboard>(projectId, 'storyboard');
        const sbVersion = latestSb?.version ?? 1;

        this.emit(projectId, {
          type: 'edge',
          projectId,
          from: 'storyboard_review',
          to: 'storyboard_approval',
          active: true,
        });

        const sbAutoApproved =
          settings.reviewStoryboard &&
          settings.autoApproveAll &&
          this.tryAutoApproveStoryboard(projectId, sbVersion, input, settings);
        if (sbAutoApproved) {
          this.emitLog(projectId, 'storyboard_approval', 'info', `Storyboard v${sbVersion} auto-approved (auto-approve is on).`);
          this.emit(projectId, {
            type: 'node',
            projectId,
            node: 'storyboard_approval',
            state: 'done',
            at: Date.now(),
          });
          this.emit(projectId, {
            type: 'edge',
            projectId,
            from: 'storyboard_approval',
            to: 'voice',
            active: true,
          });
          currentNode = 'voice';
        } else if (settings.reviewStoryboard) {
          if (settings.autoApproveAll) {
            this.emitLog(
              projectId,
              'storyboard_approval',
              'warn',
              'Auto-approve skipped: the storyboard still has blocking issues after all retries.',
            );
          }
          this.emit(projectId, {
            type: 'node',
            projectId,
            node: 'storyboard_approval',
            state: 'waiting',
            at: Date.now(),
          });
          this.emitLog(
            projectId,
            'storyboard_approval',
            'info',
            `Storyboard v${sbVersion} ready for your approval`,
          );
          this.emit(projectId, {
            type: 'gate',
            projectId,
            node: 'storyboard_approval',
            version: sbVersion,
          });
          projects.updateState(projectId, 'waiting', 'storyboard_approval');
          return;
        }

        if (!sbAutoApproved) {
          this.emit(projectId, {
            type: 'node',
            projectId,
            node: 'storyboard_approval',
            state: 'skipped',
            at: Date.now(),
          });
          this.emit(projectId, {
            type: 'edge',
            projectId,
            from: 'storyboard_approval',
            to: 'voice',
            active: true,
          });
          currentNode = 'voice';
        }
      }

      if (
        currentNode === 'voice' ||
        currentNode === 'align' ||
        currentNode === 'compose' ||
        currentNode === 'render' ||
        currentNode === 'visual_qa'
      ) {
        activeNode = currentNode;
        const outcome = await this.executeProductionStage(
          projectId,
          project.folder,
          project.slug,
          input,
          settings,
          controller.signal,
          eventsRepo,
          (node) => {
            activeNode = node;
          },
        );
        if (outcome === 'done') {
          projects.updateState(projectId, 'done', 'done');
        }
      }
    } catch (err) {
      const appErr =
        err instanceof AppError
          ? err
          : new AppError('INTERNAL', { message: err instanceof Error ? err.message : String(err) }, err);
      const nodeForErr = activeNode;
      this.emit(projectId, {
        type: 'node',
        projectId,
        node: nodeForErr,
        state: 'error',
        at: Date.now(),
        message: appErr.code,
      });
      this.emitLog(projectId, nodeForErr, 'error', `${appErr.code}: ${appErr.message}`);
      projects.updateState(
        projectId,
        appErr.code === 'RENDER_CANCELLED' ? 'cancelled' : 'error',
        nodeForErr,
      );
      throw appErr;
    } finally {
      this.activeControllers.delete(projectId);
    }
  }

  private async executeStrategy(
    projectId: string,
    projectFolder: string,
    input: ProjectInput,
    settings: AppSettings,
    ctx: AgentRunContext,
    eventsRepo: EventsRepo,
  ): Promise<CreativeBrief> {
    const runId = eventsRepo.startNodeRun({ projectId, node: 'strategy', attempt: 1 });
    this.emit(projectId, { type: 'node', projectId, node: 'strategy', state: 'running', at: Date.now() });

    const roleCfg = settings.agentAssignments.strategist;
    const cliUsed = roleCfg.cli ?? settings.defaultCli;
    const modelUsed = resolveEffectiveModel(settings, cliUsed, roleCfg.model);
    const effortUsed = roleCfg.effort ?? null;
    this.emitLog(projectId, 'strategy', 'info', `Planning creative strategy (${cliUsed})...`);
    const stratPromptName = input.purpose === 'algorithm' ? 'algo-strategist' : 'strategist';
    const inputHash = computeStepInputHash({
      input: { input, effort: effortUsed },
      promptVersion: getPromptVersion(stratPromptName),
      cli: cliUsed,
      model: modelUsed,
      schemaVersion: SCHEMA_VERSION,
    });

    const cached = readStepCache<CreativeBrief>({
      db: this.db,
      projectId,
      projectFolder,
      kind: 'brief',
      node: 'strategy',
      inputHash,
    });

    if (cached) {
      this.emitLog(projectId, 'strategy', 'info', 'Reused cached creative brief.');
      eventsRepo.finishNodeRun({ id: runId, state: 'done' });
      this.emit(projectId, { type: 'node', projectId, node: 'strategy', state: 'done', at: Date.now() });
      return cached.data;
    }

    try {
      const out = await runStrategist(input, ctx);
      const saved = new ArtifactsRepo(this.db).saveNext({
        projectId,
        kind: 'brief',
        data: out.brief,
        inputHash,
        producedBy: out.producedBy,
      });
      writeStepCacheFile({
        projectFolder,
        node: 'strategy',
        inputHash,
        data: out.brief,
        producedBy: out.producedBy,
      });
      eventsRepo.finishNodeRun({ id: runId, state: 'done' });
      this.emitLog(projectId, 'strategy', 'info', `Saved creative brief v${saved.version}.`);
      this.emit(projectId, {
        type: 'artifact',
        projectId,
        node: 'strategy',
        kind: 'brief',
        ref: `brief:v${saved.version}`,
      });
      this.emit(projectId, { type: 'node', projectId, node: 'strategy', state: 'done', at: Date.now() });
      return out.brief;
    } catch (err) {
      eventsRepo.finishNodeRun({
        id: runId,
        state: 'error',
        errorCode: err instanceof AppError ? err.code : 'INTERNAL',
      });
      throw err;
    }
  }

  private async executeScriptStage(
    projectId: string,
    projectFolder: string,
    input: ProjectInput,
    settings: AppSettings,
    ctx: AgentRunContext,
    eventsRepo: EventsRepo,
    reviewExistingOnly: boolean,
    onActiveNode?: (node: NodeId) => void,
  ): Promise<boolean> {
    const artifacts = new ArtifactsRepo(this.db);
    const briefArt = artifacts.getLatest<CreativeBrief>(projectId, 'brief');
    if (!briefArt) {
      throw new AppError('INTERNAL', { reason: 'CreativeBrief missing before script step' });
    }
    const brief = briefArt.data;
    const normCtx = buildNormalizeContext(this.db, projectId, settings);

    let lastReview: ReviewReport | null = null;
    let lastVersion = 0;
    let best: { art: StoredArtifact<Script>; report: ReviewReport; rank: number } | null = null;
    // Ghi chú "Yêu cầu sửa" người dùng gửi cho bản hiện tại: sửa trên chính bản đó.
    const userComment = reviewExistingOnly
      ? undefined
      : getPendingRevisionNote(this.db, projectId, 'script_approval');
    const revisedFrom = userComment ? artifacts.getLatest<Script>(projectId, 'script')?.data : undefined;
    if (userComment) {
      this.emitLog(projectId, 'script', 'info', `Applying your revision note: "${userComment}"`);
    }

    for (let attempt = 0; attempt <= MAX_AUTO_RETRIES; attempt++) {
      let scriptArt = artifacts.getLatest<Script>(projectId, 'script');
      if (!(reviewExistingOnly && attempt === 0 && scriptArt)) {
        onActiveNode?.('script');
        const scriptRunId = eventsRepo.startNodeRun({
          projectId,
          node: 'script',
          attempt: attempt + 1,
        });
        this.emit(projectId, { type: 'node', projectId, node: 'script', state: 'running', at: Date.now() });
        this.emitLog(
          projectId,
          'script',
          'info',
          `Writing script (attempt ${attempt + 1}/${MAX_AUTO_RETRIES + 1})...`,
        );

        try {
          const scriptRoleCfg = settings.agentAssignments.scriptwriter;
          const scriptCli = scriptRoleCfg.cli ?? settings.defaultCli;
          const scriptModel = resolveEffectiveModel(settings, scriptCli, scriptRoleCfg.model);
          const scriptEffort = scriptRoleCfg.effort ?? null;
          const scriptPromptVersion = getPromptVersion(
            input.purpose === 'algorithm' ? 'algo-scriptwriter' : 'scriptwriter',
          );
          const lookupHash = computeStepInputHash({
            input: { input, brief, lastReview, userComment, effort: scriptEffort },
            promptVersion: scriptPromptVersion,
            cli: scriptCli,
            model: scriptModel,
            schemaVersion: SCHEMA_VERSION,
          });

          const cachedScript =
            attempt === 0 && !reviewExistingOnly && !userComment
              ? readStepCache<Script>({
                  db: this.db,
                  projectId,
                  projectFolder,
                  kind: 'script',
                  node: 'script',
                  inputHash: lookupHash,
                })
              : null;

          if (cachedScript) {
            scriptArt = cachedScript;
            this.emitLog(projectId, 'script', 'info', `Reused cached script v${scriptArt.version}.`);
            eventsRepo.finishNodeRun({ id: scriptRunId, state: 'done' });
            this.emit(projectId, {
              type: 'artifact',
              projectId,
              node: 'script',
              kind: 'script',
              ref: `script:v${scriptArt.version}`,
            });
            this.emit(projectId, { type: 'node', projectId, node: 'script', state: 'done', at: Date.now() });
          } else {
            const nextVer = (scriptArt?.version ?? 0) + 1;
            const written = await runScriptwriter(
              {
                input,
                brief,
                previousReview: lastReview,
                userComment,
                previousScript: lastReview ? scriptArt?.data : revisedFrom,
                nextVersion: nextVer,
              },
              ctx,
            );
            const inputHash = computeStepInputHash({
              input: { input, brief, lastReview, userComment, effort: scriptEffort },
              promptVersion: written.promptVersion,
              cli: scriptCli,
              model: scriptModel,
              schemaVersion: SCHEMA_VERSION,
            });
            scriptArt = artifacts.saveNext({
              projectId,
              kind: 'script',
              data: written.script,
              status: 'draft',
              inputHash,
              producedBy: written.producedBy,
            });
            writeStepCacheFile({
              projectFolder,
              node: 'script',
              inputHash,
              data: scriptArt.data,
              status: 'draft',
              producedBy: written.producedBy,
            });
            eventsRepo.finishNodeRun({ id: scriptRunId, state: 'done' });
            this.emit(projectId, {
              type: 'artifact',
              projectId,
              node: 'script',
              kind: 'script',
              ref: `script:v${scriptArt.version}`,
            });
            this.emit(projectId, { type: 'node', projectId, node: 'script', state: 'done', at: Date.now() });
          }
        } catch (err) {
          eventsRepo.finishNodeRun({
            id: scriptRunId,
            state: 'error',
            errorCode: err instanceof AppError ? err.code : 'INTERNAL',
          });
          throw err;
        }
      }

      onActiveNode?.('script_review');
      this.emit(projectId, { type: 'edge', projectId, from: 'script', to: 'script_review', active: true });
      const revRunId = eventsRepo.startNodeRun({
        projectId,
        node: 'script_review',
        attempt: attempt + 1,
      });
      this.emit(projectId, { type: 'node', projectId, node: 'script_review', state: 'running', at: Date.now() });
      this.emitLog(
        projectId,
        'script_review',
        'info',
        `Reviewing script v${scriptArt.version} (guards + clarity + pronunciation)...`,
      );

      try {
        const rev = await runScriptReview(
          {
            script: scriptArt.data,
            input,
            brief,
            normCtx,
            skipLlm: this.deps.skipLlmReview,
            shortCircuitOnGuardBlocker: attempt < MAX_AUTO_RETRIES,
          },
          ctx,
        );
        lastReview = rev.report;
        lastVersion = scriptArt.version;
        const rank = reviewRank(rev.report);
        if (!best || rank < best.rank) best = { art: scriptArt, report: rev.report, rank };
        artifacts.saveNext({
          projectId,
          kind: 'review',
          data: rev.report,
          inputHash: computeStepInputHash({
            input: scriptArt.data,
            promptVersion: rev.promptVersion,
          }),
          producedBy: rev.producedBy,
        });
        eventsRepo.finishNodeRun({ id: revRunId, state: 'done' });
        this.emit(projectId, { type: 'node', projectId, node: 'script_review', state: 'done', at: Date.now() });

        const hasBlockerOrMajor = rev.report.issues.some(
          (i) => i.severity === 'blocker' || i.severity === 'major',
        );
        const autoAcceptMinor =
          !rev.report.passed &&
          !hasBlockerOrMajor &&
          settings.autoApproveAll &&
          isAutoApprovable(rev.report) &&
          (rev.report.scores.plainLanguage ?? 7) >= 7 &&
          (rev.report.scores.readAloud ?? 7) >= 7;

        if (rev.report.passed || autoAcceptMinor) {
          if (autoAcceptMinor) {
            this.emitLog(
              projectId,
              'script_review',
              'info',
              `Auto-accepting script v${scriptArt.version} with minor non-blocking notes (skipping extra retries).`,
            );
          }
          const updated: Script = { ...scriptArt.data, status: 'reviewed' };
          artifacts.updateStatus({
            projectId,
            kind: 'script',
            version: scriptArt.version,
            status: 'reviewed',
            data: updated,
          });
          return true;
        }

        if (attempt < MAX_AUTO_RETRIES) {
          this.emit(projectId, {
            type: 'edge',
            projectId,
            from: 'script_review',
            to: 'script',
            active: true,
          });
          this.emit(projectId, {
            type: 'log',
            projectId,
            node: 'script_review',
            level: 'warn',
            text: `Auto-retry ${attempt + 1}/${MAX_AUTO_RETRIES}: script_review returned ${rev.report.issues.length} issue(s)`,
            at: Date.now(),
          });
        }
      } catch (err) {
        eventsRepo.finishNodeRun({
          id: revRunId,
          state: 'error',
          errorCode: err instanceof AppError ? err.code : 'INTERNAL',
        });
        throw err;
      }
    }

    // Tự duyệt: lần viết lại sau có thể tệ hơn (vd. thêm thông tin bịa để đủ
    // thời lượng). Giữ bản ít lỗi nhất nếu bản đó tự duyệt được.
    if (settings.autoApproveAll && best && best.art.version !== lastVersion && isAutoApprovable(best.report)) {
      const restored = artifacts.saveNext<Script>({
        projectId,
        kind: 'script',
        data: { ...best.art.data, status: 'reviewed' },
        status: 'reviewed',
        inputHash: best.art.inputHash,
        producedBy: best.art.producedBy,
      });
      artifacts.saveNext({
        projectId,
        kind: 'review',
        data: { ...best.report, targetVersion: restored.version },
        inputHash: computeStepInputHash({ input: restored.data, promptVersion: 0 }),
        producedBy: 'orchestrator',
      });
      this.emit(projectId, {
        type: 'artifact',
        projectId,
        node: 'script',
        kind: 'script',
        ref: `script:v${restored.version}`,
      });
      this.emitLog(
        projectId,
        'script_review',
        'warn',
        `Kept script v${best.art.version} (fewest issues) as v${restored.version}; v${lastVersion} had more serious issues.`,
      );
    }

    return false;
  }

  private async executeStoryboardStage(
    projectId: string,
    projectFolder: string,
    themeId: string,
    input: ProjectInput,
    script: Script,
    settings: AppSettings,
    ctx: AgentRunContext,
    eventsRepo: EventsRepo,
    reviewExistingOnly: boolean,
    onActiveNode?: (node: NodeId) => void,
  ): Promise<boolean> {
    const artifacts = new ArtifactsRepo(this.db);
    const brief = artifacts.getLatest<CreativeBrief>(projectId, 'brief')?.data ?? null;
    let lastReview: ReviewReport | null = null;
    let lastVersion = 0;
    let best: { art: StoredArtifact<Storyboard>; report: ReviewReport; rank: number } | null = null;
    // Ghi chú "Yêu cầu sửa" cho bản cảnh hiện tại: dựng lại trên chính bản đó theo ghi chú.
    const userComment = reviewExistingOnly
      ? undefined
      : getPendingRevisionNote(this.db, projectId, 'storyboard_approval');
    const revisedFrom = userComment
      ? artifacts.getLatest<Storyboard>(projectId, 'storyboard')?.data
      : undefined;
    if (userComment) {
      this.emitLog(projectId, 'storyboard', 'info', `Applying your revision note: "${userComment}"`);
    }

    for (let attempt = 0; attempt <= MAX_AUTO_RETRIES; attempt++) {
      let sbArt = artifacts.getLatest<Storyboard>(projectId, 'storyboard');
      if (!(reviewExistingOnly && attempt === 0 && sbArt && sbArt.data.scriptVersion === script.version)) {
        onActiveNode?.('storyboard');
        const runId = eventsRepo.startNodeRun({ projectId, node: 'storyboard', attempt: attempt + 1 });
        this.emit(projectId, { type: 'node', projectId, node: 'storyboard', state: 'running', at: Date.now() });
        this.emitLog(
          projectId,
          'storyboard',
          'info',
          `Building storyboard (attempt ${attempt + 1}/${MAX_AUTO_RETRIES + 1})...`,
        );

        try {
          const sbRoleCfg = settings.agentAssignments.storyboarder;
          const sbCli = sbRoleCfg.cli ?? settings.defaultCli;
          const sbModel = resolveEffectiveModel(settings, sbCli, sbRoleCfg.model);
          const sbEffort = sbRoleCfg.effort ?? null;
          const sbPromptVersion = getPromptVersion(
            input.purpose === 'algorithm' ? 'algo-storyboarder' : 'storyboarder',
          );
          const lookupHash = computeStepInputHash({
            input: { script, themeId, purpose: input.purpose, lastReview, userComment, effort: sbEffort },
            promptVersion: sbPromptVersion,
            cli: sbCli,
            model: sbModel,
            schemaVersion: SCHEMA_VERSION,
          });

          const cachedSb =
            attempt === 0 && !reviewExistingOnly && !userComment
              ? readStepCache<Storyboard>({
                  db: this.db,
                  projectId,
                  projectFolder,
                  kind: 'storyboard',
                  node: 'storyboard',
                  inputHash: lookupHash,
                })
              : null;

          if (cachedSb) {
            sbArt = cachedSb;
            this.emitLog(projectId, 'storyboard', 'info', `Reused cached storyboard v${sbArt.version}.`);
            eventsRepo.finishNodeRun({ id: runId, state: 'done' });
            this.emit(projectId, {
              type: 'artifact',
              projectId,
              node: 'storyboard',
              kind: 'storyboard',
              ref: `storyboard:v${sbArt.version}`,
            });
            this.emit(projectId, { type: 'node', projectId, node: 'storyboard', state: 'done', at: Date.now() });
          } else {
            const out = await runStoryboarder(
              {
                script,
                input,
                brief,
                themeId,
                previousReview: lastReview,
                userComment,
                previousStoryboard: lastReview ? sbArt?.data : revisedFrom,
              },
              ctx,
            );

            if ('needsScriptChange' in out) {
              eventsRepo.finishNodeRun({ id: runId, state: 'error', errorCode: 'GATE_SCRIPT_NOT_APPROVED' });
              this.emit(projectId, { type: 'edge', projectId, from: 'storyboard', to: 'script', active: true });
              throw new AppError('GATE_SCRIPT_NOT_APPROVED', { reason: out.needsScriptChange });
            }

            const inputHash = computeStepInputHash({
              input: { script, themeId, purpose: input.purpose, lastReview, userComment, effort: sbEffort },
              promptVersion: out.promptVersion,
              cli: sbCli,
              model: sbModel,
              schemaVersion: SCHEMA_VERSION,
            });
            sbArt = artifacts.saveNext({
              projectId,
              kind: 'storyboard',
              data: out.storyboard,
              status: 'draft',
              inputHash,
              producedBy: out.producedBy,
            });
            writeStepCacheFile({
              projectFolder,
              node: 'storyboard',
              inputHash,
              data: out.storyboard,
              producedBy: out.producedBy,
            });
            eventsRepo.finishNodeRun({ id: runId, state: 'done' });
            this.emit(projectId, {
              type: 'artifact',
              projectId,
              node: 'storyboard',
              kind: 'storyboard',
              ref: `storyboard:v${sbArt.version}`,
            });
            this.emit(projectId, { type: 'node', projectId, node: 'storyboard', state: 'done', at: Date.now() });
          }
        } catch (err) {
          eventsRepo.finishNodeRun({
            id: runId,
            state: 'error',
            errorCode: err instanceof AppError ? err.code : 'INTERNAL',
          });
          throw err;
        }
      }

      onActiveNode?.('storyboard_review');
      this.emit(projectId, { type: 'edge', projectId, from: 'storyboard', to: 'storyboard_review', active: true });
      const revRunId = eventsRepo.startNodeRun({
        projectId,
        node: 'storyboard_review',
        attempt: attempt + 1,
      });
      this.emit(projectId, { type: 'node', projectId, node: 'storyboard_review', state: 'running', at: Date.now() });
      this.emitLog(
        projectId,
        'storyboard_review',
        'info',
        `Reviewing storyboard v${sbArt.version}...`,
      );

      try {
        const rev = await runStoryboardReview(
          {
            storyboard: sbArt.data,
            storyboardVersion: sbArt.version,
            script,
            input,
            brief,
            skipLlm: this.deps.skipLlmReview,
          },
          ctx,
        );
        lastReview = rev.report;
        lastVersion = sbArt.version;
        const rank = reviewRank(rev.report);
        if (!best || rank < best.rank) best = { art: sbArt, report: rev.report, rank };
        artifacts.saveNext({
          projectId,
          kind: 'review',
          data: rev.report,
          inputHash: computeStepInputHash({ input: sbArt.data, promptVersion: rev.promptVersion }),
          producedBy: rev.producedBy,
        });
        eventsRepo.finishNodeRun({ id: revRunId, state: 'done' });
        this.emit(projectId, { type: 'node', projectId, node: 'storyboard_review', state: 'done', at: Date.now() });

        const hasBlockerOrMajor = rev.report.issues.some(
          (i) => i.severity === 'blocker' || i.severity === 'major',
        );
        const autoAcceptMinor =
          !rev.report.passed &&
          !hasBlockerOrMajor &&
          settings.autoApproveAll &&
          isAutoApprovable(rev.report) &&
          (rev.report.scores.plainLanguage ?? 7) >= 7 &&
          (rev.report.scores.readAloud ?? 7) >= 7;

        if (rev.report.passed || autoAcceptMinor) {
          if (autoAcceptMinor) {
            this.emitLog(
              projectId,
              'storyboard_review',
              'info',
              `Auto-accepting storyboard v${sbArt.version} with minor non-blocking notes (skipping extra retries).`,
            );
          }
          return true;
        }

        if (attempt < MAX_AUTO_RETRIES) {
          this.emit(projectId, {
            type: 'edge',
            projectId,
            from: 'storyboard_review',
            to: 'storyboard',
            active: true,
          });
        }
      } catch (err) {
        eventsRepo.finishNodeRun({
          id: revRunId,
          state: 'error',
          errorCode: err instanceof AppError ? err.code : 'INTERNAL',
        });
        throw err;
      }
    }

    if (settings.autoApproveAll && best && best.art.version !== lastVersion && isAutoApprovable(best.report)) {
      const restored = artifacts.saveNext<Storyboard>({
        projectId,
        kind: 'storyboard',
        data: best.art.data,
        status: 'draft',
        inputHash: best.art.inputHash,
        producedBy: best.art.producedBy,
      });
      artifacts.saveNext({
        projectId,
        kind: 'review',
        data: { ...best.report, targetVersion: restored.version },
        inputHash: computeStepInputHash({ input: restored.data, promptVersion: 0 }),
        producedBy: 'orchestrator',
      });
      this.emit(projectId, {
        type: 'artifact',
        projectId,
        node: 'storyboard',
        kind: 'storyboard',
        ref: `storyboard:v${restored.version}`,
      });
      this.emitLog(
        projectId,
        'storyboard_review',
        'warn',
        `Kept storyboard v${best.art.version} (fewest issues) as v${restored.version}; v${lastVersion} had more serious issues.`,
      );
    }

    return false;
  }

  private async executeProductionStage(
    projectId: string,
    projectFolder: string,
    projectSlug: string,
    input: ProjectInput,
    settings: AppSettings,
    signal: AbortSignal,
    eventsRepo: EventsRepo,
    onActiveNode?: (node: NodeId) => void,
  ): Promise<'done' | 'waiting'> {
    // Hard server-side approval gate right before voice/align/compose/render
    assertApprovedForNode(this.db, projectId, 'voice', settings);

    const artifacts = new ArtifactsRepo(this.db);
    const scriptArt = artifacts.getLatest<Script>(projectId, 'script')!;
    const sbArt = artifacts.getLatest<Storyboard>(projectId, 'storyboard')!;

    onActiveNode?.('voice');
    const voiceRunId = eventsRepo.startNodeRun({ projectId, node: 'voice', attempt: 1 });
    this.emit(projectId, { type: 'node', projectId, node: 'voice', state: 'running', at: Date.now() });
    this.emitLog(
      projectId,
      'voice',
      'info',
      `Synthesizing voice-over via ${settings.voiceEngine} (${scriptArt.data.lines.length} lines)...`,
    );

    const ttsService =
      this.deps.ttsService ??
      new TtsService({
        getElevenLabsKey: this.deps.getElevenLabsKey,
      });
    const normCtx = buildNormalizeContext(this.db, projectId, settings);
    const clipsRepo = new VoiceClipsRepo(this.db);
    const existingClips = clipsRepo.listForScriptVersion(projectId, scriptArt.version);
    const cachedClips: Record<string, { hash: string; audioPath: string; durationMs: number; words: never[]; approx?: boolean }> = {};
    for (const c of existingClips) {
      cachedClips[c.lineId] = {
        hash: c.textHash,
        audioPath: path.isAbsolute(c.relPath) ? c.relPath : path.join(projectFolder, c.relPath),
        durationMs: c.durationMs,
        words: (c.wordsJson ? JSON.parse(c.wordsJson) : []) as never[],
      };
    }

    const providerId: VoiceEngineId = settings.voiceEngine;
    const defaultVoice =
      settings.voiceId ||
      (scriptArt.data.language === 'vi' ? DEFAULT_VI_VOICE : DEFAULT_EN_VOICE);

    if (providerId === 'mock') {
      this.emitLog(
        projectId,
        'voice',
        'warn',
        'Voice engine is set to mock (synthetic test tones, no real speech). Switch to Edge TTS in Settings for real voice-over.',
      );
    }

    const ttsOut = await ttsService.synthesizeScriptLines({
      script: scriptArt.data,
      audioRootDir: path.join(projectFolder, 'audio'),
      providerId,
      voice: defaultVoice,
      rate: settings.voiceSpeed,
      englishMode: normCtx.englishMode ?? settings.voiceEnglishMode,
      autoFallback: settings.voiceAutoFallback,
      globalOverrides: normCtx.globalOverrides,
      projectOverrides: normCtx.projectOverrides,
      numberStyle: normCtx.numberStyle,
      cachedClips,
      onProgress: (done: number, total: number) => {
        this.emit(projectId, {
          type: 'node',
          projectId,
          node: 'voice',
          state: 'running',
          progress: done / Math.max(1, total),
          at: Date.now(),
        });
      },
      signal,
    });

    if (ttsOut.fallbackUsed) {
      this.emitLog(
        projectId,
        'voice',
        'warn',
        `Voice engine ${providerId} failed; fell back to ${ttsOut.actualProvider} (${ttsOut.actualVoice}).`,
      );
    }

    for (const clip of ttsOut.clips) {
      clipsRepo.upsertClip({
        projectId,
        scriptVersion: scriptArt.version,
        lineId: clip.lineId,
        provider: ttsOut.actualProvider,
        voice: ttsOut.actualVoice,
        spokenText: clip.spokenText,
        textHash: clip.hash,
        relPath: path.relative(projectFolder, clip.audioPath),
        durationMs: clip.durationMs,
        wordsJson: JSON.stringify(clip.words),
      });
    }

    eventsRepo.finishNodeRun({ id: voiceRunId, state: 'done' });
    this.emitLog(projectId, 'voice', 'info', `Generated ${ttsOut.clips.length} voice clips.`);
    const voiceSec = ttsOut.totalDurationMs / 1000;
    if (input.targetDurationSec > 0 && voiceSec < input.targetDurationSec * 0.75) {
      this.emitLog(
        projectId,
        'voice',
        'warn',
        `Voice-over is ${voiceSec.toFixed(1)}s, much shorter than the ${input.targetDurationSec}s target; the video will be ~${(voiceSec + 1.2).toFixed(1)}s. Add more narration if you need the full length.`,
      );
    }
    this.emit(projectId, { type: 'node', projectId, node: 'voice', state: 'done', at: Date.now() });
    this.emit(projectId, { type: 'edge', projectId, from: 'voice', to: 'align', active: true });

    onActiveNode?.('align');
    const alignRunId = eventsRepo.startNodeRun({ projectId, node: 'align', attempt: 1 });
    this.emit(projectId, { type: 'node', projectId, node: 'align', state: 'running', at: Date.now() });
    this.emitLog(projectId, 'align', 'info', 'Aligning word timings and mixing audio tracks...');

    const mixedOutPath = path.join(projectFolder, 'audio', `v${scriptArt.version}`, 'mix.m4a');
    mkdirSync(path.dirname(mixedOutPath), { recursive: true });
    const whooshPath = path.join(getSfxDir(), 'whoosh.wav');
    const mixRes = await mixAudioTracks({
      voiceTrackPath: ttsOut.voiceTrackPath,
      sfxEvents: existsSync(whooshPath) ? [{ wavPath: whooshPath, atMs: 120 }] : undefined,
      outputPath: mixedOutPath,
      signal,
    });

    eventsRepo.finishNodeRun({ id: alignRunId, state: 'done' });
    this.emit(projectId, { type: 'node', projectId, node: 'align', state: 'done', at: Date.now() });
    this.emit(projectId, { type: 'edge', projectId, from: 'align', to: 'compose', active: true });

    if (this.deps.skipRenderExecution) {
      this.emit(projectId, { type: 'node', projectId, node: 'compose', state: 'done', at: Date.now() });
      this.emit(projectId, { type: 'node', projectId, node: 'render', state: 'done', at: Date.now() });
      this.emit(projectId, { type: 'node', projectId, node: 'visual_qa', state: 'skipped', at: Date.now() });
      this.emit(projectId, { type: 'node', projectId, node: 'done', state: 'done', at: Date.now() });
      return 'done';
    }

    const engine = this.deps.renderEngine ?? new PlaywrightFfmpegEngine();
    const resolvedAssets = input.assets.map((asset) => ({
      ...asset,
      path: resolveProjectPath(projectFolder, asset.path),
    }));
    const rendersDir = path.join(projectFolder, 'renders');
    mkdirSync(rendersDir, { recursive: true });
    const rendersRepo = new RendersRepo(this.db);
    const renderQuality = settings.renderQuality ?? 'full';
    const targetFps: ComposeRequest['fps'] = 30;
    const shouldRunQa =
      this.deps.forceVisualQa === true ||
      (settings.enableVisualQa !== false &&
        !this.deps.skipLlmReview &&
        supportsVisualQaCli(settings).supported);

    const composeAndRender = async (
      targetSb: StoredArtifact<Storyboard>,
      attemptNum: number,
      captureStillsForQa: boolean,
    ): Promise<{
      composedList: ComposedProject[];
      savedRenderIds: string[];
      capturedStills: StillInspectionEntry[];
    }> => {
      assertApprovedForNode(this.db, projectId, 'compose', settings);
      const theme = loadThemeById(targetSb.data.themeId, undefined, (msg) => {
        this.emitLog(projectId, 'compose', 'warn', msg);
      });

      onActiveNode?.('compose');
      const composeRunId = eventsRepo.startNodeRun({ projectId, node: 'compose', attempt: attemptNum });
      this.emit(projectId, { type: 'node', projectId, node: 'compose', state: 'running', at: Date.now() });
      this.emitLog(
        projectId,
        'compose',
        'info',
        `Composing ${targetSb.data.scenes.length} scenes for ${targetSb.data.formats.join(', ')}...`,
      );

      const composedList: ComposedProject[] = [];
      for (const fmt of targetSb.data.formats) {
        const req: ComposeRequest = {
          workDir: path.join(projectFolder, 'cache'),
          projectFolder,
          storyboard: targetSb.data,
          script: scriptArt.data,
          theme: {
            id: theme.id,
            name: theme.name[input.language],
            primary: theme.vars['--c-primary'],
            secondary: theme.vars['--c-secondary'],
            accent: theme.vars['--c-accent'],
            background: theme.vars['--c-bg'],
            surface: theme.vars['--c-surface'],
            text: theme.vars['--c-text'],
            textMuted: theme.vars['--c-muted'],
          },
          brand: input.brand,
          voice: {
            perLine: ttsOut.perLine,
            mixedAudioPath: mixRes.outputPath,
          },
          assets: resolvedAssets,
          captions: { enabled: true, style: theme.caption.style },
          lang: input.language,
          fps: targetFps,
          format: fmt,
          quality: renderQuality,
        };
        composedList.push(await engine.compose(req));
      }
      eventsRepo.finishNodeRun({ id: composeRunId, state: 'done' });
      this.emit(projectId, { type: 'node', projectId, node: 'compose', state: 'done', at: Date.now() });
      this.emit(projectId, { type: 'edge', projectId, from: 'compose', to: 'render', active: true });

      assertApprovedForNode(this.db, projectId, 'render', settings);
      onActiveNode?.('render');
      const renderRunId = eventsRepo.startNodeRun({ projectId, node: 'render', attempt: attemptNum });
      this.emit(projectId, { type: 'node', projectId, node: 'render', state: 'running', at: Date.now() });
      this.emitLog(
        projectId,
        'render',
        'info',
        `Rendering MP4 for ${composedList.map((c) => c.format).join(', ')}...`,
      );

      const savedRenderIds: string[] = [];
      const capturedStills: StillInspectionEntry[] = [];
      const totalFormats = Math.max(1, composedList.length);

      for (let fmtIdx = 0; fmtIdx < composedList.length; fmtIdx++) {
        const composed = composedList[fmtIdx]!;
        const fmtSlug = composed.format.replace(':', 'x');
        const renderIdx = rendersRepo.nextRenderIndex(projectId, composed.format);
        const outMp4 = path.join(rendersDir, `${projectSlug}-${fmtSlug}-v${renderIdx}.mp4`);

        let stillTargets: RenderStillTarget[] | undefined;
        if (captureStillsForQa) {
          const stillsDir = resolveProjectPath(projectFolder, path.join('stills', composed.hash));
          mkdirSync(stillsDir, { recursive: true });
          stillTargets = buildSceneMidTimings(targetSb.data, composed.durationSec).map((t) => ({
            sceneId: t.sceneId,
            tSec: t.tSec,
            outPath: resolveProjectPath(stillsDir, `${t.sceneId}-${fmtSlug}.png`),
          }));
        }

        const res = await engine.render(
          composed,
          {
            format: composed.format,
            fps: targetFps,
            out: outMp4,
            quality: renderQuality,
            ...(stillTargets?.length ? { stillTargets } : {}),
            onProgress: (p) => {
              this.emit(projectId, {
                type: 'node',
                projectId,
                node: 'render',
                state: 'running',
                progress: (fmtIdx + p) / totalFormats,
                at: Date.now(),
              });
            },
          },
          signal,
        );
        if (res.capturedStills?.length) {
          for (const s of res.capturedStills) {
            capturedStills.push({
              sceneId: s.sceneId,
              format: composed.format,
              path: s.path,
              productAreaRatio: s.productAreaRatio,
              productImages: s.productImages,
            });
          }
        }
        const saved = rendersRepo.save({
          projectId,
          format: composed.format,
          scriptVersion: scriptArt.version,
          storyboardVersion: targetSb.version,
          relPath: path.relative(projectFolder, res.path),
          durationMs: res.durationMs,
          sizeBytes: res.sizeBytes,
          engine: engine.id,
        });
        savedRenderIds.push(saved.id);
        this.emit(projectId, {
          type: 'artifact',
          projectId,
          node: 'render',
          kind: 'video',
          ref: res.path,
        });
      }

      eventsRepo.finishNodeRun({ id: renderRunId, state: 'done' });
      this.emit(projectId, { type: 'node', projectId, node: 'render', state: 'done', at: Date.now() });
      return { composedList, savedRenderIds, capturedStills };
    };

    const { composedList, savedRenderIds, capturedStills } = await composeAndRender(
      sbArt,
      1,
      shouldRunQa,
    );
    this.emit(projectId, { type: 'edge', projectId, from: 'render', to: 'visual_qa', active: true });

    if (!shouldRunQa) {
      this.emit(projectId, { type: 'node', projectId, node: 'visual_qa', state: 'skipped', at: Date.now() });
      this.emit(projectId, { type: 'node', projectId, node: 'done', state: 'done', at: Date.now() });
    } else {
      onActiveNode?.('visual_qa');
      const qaRunId = eventsRepo.startNodeRun({ projectId, node: 'visual_qa', attempt: 1 });
      this.emit(projectId, { type: 'node', projectId, node: 'visual_qa', state: 'running', at: Date.now() });
      this.emitLog(projectId, 'visual_qa', 'info', 'Running visual QA on scene snapshots...');
      const ctx = this.createAgentContext(settings, signal, projectId);
      const qaOut = await runVisualQa({
        composedProjects: composedList,
        storyboard: sbArt.data,
        storyboardVersion: sbArt.version,
        projectDir: projectFolder,
        engine,
        ctx,
        forceSupportCheck: this.deps.forceVisualQa,
        preCapturedStills: capturedStills.length > 0 ? capturedStills : undefined,
      });

      if (qaOut.skipped || !qaOut.report) {
        eventsRepo.finishNodeRun({ id: qaRunId, state: 'skipped' });
        this.emit(projectId, { type: 'node', projectId, node: 'visual_qa', state: 'skipped', at: Date.now() });
        this.emit(projectId, { type: 'node', projectId, node: 'done', state: 'done', at: Date.now() });
      } else {
        artifacts.saveNext({
          projectId,
          kind: 'review',
          data: qaOut.report,
          inputHash: computeStepInputHash({ input: qaOut.stillPaths, promptVersion: qaOut.promptVersion ?? 1 }),
          producedBy: qaOut.producedBy ?? 'visual-qa',
        });
        const qaJson = JSON.stringify(qaOut.report);
        for (const rId of savedRenderIds) {
          rendersRepo.updateQaReport(rId, qaJson);
        }
        eventsRepo.finishNodeRun({ id: qaRunId, state: 'done' });
        this.emit(projectId, { type: 'node', projectId, node: 'visual_qa', state: 'done', at: Date.now() });

        const hasMajorOrBlocker =
          !qaOut.report.passed ||
          qaOut.report.issues.some((i) => i.severity === 'blocker' || i.severity === 'major');
        const alreadyAutoFixed = eventsRepo.countAttempts(projectId, 'visual_qa') > 1;

        if (hasMajorOrBlocker && !alreadyAutoFixed) {
          // Single automatic storyboard props refinement loop (never modifies narration)
          this.emit(projectId, { type: 'edge', projectId, from: 'visual_qa', to: 'storyboard', active: true });
          const latestBrief = artifacts.getLatest<CreativeBrief>(projectId, 'brief')?.data ?? null;
          const sbFixOut = await runStoryboarder(
            {
              script: scriptArt.data,
              input,
              brief: latestBrief,
              themeId: sbArt.data.themeId,
              previousReview: qaOut.report,
              previousStoryboard: sbArt.data,
            },
            ctx,
          );
          if ('storyboard' in sbFixOut) {
            const fixedSb = artifacts.saveNext({
              projectId,
              kind: 'storyboard',
              data: sbFixOut.storyboard,
              status: 'draft',
              inputHash: computeStepInputHash({ input: sbFixOut.storyboard, promptVersion: sbFixOut.promptVersion }),
              producedBy: `${sbFixOut.producedBy}+visual-qa-fix`,
            });
            await runStoryboardReview(
              {
                storyboard: fixedSb.data,
                storyboardVersion: fixedSb.version,
                script: scriptArt.data,
                input,
                brief: latestBrief,
                skipLlm: this.deps.skipLlmReview,
              },
              ctx,
            );

            const guardIssues = evaluateStoryboardGuard(
              fixedSb.data,
              scriptArt.data,
              input,
              undefined,
              settings.uiLanguage,
            );
            const hasGuardBlocker = guardIssues.some((i) => i.severity === 'blocker');

            if ((settings.autoApproveAll || !settings.reviewStoryboard) && !hasGuardBlocker) {
              if (settings.reviewStoryboard) {
                new ApprovalsRepo(this.db).record({
                  projectId,
                  gate: 'storyboard_approval',
                  version: fixedSb.version,
                  decision: 'approved',
                });
              }
              this.emitLog(
                projectId,
                'visual_qa',
                'info',
                `Auto-re-rendering with visual QA refined storyboard v${fixedSb.version}.`,
              );
              await composeAndRender(fixedSb, 2, false);
            } else {
              this.emit(projectId, {
                type: 'node',
                projectId,
                node: 'storyboard_approval',
                state: 'waiting',
                at: Date.now(),
              });
              this.emitLog(
                projectId,
                'storyboard_approval',
                'info',
                `Storyboard v${fixedSb.version} refined after visual QA is ready for your approval.`,
              );
              this.emit(projectId, {
                type: 'gate',
                projectId,
                node: 'storyboard_approval',
                version: fixedSb.version,
              });
              new ProjectsRepo(this.db).updateState(projectId, 'waiting', 'storyboard_approval');
              return 'waiting';
            }
          }
        }
        this.emit(projectId, { type: 'node', projectId, node: 'done', state: 'done', at: Date.now() });
      }
    }

    writeFileSync(
      path.join(projectFolder, 'last-render.json'),
      JSON.stringify({ projectId, scriptVersion: scriptArt.version, at: Date.now() }, null, 2),
      'utf8',
    );
    return 'done';
  }
}

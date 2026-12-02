import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { ipcMain, type BrowserWindow } from 'electron';
import type { Logger } from 'pino';
import type { ZodType, ZodTypeDef } from 'zod';
import { AppError, toIpcFailure, type IpcResult } from '../../shared/errors';
import {
  EventsListInputSchema,
  GateApproveInputSchema,
  GateRequestChangesInputSchema,
  IPC_CHANNELS,
  PipelineProjectInputSchema,
  PipelineRetryNodeInputSchema,
  PronListInputSchema,
  PronRemoveInputSchema,
  PronUpsertInputSchema,
  ScriptGetInputSchema,
  ScriptUpdateInputSchema,
  SecretKeyInputSchema,
  SecretSetInputSchema,
  StoryboardGetInputSchema,
  StoryboardUpdateInputSchema,
  VoicePreviewInputSchema,
  type PersistedWorkflowEvent,
  type PronunciationOverrideEntry,
  type ScriptGetResult,
  type ScriptMutateResult,
  type StoryboardAssetPreview,
  type StoryboardGetResult,
  type StoryboardUpdateResult,
  type VoicePreviewResult,
} from '../../shared/ipc-contract';
import {
  SCHEMA_VERSION,
  type Approval,
  type ProjectInput,
  type ReviewReport,
  type Script,
  type Storyboard,
} from '../../shared/schemas';
import { evaluateStoryboardGuard, normalizeScriptLines } from '../agents/guards';
import { runScriptReview } from '../agents/scriptReview';
import { runStoryboardReview } from '../agents/storyboardReview';
import { ApprovalsRepo } from '../db/repos/approvalsRepo';
import { ArtifactsRepo } from '../db/repos/artifactsRepo';
import { EventsRepo } from '../db/repos/eventsRepo';
import { ProjectsRepo } from '../db/repos/projectsRepo';
import { PronunciationRepo } from '../db/repos/pronunciationRepo';
import { SettingsRepo } from '../db/repos/settingsRepo';
import { VoiceClipsRepo } from '../db/repos/voiceClipsRepo';
import { DEFAULT_EN_VOICE, DEFAULT_VI_VOICE, findLinesAffectedByTerm, TtsService } from '../media';
import { computeStepInputHash } from '../pipeline/cache';
import {
  assertApprovedForNode,
  assertCanApproveScript,
  assertScriptApproved,
  buildNormalizeContext,
  isProductionNode,
} from '../pipeline/gates';
import type { PipelineOrchestrator } from '../pipeline/orchestrator';
import { resolveProjectPath } from '../util/paths';
import type { SecretStore } from '../util/safeStorage';

export interface Phase4IpcDeps {
  db: DatabaseSync;
  orchestrator: PipelineOrchestrator;
  secretStore: SecretStore;
  logger: Logger;
  getWindow: () => BrowserWindow | null;
  ttsService?: TtsService;
  /** Tự chạy tiếp pipeline sau khi duyệt lời thoại/cảnh. Mặc định bật; test tắt để tự điều khiển. */
  autoResumeOnApprove?: boolean;
}

function wrapHandler<TOut, TRes>(
  channel: string,
  schema: ZodType<TOut, ZodTypeDef, unknown>,
  logger: Logger,
  fn: (input: TOut) => Promise<TRes> | TRes,
): (rawPayload: unknown) => Promise<IpcResult<TRes>> {
  return async (rawPayload: unknown): Promise<IpcResult<TRes>> => {
    const parsed = schema.safeParse(rawPayload ?? {});
    if (!parsed.success) {
      logger.warn({ scope: 'ipc', channel, msg: 'invalid phase4 ipc payload' });
      return { ok: false, code: 'INTERNAL' };
    }
    try {
      const data = await fn(parsed.data);
      return { ok: true, data };
    } catch (err) {
      const appErr =
        err instanceof AppError ? err : new AppError('INTERNAL', undefined, err);
      const cause =
        appErr.cause instanceof Error
          ? appErr.cause.message
          : appErr.cause
            ? String(appErr.cause)
            : undefined;
      logger.error({ scope: 'ipc', channel, code: appErr.code, msg: appErr.message, cause });
      return toIpcFailure(appErr);
    }
  };
}

function imageMimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  return 'image/jpeg';
}

function buildStoryboardAssetPreviews(
  projectFolder: string | undefined,
  input: ProjectInput | undefined,
): StoryboardAssetPreview[] {
  if (!input?.assets?.length) return [];
  return input.assets.map((asset) => {
    let dataUrl: string | undefined;
    if (projectFolder) {
      try {
        const absPath = resolveProjectPath(projectFolder, asset.path);
        if (existsSync(absPath)) {
          const mime = imageMimeFromPath(absPath);
          const b64 = readFileSync(absPath).toString('base64');
          dataUrl = `data:${mime};base64,${b64}`;
        }
      } catch {
        // Ignore unreadable/missing thumbnail preview; composeHtml validates rigorously.
      }
    }
    return {
      id: asset.id,
      kind: asset.kind,
      ...(asset.width !== undefined ? { width: asset.width } : {}),
      ...(asset.height !== undefined ? { height: asset.height } : {}),
      ...(asset.hasAlpha !== undefined ? { hasAlpha: asset.hasAlpha } : {}),
      ...(dataUrl ? { dataUrl } : {}),
    };
  });
}

export function createPhase4Handlers(deps: Phase4IpcDeps) {
  const { db, orchestrator, secretStore, logger } = deps;
  const settingsRepo = new SettingsRepo(db);
  const projectsRepo = new ProjectsRepo(db);
  const artifactsRepo = new ArtifactsRepo(db);
  const approvalsRepo = new ApprovalsRepo(db);
  const eventsRepo = new EventsRepo(db);
  const pronRepo = new PronunciationRepo(db);
  const clipsRepo = new VoiceClipsRepo(db);
  const ttsService =
    deps.ttsService ?? new TtsService({ getElevenLabsKey: () => secretStore.getSecret('elevenlabs') });

  const resumeAfterApproval = (projectId: string): void => {
    if (deps.autoResumeOnApprove === false || orchestrator.isRunning(projectId)) return;
    launchAsync(projectId, () => orchestrator.resume(projectId));
  };

  const launchAsync = (projectId: string, fn: () => Promise<void>): void => {
    void fn().catch((err) => {
      logger.error({
        scope: 'pipeline',
        projectId,
        msg: err instanceof Error ? err.message : String(err),
      });
    });
  };

  return {
    secretSet: wrapHandler(
      IPC_CHANNELS.SECRET_SET,
      SecretSetInputSchema,
      logger,
      ({ key, value }): { saved: boolean } => {
        secretStore.setSecret(key, value);
        return { saved: true };
      },
    ),

    secretHas: wrapHandler(
      IPC_CHANNELS.SECRET_HAS,
      SecretKeyInputSchema,
      logger,
      ({ key }): { exists: boolean } => ({ exists: secretStore.hasSecret(key) }),
    ),

    secretDelete: wrapHandler(
      IPC_CHANNELS.SECRET_DELETE,
      SecretKeyInputSchema,
      logger,
      ({ key }): { deleted: boolean } => ({ deleted: secretStore.deleteSecret(key) }),
    ),

    pipelineStart: wrapHandler(
      IPC_CHANNELS.PIPELINE_START,
      PipelineProjectInputSchema,
      logger,
      ({ projectId }): { started: boolean } => {
        if (!artifactsRepo.getLatest(projectId, 'project_input')) {
          throw new AppError('INPUT_EMPTY', { projectId });
        }
        launchAsync(projectId, () => orchestrator.start(projectId));
        return { started: true };
      },
    ),

    pipelineCancel: wrapHandler(
      IPC_CHANNELS.PIPELINE_CANCEL,
      PipelineProjectInputSchema,
      logger,
      ({ projectId }): { cancelled: boolean } => ({ cancelled: orchestrator.cancel(projectId) }),
    ),

    pipelineResume: wrapHandler(
      IPC_CHANNELS.PIPELINE_RESUME,
      PipelineProjectInputSchema,
      logger,
      ({ projectId }): { resumed: boolean } => {
        const settings = settingsRepo.get();
        const project = projectsRepo.getById(projectId);
        if (!project) throw new AppError('INPUT_EMPTY', { projectId });
        if (project.currentNode && isProductionNode(project.currentNode)) {
          assertApprovedForNode(db, projectId, project.currentNode, settings);
        }
        launchAsync(projectId, () => orchestrator.resume(projectId));
        return { resumed: true };
      },
    ),

    pipelineRetryNode: wrapHandler(
      IPC_CHANNELS.PIPELINE_RETRY_NODE,
      PipelineRetryNodeInputSchema,
      logger,
      ({ projectId, node }): { retried: boolean } => {
        const settings = settingsRepo.get();
        if (isProductionNode(node)) {
          assertApprovedForNode(db, projectId, node, settings);
        }
        launchAsync(projectId, () => orchestrator.retryNode(projectId, node));
        return { retried: true };
      },
    ),

    scriptGet: wrapHandler(
      IPC_CHANNELS.SCRIPT_GET,
      ScriptGetInputSchema,
      logger,
      ({ projectId, version }): ScriptGetResult => {
        const settings = settingsRepo.get();
        const art = version
          ? artifactsRepo.getByVersion<Script>(projectId, 'script', version)
          : artifactsRepo.getLatest<Script>(projectId, 'script');
        if (!art) {
          return { script: null, review: null, approval: null, normalizedLines: [] };
        }
        const revArt = artifactsRepo.getLatestReview(projectId, 'script', art.version);
        const approval = approvalsRepo.getForVersion(projectId, 'script_approval', art.version);
        const normCtx = buildNormalizeContext(db, projectId, settings);
        return {
          script: art.data,
          review: (revArt?.data as ReviewReport | undefined) ?? null,
          approval,
          normalizedLines: normalizeScriptLines(art.data, normCtx),
        };
      },
    ),

    scriptUpdate: wrapHandler(
      IPC_CHANNELS.SCRIPT_UPDATE,
      ScriptUpdateInputSchema,
      logger,
      async ({ projectId, lines }): Promise<ScriptMutateResult> => {
        const settings = settingsRepo.get();
        const latest = artifactsRepo.getLatest<Script>(projectId, 'script');
        const project = projectsRepo.getById(projectId);
        if (!project) throw new AppError('INPUT_EMPTY', { projectId });
        const inputArt = artifactsRepo.getLatest<ProjectInput>(projectId, 'project_input');
        const nextVersion = (latest?.version ?? 0) + 1;
        const estimatedSec = latest?.data.estimatedSec ?? project.durationSec;

        const draft: Script = {
          schemaVersion: SCHEMA_VERSION,
          projectId,
          language: latest?.data.language ?? project.language,
          version: nextVersion,
          status: 'draft',
          lines,
          estimatedSec,
        };

        const saved = artifactsRepo.saveNext({
          projectId,
          kind: 'script',
          data: draft,
          status: 'draft',
          inputHash: computeStepInputHash({ input: draft, promptVersion: 0 }),
          producedBy: 'user:edit',
        });

        const normCtx = buildNormalizeContext(db, projectId, settings);
        let review: ReviewReport;
        let normalizedLines = normalizeScriptLines(saved.data, normCtx);
        if (inputArt) {
          const rev = await runScriptReview(
            { script: saved.data, input: inputArt.data, normCtx, skipLlm: true },
            { settings, signal: new AbortController().signal },
          );
          review = rev.report;
          normalizedLines = rev.normalizedLines;
          if (rev.report.passed) {
            const reviewedScript: Script = { ...saved.data, status: 'reviewed' };
            artifactsRepo.updateStatus({
              projectId,
              kind: 'script',
              version: saved.version,
              status: 'reviewed',
              data: reviewedScript,
            });
            saved.data = reviewedScript;
          }
          artifactsRepo.saveNext({
            projectId,
            kind: 'review',
            data: review,
            inputHash: computeStepInputHash({ input: saved.data, promptVersion: 0 }),
            producedBy: 'guard-only',
          });
        } else {
          review = {
            schemaVersion: SCHEMA_VERSION,
            target: 'script',
            targetVersion: saved.version,
            passed: true,
            scores: { plainLanguage: 8, readAloud: 8 },
            issues: [],
            unresolvedTerms: [],
          };
        }

        return { script: saved.data, review, normalizedLines };
      },
    ),

    scriptApprove: wrapHandler(
      IPC_CHANNELS.SCRIPT_APPROVE,
      GateApproveInputSchema,
      logger,
      ({ projectId, version }): { script: Script; approval: Approval } => {
        const settings = settingsRepo.get();
        const art = artifactsRepo.getLatest<Script>(projectId, 'script');
        if (!art || art.version !== version) {
          throw new AppError('GATE_VERSION_MISMATCH', {
            requestedVersion: version,
            latestVersion: art?.version ?? 0,
          });
        }
        const inputArt = artifactsRepo.getLatest<ProjectInput>(projectId, 'project_input');
        const revArt = artifactsRepo.getLatestReview(projectId, 'script', version);

        assertCanApproveScript({
          db,
          projectId,
          script: art.data,
          input: inputArt?.data ?? null,
          review: (revArt?.data as ReviewReport | undefined) ?? null,
          settings,
        });

        const approvedScript: Script = {
          ...art.data,
          status: 'approved',
          approvedVersion: version,
        };
        artifactsRepo.updateStatus({
          projectId,
          kind: 'script',
          version,
          status: 'approved',
          data: approvedScript,
        });
        const approval = approvalsRepo.record({
          projectId,
          gate: 'script_approval',
          version,
          decision: 'approved',
        });

        const doneEvent = {
          type: 'node' as const,
          projectId,
          node: 'script_approval' as const,
          state: 'done' as const,
          at: Date.now(),
        };
        eventsRepo.appendEvent(projectId, doneEvent);
        deps.getWindow()?.webContents.send(IPC_CHANNELS.WORKFLOW_EVENT, doneEvent);
        // Duyệt lời thoại xong thì chạy tiếp tạo storyboard.
        resumeAfterApproval(projectId);

        return { script: approvedScript, approval };
      },
    ),

    scriptRequestChanges: wrapHandler(
      IPC_CHANNELS.SCRIPT_REQUEST_CHANGES,
      GateRequestChangesInputSchema,
      logger,
      ({ projectId, version, comment }): { approval: Approval } => {
        const approval = approvalsRepo.record({
          projectId,
          gate: 'script_approval',
          version,
          decision: 'changes_requested',
          comment,
        });
        const backEdge = {
          type: 'edge' as const,
          projectId,
          from: 'script_approval' as const,
          to: 'script' as const,
          active: true,
        };
        eventsRepo.appendEvent(projectId, backEdge);
        deps.getWindow()?.webContents.send(IPC_CHANNELS.WORKFLOW_EVENT, backEdge);
        launchAsync(projectId, () => orchestrator.retryNode(projectId, 'script'));
        return { approval };
      },
    ),

    scriptSaveManual: wrapHandler(
      IPC_CHANNELS.SCRIPT_SAVE_MANUAL,
      ScriptUpdateInputSchema,
      logger,
      async ({ projectId, lines }): Promise<ScriptMutateResult> => {
        const settings = settingsRepo.get();
        const project = projectsRepo.getById(projectId);
        if (!project) throw new AppError('INPUT_EMPTY', { projectId });
        const latest = artifactsRepo.getLatest<Script>(projectId, 'script');
        const inputArt = artifactsRepo.getLatest<ProjectInput>(projectId, 'project_input');
        const nextVersion = (latest?.version ?? 0) + 1;

        const manualScript: Script = {
          schemaVersion: SCHEMA_VERSION,
          projectId,
          language: project.language,
          version: nextVersion,
          status: 'draft',
          lines,
          estimatedSec: project.durationSec,
        };

        const saved = artifactsRepo.saveNext({
          projectId,
          kind: 'script',
          data: manualScript,
          status: 'draft',
          inputHash: computeStepInputHash({ input: manualScript, promptVersion: 0 }),
          producedBy: 'manual',
        });

        const normCtx = buildNormalizeContext(db, projectId, settings);
        const rev = inputArt
          ? await runScriptReview(
              { script: saved.data, input: inputArt.data, normCtx, skipLlm: true },
              { settings, signal: new AbortController().signal },
            )
          : {
              report: {
                schemaVersion: SCHEMA_VERSION,
                target: 'script' as const,
                targetVersion: saved.version,
                passed: true,
                scores: { plainLanguage: 8, readAloud: 8 },
                issues: [],
                unresolvedTerms: [],
              },
              normalizedLines: normalizeScriptLines(saved.data, normCtx),
            };

        if (rev.report.passed) {
          saved.data = { ...saved.data, status: 'reviewed' };
          artifactsRepo.updateStatus({
            projectId,
            kind: 'script',
            version: saved.version,
            status: 'reviewed',
            data: saved.data,
          });
        }
        artifactsRepo.saveNext({
          projectId,
          kind: 'review',
          data: rev.report,
          inputHash: computeStepInputHash({ input: saved.data, promptVersion: 0 }),
          producedBy: 'manual+guard',
        });

        return {
          script: saved.data,
          review: rev.report,
          normalizedLines: rev.normalizedLines,
        };
      },
    ),

    storyboardGet: wrapHandler(
      IPC_CHANNELS.STORYBOARD_GET,
      StoryboardGetInputSchema,
      logger,
      ({ projectId, version }): StoryboardGetResult => {
        const art = version
          ? artifactsRepo.getByVersion<Storyboard>(projectId, 'storyboard', version)
          : artifactsRepo.getLatest<Storyboard>(projectId, 'storyboard');
        const scriptArt = artifactsRepo.getLatest<Script>(projectId, 'script');
        const project = projectsRepo.getById(projectId);
        const inputArt = artifactsRepo.getLatest<ProjectInput>(projectId, 'project_input');
        const assets = buildStoryboardAssetPreviews(project?.folder, inputArt?.data);
        if (!art) {
          return {
            storyboard: null,
            version: null,
            review: null,
            approval: null,
            script: scriptArt?.data ?? null,
            assets,
          };
        }
        const revArt = artifactsRepo.getLatestReview(projectId, 'storyboard', art.version);
        const approval = approvalsRepo.getForVersion(projectId, 'storyboard_approval', art.version);
        return {
          storyboard: art.data,
          version: art.version,
          review: (revArt?.data as ReviewReport | undefined) ?? null,
          approval,
          script: scriptArt?.data ?? null,
          assets,
        };
      },
    ),

    storyboardUpdate: wrapHandler(
      IPC_CHANNELS.STORYBOARD_UPDATE,
      StoryboardUpdateInputSchema,
      logger,
      async ({ projectId, storyboard }): Promise<StoryboardUpdateResult> => {
        const settings = settingsRepo.get();
        const scriptArt = artifactsRepo.getLatest<Script>(projectId, 'script');
        const inputArt = artifactsRepo.getLatest<ProjectInput>(projectId, 'project_input');

        const saved = artifactsRepo.saveNext({
          projectId,
          kind: 'storyboard',
          data: storyboard,
          status: 'draft',
          inputHash: computeStepInputHash({ input: storyboard, promptVersion: 0 }),
          producedBy: 'user:edit',
        });

        let review: ReviewReport;
        if (scriptArt && inputArt) {
          const rev = await runStoryboardReview(
            {
              storyboard: saved.data,
              storyboardVersion: saved.version,
              script: scriptArt.data,
              input: inputArt.data,
              skipLlm: true,
            },
            { settings, signal: new AbortController().signal },
          );
          review = rev.report;
        } else {
          review = {
            schemaVersion: SCHEMA_VERSION,
            target: 'storyboard',
            targetVersion: saved.version,
            passed: true,
            scores: {},
            issues: [],
            unresolvedTerms: [],
          };
        }
        artifactsRepo.saveNext({
          projectId,
          kind: 'review',
          data: review,
          inputHash: computeStepInputHash({ input: saved.data, promptVersion: 0 }),
          producedBy: 'guard-only',
        });

        return { storyboard: saved.data, version: saved.version, review };
      },
    ),

    storyboardApprove: wrapHandler(
      IPC_CHANNELS.STORYBOARD_APPROVE,
      GateApproveInputSchema,
      logger,
      ({ projectId, version }): { approval: Approval } => {
        const { script } = assertScriptApproved(db, projectId);
        const sbArt = artifactsRepo.getLatest<Storyboard>(projectId, 'storyboard');
        if (!sbArt || sbArt.version !== version) {
          throw new AppError('GATE_VERSION_MISMATCH', {
            requestedVersion: version,
            latestVersion: sbArt?.version ?? 0,
          });
        }
        if (sbArt.data.scriptVersion !== script.version) {
          throw new AppError('GATE_VERSION_MISMATCH', {
            storyboardScriptVersion: sbArt.data.scriptVersion,
            scriptVersion: script.version,
          });
        }
        const settings = settingsRepo.get();
        const inputArt = artifactsRepo.getLatest<ProjectInput>(projectId, 'project_input');
        if (inputArt) {
          const issues = evaluateStoryboardGuard(
            sbArt.data,
            script,
            inputArt.data,
            undefined,
            settings.uiLanguage,
          );
          const blocker = issues.find((i) => i.severity === 'blocker');
          if (blocker) {
            if (blocker.code === 'THEME_UNKNOWN') {
              throw new AppError('THEME_UNKNOWN', { themeId: sbArt.data.themeId });
            }
            if (blocker.code === 'PRODUCT_COVERAGE') {
              throw new AppError('PRODUCT_COVERAGE', {
                reason: blocker.suggestion
                  ? `${blocker.message} ${blocker.suggestion}`
                  : blocker.message,
              });
            }
            throw new AppError('SLOT_OVERFLOW', {
              scene: blocker.sceneId ?? 'storyboard',
              reason: blocker.message,
            });
          }
        }

        const approval = approvalsRepo.record({
          projectId,
          gate: 'storyboard_approval',
          version,
          decision: 'approved',
        });
        const doneEvent = {
          type: 'node' as const,
          projectId,
          node: 'storyboard_approval' as const,
          state: 'done' as const,
          at: Date.now(),
        };
        eventsRepo.appendEvent(projectId, doneEvent);
        deps.getWindow()?.webContents.send(IPC_CHANNELS.WORKFLOW_EVENT, doneEvent);
        // Duyệt xong thì chạy tiếp ngay (giọng đọc → dựng → xuất), không cần bấm "Tiếp tục chạy".
        resumeAfterApproval(projectId);
        return { approval };
      },
    ),

    storyboardRequestChanges: wrapHandler(
      IPC_CHANNELS.STORYBOARD_REQUEST_CHANGES,
      GateRequestChangesInputSchema,
      logger,
      ({ projectId, version, comment }): { approval: Approval } => {
        const approval = approvalsRepo.record({
          projectId,
          gate: 'storyboard_approval',
          version,
          decision: 'changes_requested',
          comment,
        });
        const backEdge = {
          type: 'edge' as const,
          projectId,
          from: 'storyboard_approval' as const,
          to: 'storyboard' as const,
          active: true,
        };
        eventsRepo.appendEvent(projectId, backEdge);
        deps.getWindow()?.webContents.send(IPC_CHANNELS.WORKFLOW_EVENT, backEdge);
        launchAsync(projectId, () => orchestrator.retryNode(projectId, 'storyboard'));
        return { approval };
      },
    ),

    voicePreview: wrapHandler(
      IPC_CHANNELS.VOICE_PREVIEW,
      VoicePreviewInputSchema,
      logger,
      async (input): Promise<VoicePreviewResult> => {
        const settings = settingsRepo.get();
        const project = projectsRepo.getById(input.projectId);
        const lang = input.language ?? project?.language ?? 'vi';
        const providerId = input.provider ?? settings.voiceEngine;
        const voice =
          input.voice ||
          settings.voiceId ||
          (lang === 'vi' ? DEFAULT_VI_VOICE : DEFAULT_EN_VOICE);
        const normCtx = buildNormalizeContext(db, input.projectId, settings);

        const res = await ttsService.previewLine({
          text: input.text,
          tags: input.tags,
          lang,
          providerId,
          voice,
          rate: settings.voiceSpeed,
          englishMode: normCtx.englishMode,
          globalOverrides: normCtx.globalOverrides,
          projectOverrides: normCtx.projectOverrides,
          numberStyle: normCtx.numberStyle,
          signal: new AbortController().signal,
        });

        let playableAudio = res.audioPath;
        if (existsSync(res.audioPath)) {
          const mime = res.audioPath.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
          const b64 = readFileSync(res.audioPath).toString('base64');
          playableAudio = `data:${mime};base64,${b64}`;
        }

        return {
          audioPath: playableAudio,
          durationMs: res.durationMs,
          spokenText: res.spokenText,
          unresolved: res.unresolved.map((u) => ({ term: u.term, reason: u.kind })),
          provider: providerId,
        };
      },
    ),

    pronList: wrapHandler(
      IPC_CHANNELS.PRON_LIST,
      PronListInputSchema,
      logger,
      ({ projectId }): { entries: PronunciationOverrideEntry[] } => ({
        entries: pronRepo.list(projectId),
      }),
    ),

    pronUpsert: wrapHandler(
      IPC_CHANNELS.PRON_UPSERT,
      PronUpsertInputSchema,
      logger,
      (input): { entry: PronunciationOverrideEntry } => {
        const entry = pronRepo.upsert(input);
        if (input.scope === 'project' && input.projectId) {
          const scriptArt = artifactsRepo.getLatest<Script>(input.projectId, 'script');
          if (scriptArt) {
            const affected = findLinesAffectedByTerm(
              scriptArt.data.lines,
              entry.term,
              entry.caseSensitive,
            );
            if (affected.length > 0) {
              clipsRepo.invalidateMatchingLines({
                projectId: input.projectId,
                lineIds: affected,
              });
            }
          }
        } else {
          clipsRepo.invalidateMatchingLines({});
        }
        return { entry };
      },
    ),

    pronRemove: wrapHandler(
      IPC_CHANNELS.PRON_REMOVE,
      PronRemoveInputSchema,
      logger,
      ({ id }): { removed: boolean } => {
        const existing = pronRepo.getById(id);
        const removed = pronRepo.remove(id);
        if (removed && existing) {
          clipsRepo.invalidateMatchingLines({ projectId: existing.projectId });
        }
        return { removed };
      },
    ),

    eventsList: wrapHandler(
      IPC_CHANNELS.EVENTS_LIST,
      EventsListInputSchema,
      logger,
      ({ projectId, afterId }): { events: PersistedWorkflowEvent[] } => ({
        events: eventsRepo.listEvents(projectId, afterId ?? 0),
      }),
    ),
  };
}

export function registerPhase4Ipc(deps: Phase4IpcDeps): void {
  const h = createPhase4Handlers(deps);
  ipcMain.handle(IPC_CHANNELS.SECRET_SET, (_e, p) => h.secretSet(p));
  ipcMain.handle(IPC_CHANNELS.SECRET_HAS, (_e, p) => h.secretHas(p));
  ipcMain.handle(IPC_CHANNELS.SECRET_DELETE, (_e, p) => h.secretDelete(p));
  ipcMain.handle(IPC_CHANNELS.PIPELINE_START, (_e, p) => h.pipelineStart(p));
  ipcMain.handle(IPC_CHANNELS.PIPELINE_CANCEL, (_e, p) => h.pipelineCancel(p));
  ipcMain.handle(IPC_CHANNELS.PIPELINE_RESUME, (_e, p) => h.pipelineResume(p));
  ipcMain.handle(IPC_CHANNELS.PIPELINE_RETRY_NODE, (_e, p) => h.pipelineRetryNode(p));
  ipcMain.handle(IPC_CHANNELS.SCRIPT_GET, (_e, p) => h.scriptGet(p));
  ipcMain.handle(IPC_CHANNELS.SCRIPT_UPDATE, (_e, p) => h.scriptUpdate(p));
  ipcMain.handle(IPC_CHANNELS.SCRIPT_APPROVE, (_e, p) => h.scriptApprove(p));
  ipcMain.handle(IPC_CHANNELS.SCRIPT_REQUEST_CHANGES, (_e, p) => h.scriptRequestChanges(p));
  ipcMain.handle(IPC_CHANNELS.SCRIPT_SAVE_MANUAL, (_e, p) => h.scriptSaveManual(p));
  ipcMain.handle(IPC_CHANNELS.STORYBOARD_GET, (_e, p) => h.storyboardGet(p));
  ipcMain.handle(IPC_CHANNELS.STORYBOARD_UPDATE, (_e, p) => h.storyboardUpdate(p));
  ipcMain.handle(IPC_CHANNELS.STORYBOARD_APPROVE, (_e, p) => h.storyboardApprove(p));
  ipcMain.handle(IPC_CHANNELS.STORYBOARD_REQUEST_CHANGES, (_e, p) =>
    h.storyboardRequestChanges(p),
  );
  ipcMain.handle(IPC_CHANNELS.VOICE_PREVIEW, (_e, p) => h.voicePreview(p));
  ipcMain.handle(IPC_CHANNELS.PRON_LIST, (_e, p) => h.pronList(p));
  ipcMain.handle(IPC_CHANNELS.PRON_UPSERT, (_e, p) => h.pronUpsert(p));
  ipcMain.handle(IPC_CHANNELS.PRON_REMOVE, (_e, p) => h.pronRemove(p));
  ipcMain.handle(IPC_CHANNELS.EVENTS_LIST, (_e, p) => h.eventsList(p));
}

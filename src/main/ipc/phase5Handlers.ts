import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { ipcMain, shell, type BrowserWindow } from 'electron';
import type { Logger } from 'pino';
import type { ZodType, ZodTypeDef } from 'zod';
import { AppError, toIpcFailure, type IpcResult } from '../../shared/errors';
import {
  ArtifactsListInputSchema,
  E2eSimulateWorkflowInputSchema,
  IPC_CHANNELS,
  ProjectDuplicateInputSchema,
  ProjectExportInputSchema,
  RenderItemInputSchema,
  RenderListInputSchema,
  RenderOpenFolderInputSchema,
  type ArtifactSummary,
  type ProjectOpenResult,
  type ProjectSummary,
  type RenderRecordSummary,
} from '../../shared/ipc-contract';
import { WorkflowEventSchema } from '../../shared/workflow';
import { withTransaction } from '../db/client';
import { ApprovalsRepo } from '../db/repos/approvalsRepo';
import { ArtifactsRepo } from '../db/repos/artifactsRepo';
import { EventsRepo } from '../db/repos/eventsRepo';
import { IngestRepo } from '../db/repos/ingestRepo';
import { ProjectsRepo } from '../db/repos/projectsRepo';
import { PronunciationRepo } from '../db/repos/pronunciationRepo';
import { RendersRepo } from '../db/repos/rendersRepo';
import { SettingsRepo } from '../db/repos/settingsRepo';
import { resolveProjectPath } from '../util/paths';
import { createZipArchive, type ZipEntryInput } from '../util/zip';

export interface Phase5IpcDeps {
  db: DatabaseSync;
  logger: Logger;
  getWindow: () => BrowserWindow | null;
  openPathFn?: (targetPath: string) => Promise<boolean>;
}

function summarizeArtifact(art: {
  id: string;
  projectId: string;
  kind: ArtifactSummary['kind'];
  version: number;
  status: string | null;
  inputHash: string;
  producedBy: string | null;
  createdAt: number;
  data: unknown;
}): ArtifactSummary {
  let summary = '';
  const data = art.data as Record<string, unknown> | null;
  if (data && typeof data === 'object') {
    if (art.kind === 'brief' && typeof data.mainMessage === 'string') {
      summary = data.mainMessage;
    } else if (art.kind === 'script' && Array.isArray(data.lines)) {
      summary = `${data.lines.length} lines · ${String(data.estimatedSec ?? '')}s`;
    } else if (art.kind === 'storyboard' && Array.isArray(data.scenes)) {
      summary = `${data.scenes.length} scenes`;
    } else if (art.kind === 'review') {
      summary = `${String(data.target ?? '')} · passed=${String(data.passed ?? '')}`;
    } else if (art.kind === 'project_input' && typeof data.title === 'string') {
      summary = data.title;
    }
  }
  return {
    id: art.id,
    projectId: art.projectId,
    kind: art.kind,
    version: art.version,
    status: art.status,
    inputHash: art.inputHash,
    producedBy: art.producedBy,
    createdAt: art.createdAt,
    ...(summary ? { summary } : {}),
  };
}

function toRenderSummary(projectFolder: string, row: ReturnType<RendersRepo['listForProject']>[number]): RenderRecordSummary {
  const filePath = path.isAbsolute(row.relPath)
    ? row.relPath
    : path.join(projectFolder, row.relPath);
  return {
    ...row,
    filePath,
  };
}

export function hydrateProjectOpen(db: DatabaseSync, project: ProjectSummary): ProjectOpenResult {
  const eventsRepo = new EventsRepo(db);
  const approvalsRepo = new ApprovalsRepo(db);
  const rendersRepo = new RendersRepo(db);
  const artifactsRepo = new ArtifactsRepo(db);

  return {
    project,
    events: eventsRepo.listEvents(project.id),
    nodeRuns: eventsRepo.listNodeRuns(project.id),
    approvals: approvalsRepo.listForProject(project.id),
    renders: rendersRepo.listForProject(project.id).map((r) => toRenderSummary(project.folder, r)),
    artifacts: artifactsRepo.listAllForProject(project.id).map(summarizeArtifact),
  };
}

function collectFilesRecursive(dirPath: string, zipPrefix: string, out: ZipEntryInput[]): void {
  if (!existsSync(dirPath)) return;
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    const rel = `${zipPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      collectFilesRecursive(full, rel, out);
    } else if (entry.isFile()) {
      out.push({ name: rel, data: readFileSync(full) });
    }
  }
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
      logger.warn({ scope: 'ipc', channel, msg: 'invalid phase5 ipc payload' });
      return { ok: false, code: 'INTERNAL' };
    }
    try {
      const data = await fn(parsed.data);
      return { ok: true, data };
    } catch (err) {
      const appErr =
        err instanceof AppError ? err : new AppError('INTERNAL', undefined, err);
      logger.error({ scope: 'ipc', channel, code: appErr.code, msg: appErr.message });
      return toIpcFailure(appErr);
    }
  };
}

export function createPhase5Handlers(deps: Phase5IpcDeps) {
  const { db, logger } = deps;
  const projectsRepo = new ProjectsRepo(db);
  const settingsRepo = new SettingsRepo(db);
  const artifactsRepo = new ArtifactsRepo(db);
  const ingestRepo = new IngestRepo(db);
  const pronRepo = new PronunciationRepo(db);
  const rendersRepo = new RendersRepo(db);
  const eventsRepo = new EventsRepo(db);

  return {
    projectDuplicate: wrapHandler(
      IPC_CHANNELS.PROJECT_DUPLICATE,
      ProjectDuplicateInputSchema,
      logger,
      ({ projectId, newName }): { project: ProjectSummary } => {
        const src = projectsRepo.getById(projectId);
        if (!src) {
          throw new AppError('INPUT_EMPTY', { projectId });
        }
        const settings = settingsRepo.get();
        const dur =
          src.durationSec === 15 ||
          src.durationSec === 30 ||
          src.durationSec === 60 ||
          src.durationSec === 90 ||
          src.durationSec === 120 ||
          src.durationSec === 180
            ? src.durationSec
            : 30;
        const tone =
          src.tone === 'friendly' ||
          src.tone === 'professional' ||
          src.tone === 'energetic' ||
          src.tone === 'luxury' ||
          src.tone === 'playful'
            ? src.tone
            : 'friendly';

        const copy = projectsRepo.create(
          {
            name: newName ?? `${src.name} (Copy)`,
            language: src.language,
            formats: src.formats,
            durationSec: dur,
            tone,
            themeId: src.themeId,
          },
          settings.projectsDir,
        );

        for (const sub of ['input', 'assets']) {
          const srcSub = path.join(src.folder, sub);
          const dstSub = path.join(copy.folder, sub);
          if (existsSync(srcSub)) {
            cpSync(srcSub, dstSub, { recursive: true });
          }
        }

        // Copy project-scoped pronunciation overrides & latest project_input
        const overrides = pronRepo.list(src.id).filter((e) => e.scope === 'project');
        for (const o of overrides) {
          pronRepo.upsert({
            scope: 'project',
            projectId: copy.id,
            term: o.term,
            spoken: o.spoken,
            caseSensitive: o.caseSensitive,
            notes: o.notes ?? undefined,
          });
        }

        for (const asset of ingestRepo.listAssets(src.id)) {
          const migratedRel = asset.path.startsWith(src.folder)
            ? path.relative(src.folder, asset.path).replace(/\\/g, '/')
            : asset.path;
          const absPath = resolveProjectPath(copy.folder, migratedRel);
          const sha = existsSync(absPath)
            ? createHash('sha256').update(readFileSync(absPath)).digest('hex')
            : createHash('sha256').update(asset.id).digest('hex');
          ingestRepo.saveAsset({
            projectId: copy.id,
            asset: { ...asset, path: migratedRel },
            sha256: sha,
          });
        }

        const srcInput = artifactsRepo.getLatest<Record<string, unknown>>(src.id, 'project_input');
        if (srcInput) {
          artifactsRepo.saveNext({
            projectId: copy.id,
            kind: 'project_input',
            data: { ...srcInput.data, projectId: copy.id },
            status: 'ready',
            inputHash: srcInput.inputHash,
            producedBy: 'duplicate',
          });
        }

        return { project: copy };
      },
    ),

    projectExport: wrapHandler(
      IPC_CHANNELS.PROJECT_EXPORT,
      ProjectExportInputSchema,
      logger,
      ({ projectId, includeVideos = false, outPath }): { zipPath: string; sizeBytes: number } => {
        const project = projectsRepo.getById(projectId);
        if (!project) {
          throw new AppError('INPUT_EMPTY', { projectId });
        }

        const entries: ZipEntryInput[] = [];
        const projJsonPath = path.join(project.folder, 'project.json');
        if (existsSync(projJsonPath)) {
          entries.push({ name: 'project.json', data: readFileSync(projJsonPath) });
        } else {
          entries.push({
            name: 'project.json',
            data: Buffer.from(JSON.stringify(project, null, 2), 'utf8'),
          });
        }

        const allArtifacts = artifactsRepo.listAllForProject(projectId);
        for (const art of allArtifacts) {
          entries.push({
            name: `artifacts/${art.kind}-v${art.version}.json`,
            data: Buffer.from(JSON.stringify(art, null, 2), 'utf8'),
          });
        }

        const projectPron = pronRepo.list(projectId).filter((e) => e.scope === 'project');
        entries.push({
          name: 'pronunciation-overrides.json',
          data: Buffer.from(JSON.stringify(projectPron, null, 2), 'utf8'),
        });

        collectFilesRecursive(path.join(project.folder, 'input'), 'input', entries);
        collectFilesRecursive(path.join(project.folder, 'assets'), 'assets', entries);
        if (includeVideos) {
          collectFilesRecursive(path.join(project.folder, 'renders'), 'renders', entries);
        }

        const exportDir = path.join(project.folder, 'export');
        mkdirSync(exportDir, { recursive: true });
        const zipPath = outPath || path.join(exportDir, `${project.slug}.promostudio.zip`);
        const sizeBytes = createZipArchive(entries, zipPath);
        return { zipPath, sizeBytes };
      },
    ),

    renderList: wrapHandler(
      IPC_CHANNELS.RENDER_LIST,
      RenderListInputSchema,
      logger,
      ({ projectId }): { renders: RenderRecordSummary[] } => {
        const project = projectsRepo.getById(projectId);
        if (!project) {
          throw new AppError('INPUT_EMPTY', { projectId });
        }
        return {
          renders: rendersRepo
            .listForProject(projectId)
            .map((r) => toRenderSummary(project.folder, r)),
        };
      },
    ),

    renderOpenFolder: wrapHandler(
      IPC_CHANNELS.RENDER_OPEN_FOLDER,
      RenderOpenFolderInputSchema,
      logger,
      async ({ projectId }): Promise<{ opened: boolean; folder: string }> => {
        const project = projectsRepo.getById(projectId);
        if (!project) {
          throw new AppError('INPUT_EMPTY', { projectId });
        }
        const rendersDir = path.join(project.folder, 'renders');
        const target = existsSync(rendersDir) ? rendersDir : project.folder;
        if (deps.openPathFn) {
          const opened = await deps.openPathFn(target);
          return { opened, folder: target };
        }
        const errText = await shell.openPath(target);
        return { opened: errText === '', folder: target };
      },
    ),

    renderMarkSeen: wrapHandler(
      IPC_CHANNELS.RENDER_MARK_SEEN,
      RenderItemInputSchema,
      logger,
      ({ projectId, renderId }): { seen: true } => {
        const render = rendersRepo.getById(renderId);
        if (!render || render.projectId !== projectId) {
          throw new AppError('INPUT_EMPTY', { renderId });
        }
        rendersRepo.markSeen(renderId);
        return { seen: true };
      },
    ),

    renderDelete: wrapHandler(
      IPC_CHANNELS.RENDER_DELETE,
      RenderItemInputSchema,
      logger,
      ({ projectId, renderId }): { deleted: true } => {
        const project = projectsRepo.getById(projectId);
        const render = rendersRepo.getById(renderId);
        if (!project || !render || render.projectId !== projectId) {
          throw new AppError('INPUT_EMPTY', { renderId });
        }
        const filePath = toRenderSummary(project.folder, render).filePath;
        // Chỉ xoá file nằm trong thư mục dự án (không bao giờ xoá file bên ngoài).
        const rel = path.relative(path.resolve(project.folder), path.resolve(filePath));
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel) && existsSync(filePath)) {
          rmSync(filePath, { force: true });
        }
        rendersRepo.deleteById(renderId);
        logger.info({ scope: 'render', projectId, renderId, msg: 'render deleted by user' });
        return { deleted: true };
      },
    ),

    artifactsList: wrapHandler(
      IPC_CHANNELS.ARTIFACTS_LIST,
      ArtifactsListInputSchema,
      logger,
      ({ projectId }): { artifacts: ArtifactSummary[] } => ({
        artifacts: artifactsRepo.listAllForProject(projectId).map(summarizeArtifact),
      }),
    ),

    e2eSimulateWorkflow: wrapHandler(
      IPC_CHANNELS.E2E_SIMULATE_WORKFLOW,
      E2eSimulateWorkflowInputSchema,
      logger,
      (input): { emitted: number } => {
        if (process.env.PROMO_STUDIO_E2E !== '1') {
          throw new AppError('INTERNAL', { reason: 'E2E simulation hook disabled' });
        }

        if (input.resetExisting) {
          withTransaction(db, () => {
            db.prepare('DELETE FROM events WHERE project_id = ?').run(input.projectId);
            db.prepare('DELETE FROM node_runs WHERE project_id = ?').run(input.projectId);
          });
        }

        if (input.nodeRuns) {
          for (const nr of input.nodeRuns) {
            const existingCount = eventsRepo.countAttempts(input.projectId, nr.node);
            if (existingCount < nr.attempt) {
              const runId = eventsRepo.startNodeRun({
                projectId: input.projectId,
                node: nr.node,
                attempt: nr.attempt,
              });
              if (nr.state !== 'running') {
                eventsRepo.finishNodeRun({
                  id: runId,
                  state: nr.state,
                  errorCode: nr.errorCode as AppError['code'] | undefined,
                });
              }
            }
          }
        }

        if (input.projectStatus !== undefined || input.currentNode !== undefined) {
          const proj = projectsRepo.getById(input.projectId);
          if (proj) {
            projectsRepo.updateState(
              input.projectId,
              input.projectStatus ?? proj.status,
              input.currentNode === undefined ? proj.currentNode : input.currentNode,
            );
          }
        }

        let emitted = 0;
        const win = deps.getWindow();
        for (const rawEv of input.events) {
          const ev = WorkflowEventSchema.parse(rawEv);
          eventsRepo.appendEvent(input.projectId, ev);
          win?.webContents.send(IPC_CHANNELS.WORKFLOW_EVENT, ev);
          emitted += 1;
        }
        return { emitted };
      },
    ),
  };
}

export function registerPhase5Ipc(deps: Phase5IpcDeps): void {
  const h = createPhase5Handlers(deps);
  ipcMain.handle(IPC_CHANNELS.PROJECT_DUPLICATE, (_e, p) => h.projectDuplicate(p));
  ipcMain.handle(IPC_CHANNELS.PROJECT_EXPORT, (_e, p) => h.projectExport(p));
  ipcMain.handle(IPC_CHANNELS.RENDER_LIST, (_e, p) => h.renderList(p));
  ipcMain.handle(IPC_CHANNELS.RENDER_OPEN_FOLDER, (_e, p) => h.renderOpenFolder(p));
  ipcMain.handle(IPC_CHANNELS.RENDER_MARK_SEEN, (_e, p) => h.renderMarkSeen(p));
  ipcMain.handle(IPC_CHANNELS.RENDER_DELETE, (_e, p) => h.renderDelete(p));
  ipcMain.handle(IPC_CHANNELS.ARTIFACTS_LIST, (_e, p) => h.artifactsList(p));
  ipcMain.handle(IPC_CHANNELS.E2E_SIMULATE_WORKFLOW, (_e, p) => h.e2eSimulateWorkflow(p));
}

export function ensureSampleZipReadableStat(zipPath: string): number {
  return statSync(zipPath).size;
}

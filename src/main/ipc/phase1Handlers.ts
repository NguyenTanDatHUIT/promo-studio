import type { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { app, dialog, ipcMain, shell, systemPreferences, type BrowserWindow } from 'electron';
import type { Logger } from 'pino';
import { z, type ZodType, type ZodTypeDef } from 'zod';
import { AppError, toIpcFailure, type ErrorCode, type IpcResult } from '../../shared/errors';
import {
  AppSettingsPatchSchema,
  CliListModelsInputSchema,
  CliTestInputSchema,
  IPC_CHANNELS,
  ProjectCreateInputSchema,
  ProjectUpdateInputSchema,
  type CliDetectEntry,
} from '../../shared/ipc-contract';
import type { ProjectsRepo } from '../db/repos/projectsRepo';
import type { SettingsRepo } from '../db/repos/settingsRepo';
import {
  CLI_PRESET_MODELS,
  configureOpenAiCompatRuntime,
  detectClis,
  fetchOpenAiCompatModels,
  LlmCliError,
  testCliConnection,
} from '../llm';
import { runEnvironmentCheck } from '../util/envCheck';
import type { AppLogLevel } from '../util/log';
import type { SecretStore } from '../util/safeStorage';
import { hydrateProjectOpen } from './phase5Handlers';

export interface Phase1IpcDeps {
  db?: DatabaseSync;
  settingsRepo: SettingsRepo;
  projectsRepo: ProjectsRepo;
  secretStore?: SecretStore;
  logger: Logger;
  setLogLevel: (lvl: AppLogLevel) => void;
  getWindow: () => BrowserWindow | null;
  detectClisFn?: typeof detectClis;
  testCliConnectionFn?: typeof testCliConnection;
  runEnvCheckFn?: typeof runEnvironmentCheck;
  getAppInfoFn?: () => {
    version: string;
    electronVersion: string;
    nodeVersion: string;
    systemLocale: string;
    systemReducedMotion: boolean;
  };
  pickFolderFn?: (defaultPath?: string) => Promise<string | null>;
  openPathFn?: (targetPath: string) => Promise<boolean>;
}

const EmptySchema = z.object({}).optional();
const DetectInputSchema = z.object({ refresh: z.boolean().optional() }).optional();
const ProjectListInputSchema = z.object({ includeDeleted: z.boolean().optional() }).optional();
const ProjectOpenInputSchema = z.object({ projectId: z.string().min(1) });
const ProjectDeleteInputSchema = z.object({ projectId: z.string().min(1), hard: z.boolean().optional() });
const PickFolderInputSchema = z.object({ defaultPath: z.string().optional() }).optional();
const OpenPathInputSchema = z.object({ targetPath: z.string().min(1) });

function mapError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof LlmCliError) {
    return new AppError(err.code as ErrorCode, err.params, err);
  }
  return new AppError('INTERNAL', undefined, err);
}

function wrapTypedHandler<TOutSchema, TRes>(
  channel: string,
  schema: ZodType<TOutSchema, ZodTypeDef, unknown>,
  logger: Logger,
  fn: (input: TOutSchema) => Promise<TRes> | TRes,
): (rawPayload: unknown) => Promise<IpcResult<TRes>> {
  return async (rawPayload: unknown): Promise<IpcResult<TRes>> => {
    const startedAt = Date.now();
    const parsed = schema.safeParse(rawPayload ?? {});
    if (!parsed.success) {
      logger.warn({ scope: 'ipc', channel, msg: 'invalid ipc payload' });
      return { ok: false, code: 'INTERNAL' };
    }
    try {
      const data = await fn(parsed.data);
      return { ok: true, data };
    } catch (err) {
      const appErr = mapError(err);
      logger.error({
        scope: 'ipc',
        channel,
        code: appErr.code,
        durationMs: Date.now() - startedAt,
        msg: appErr.message,
      });
      return toIpcFailure(appErr);
    }
  };
}

function readBundledLicenseFiles(): { text: string; attribution: string } {
  const candidates = [process.resourcesPath, process.cwd()].filter(Boolean);

  let text = '';
  let attribution = '';
  for (const base of candidates) {
    const licPath = path.join(base, 'THIRD_PARTY_LICENSES');
    if (!text && existsSync(licPath)) {
      text = readFileSync(licPath, 'utf8');
    }
    const attrPath = path.join(base, 'ATTRIBUTION.md');
    const attrDevPath = path.join(base, 'assets', 'ATTRIBUTION.md');
    if (!attribution && existsSync(attrPath)) {
      attribution = readFileSync(attrPath, 'utf8');
    } else if (!attribution && existsSync(attrDevPath)) {
      attribution = readFileSync(attrDevPath, 'utf8');
    }
  }
  return { text, attribution };
}

export function createPhase1Handlers(deps: Phase1IpcDeps): Record<string, (rawPayload: unknown) => Promise<IpcResult<unknown>>> {
  const {
    settingsRepo,
    projectsRepo,
    secretStore,
    logger,
    setLogLevel,
    getWindow,
    detectClisFn = detectClis,
    testCliConnectionFn = testCliConnection,
    runEnvCheckFn = runEnvironmentCheck,
  } = deps;

  configureOpenAiCompatRuntime({
    getConfig: () => settingsRepo.get().openAiCompat,
    getApiKey: () => secretStore?.getSecret('openai_compat') ?? null,
  });

  return {
    [IPC_CHANNELS.APP_INFO]: wrapTypedHandler(IPC_CHANNELS.APP_INFO, EmptySchema, logger, () =>
      deps.getAppInfoFn
        ? deps.getAppInfoFn()
        : {
            version: app.getVersion(),
            electronVersion: process.versions.electron,
            nodeVersion: process.versions.node,
            systemLocale: app.getLocale(),
            systemReducedMotion: systemPreferences.getAnimationSettings().prefersReducedMotion,
          },
    ),

    [IPC_CHANNELS.SETTINGS_GET]: wrapTypedHandler(IPC_CHANNELS.SETTINGS_GET, EmptySchema, logger, () =>
      settingsRepo.get(),
    ),

    [IPC_CHANNELS.SETTINGS_SET]: wrapTypedHandler(
      IPC_CHANNELS.SETTINGS_SET,
      AppSettingsPatchSchema,
      logger,
      (patch) => {
        const next = settingsRepo.set(patch);
        setLogLevel(next.logLevel);
        return next;
      },
    ),

    [IPC_CHANNELS.CLI_DETECT]: wrapTypedHandler(
      IPC_CHANNELS.CLI_DETECT,
      DetectInputSchema,
      logger,
      async (opts) => {
        const settings = settingsRepo.get();
        const detected = await detectClisFn({
          forceRefresh: Boolean(opts?.refresh),
          customPaths: settings.cliCustomPaths,
        });
        const clis: CliDetectEntry[] = detected.map((d) => ({
          id: d.id,
          found: d.found,
          path: d.path,
          version: d.version,
          loggedIn: d.loggedIn,
          supportsImages: d.supportsImages,
        }));
        return { clis };
      },
    ),

    [IPC_CHANNELS.CLI_TEST]: wrapTypedHandler(
      IPC_CHANNELS.CLI_TEST,
      CliTestInputSchema,
      logger,
      async (input) => {
        const settings = settingsRepo.get();
        const customPath =
          input.path ??
          (input.cliId !== 'openai_compat' ? settings.cliCustomPaths[input.cliId] : undefined);
        const model =
          input.model?.trim() || settings.defaultModels?.[input.cliId]?.trim() || undefined;
        return await testCliConnectionFn({
          cliId: input.cliId,
          customPath,
          model,
          timeoutSec: 30,
        });
      },
    ),

    [IPC_CHANNELS.CLI_LIST_MODELS]: wrapTypedHandler(
      IPC_CHANNELS.CLI_LIST_MODELS,
      CliListModelsInputSchema,
      logger,
      async (input) => {
        const settings = settingsRepo.get();
        if (input.cliId === 'openai_compat') {
          const baseUrl = input.baseUrl?.trim() || settings.openAiCompat.baseUrl;
          const apiKey = secretStore?.getSecret('openai_compat') ?? null;
          const presetOverride = input.baseUrl?.trim() ? undefined : settings.openAiCompat.preset;
          const res = await fetchOpenAiCompatModels(baseUrl, apiKey, presetOverride);
          return {
            cliId: 'openai_compat' as const,
            models: res.models,
            source: res.source,
          };
        }
        return {
          cliId: input.cliId,
          models: [...CLI_PRESET_MODELS[input.cliId]],
          source: 'preset' as const,
        };
      },
    ),

    [IPC_CHANNELS.ENV_CHECK]: wrapTypedHandler(IPC_CHANNELS.ENV_CHECK, EmptySchema, logger, async () => {
      const settings = settingsRepo.get();
      const report = await runEnvCheckFn({
        projectsDir: settings.projectsDir,
        voiceEngine: settings.voiceEngine,
        customCliPaths: settings.cliCustomPaths,
      });
      settingsRepo.set({ lastEnvCheckAt: report.checkedAt });
      return report;
    }),

    [IPC_CHANNELS.PROJECT_LIST]: wrapTypedHandler(
      IPC_CHANNELS.PROJECT_LIST,
      ProjectListInputSchema,
      logger,
      (opts) => ({
        projects: projectsRepo.list(Boolean(opts?.includeDeleted)),
      }),
    ),

    [IPC_CHANNELS.PROJECT_CREATE]: wrapTypedHandler(
      IPC_CHANNELS.PROJECT_CREATE,
      ProjectCreateInputSchema,
      logger,
      (input) => {
        const settings = settingsRepo.get();
        const project = projectsRepo.create(input, settings.projectsDir);
        return { project };
      },
    ),

    [IPC_CHANNELS.PROJECT_UPDATE]: wrapTypedHandler(
      IPC_CHANNELS.PROJECT_UPDATE,
      ProjectUpdateInputSchema,
      logger,
      (input) => {
        const { projectId, ...fields } = input;
        const project = projectsRepo.updateDetails(projectId, fields);
        return { project };
      },
    ),

    [IPC_CHANNELS.PROJECT_OPEN]: wrapTypedHandler(
      IPC_CHANNELS.PROJECT_OPEN,
      ProjectOpenInputSchema,
      logger,
      (input) => {
        const project = projectsRepo.getById(input.projectId);
        if (!project) {
          throw new AppError('INPUT_EMPTY', { projectId: input.projectId });
        }
        if (deps.db) {
          return hydrateProjectOpen(deps.db, project);
        }
        return {
          project,
          events: [],
          nodeRuns: [],
          approvals: [],
          renders: [],
          artifacts: [],
        };
      },
    ),

    [IPC_CHANNELS.PROJECT_DELETE]: wrapTypedHandler(
      IPC_CHANNELS.PROJECT_DELETE,
      ProjectDeleteInputSchema,
      logger,
      (input) => ({
        deleted: projectsRepo.delete(input.projectId, Boolean(input.hard)),
      }),
    ),

    [IPC_CHANNELS.LICENSE_LIST]: wrapTypedHandler(IPC_CHANNELS.LICENSE_LIST, EmptySchema, logger, () =>
      readBundledLicenseFiles(),
    ),

    [IPC_CHANNELS.DIALOG_PICK_FOLDER]: wrapTypedHandler(
      IPC_CHANNELS.DIALOG_PICK_FOLDER,
      PickFolderInputSchema,
      logger,
      async (opts) => {
        if (deps.pickFolderFn) {
          return { path: await deps.pickFolderFn(opts?.defaultPath) };
        }
        const win = getWindow();
        const result = win
          ? await dialog.showOpenDialog(win, {
              defaultPath: opts?.defaultPath,
              properties: ['openDirectory', 'createDirectory'],
            })
          : await dialog.showOpenDialog({
              defaultPath: opts?.defaultPath,
              properties: ['openDirectory', 'createDirectory'],
            });
        return { path: result.canceled ? null : (result.filePaths[0] ?? null) };
      },
    ),

    [IPC_CHANNELS.SHELL_OPEN_PATH]: wrapTypedHandler(
      IPC_CHANNELS.SHELL_OPEN_PATH,
      OpenPathInputSchema,
      logger,
      async (input) => {
        if (deps.openPathFn) {
          return { opened: await deps.openPathFn(input.targetPath) };
        }
        const errText = await shell.openPath(input.targetPath);
        return { opened: errText === '' };
      },
    ),
  };
}

export function registerPhase1Ipc(deps: Phase1IpcDeps): void {
  const handlers = createPhase1Handlers(deps);
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_event, rawPayload: unknown) => handler(rawPayload));
  }
}

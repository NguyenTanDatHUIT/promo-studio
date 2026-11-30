import type { DatabaseSync } from 'node:sqlite';
import { ipcMain, type BrowserWindow } from 'electron';
import type { Logger } from 'pino';
import type { ZodType, ZodTypeDef } from 'zod';
import { AppError, toIpcFailure, type IpcResult } from '../../shared/errors';
import {
  DiagnosticsExportInputSchema,
  DiagnosticsPreviewInputSchema,
  IPC_CHANNELS,
  type DiagnosticItemId,
  type DiagnosticPreviewItem,
  type LicenseHooksInfo,
} from '../../shared/ipc-contract';
import { z } from 'zod';
import { SettingsRepo } from '../db/repos/settingsRepo';
import { exportDiagnosticsBundle, previewDiagnostics } from '../util/diagnostics';
import { getLicenseHooksInfo } from '../util/licenseHooks';

export interface Phase6IpcDeps {
  db: DatabaseSync;
  logsDir: string;
  diagnosticsOutDir: string;
  appVersion: string;
  logger: Logger;
  getWindow: () => BrowserWindow | null;
}

const EmptySchema = z.object({}).optional();

function wrapHandler<TOut, TRes>(
  channel: string,
  schema: ZodType<TOut, ZodTypeDef, unknown>,
  logger: Logger,
  fn: (input: TOut) => Promise<TRes> | TRes,
): (rawPayload: unknown) => Promise<IpcResult<TRes>> {
  return async (rawPayload: unknown): Promise<IpcResult<TRes>> => {
    const parsed = schema.safeParse(rawPayload ?? {});
    if (!parsed.success) {
      logger.warn({ scope: 'ipc', channel, msg: 'invalid phase6 ipc payload' });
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

export function createPhase6Handlers(deps: Phase6IpcDeps) {
  const { db, logsDir, diagnosticsOutDir, appVersion, logger } = deps;
  const settingsRepo = new SettingsRepo(db);

  return {
    licenseHooksInfo: wrapHandler(
      IPC_CHANNELS.LICENSE_HOOKS_INFO,
      EmptySchema,
      logger,
      (): LicenseHooksInfo => getLicenseHooksInfo(appVersion),
    ),

    diagnosticsPreview: wrapHandler(
      IPC_CHANNELS.DIAGNOSTICS_PREVIEW,
      DiagnosticsPreviewInputSchema,
      logger,
      async ({ projectId }): Promise<{ items: DiagnosticPreviewItem[] }> => {
        const items = await previewDiagnostics({
          db,
          logsDir,
          projectId,
          settings: settingsRepo.get(),
          appVersion,
        });
        return { items };
      },
    ),

    diagnosticsExport: wrapHandler(
      IPC_CHANNELS.DIAGNOSTICS_EXPORT,
      DiagnosticsExportInputSchema,
      logger,
      async ({
        projectId,
        includeItems,
        outPath,
      }): Promise<{ zipPath: string; sizeBytes: number; includedItems: DiagnosticItemId[] }> => {
        return await exportDiagnosticsBundle({
          db,
          logsDir,
          outDir: diagnosticsOutDir,
          projectId,
          includeItems,
          outPath,
          settings: settingsRepo.get(),
          appVersion,
        });
      },
    ),
  };
}

export function registerPhase6Ipc(deps: Phase6IpcDeps): void {
  const h = createPhase6Handlers(deps);
  ipcMain.handle(IPC_CHANNELS.LICENSE_HOOKS_INFO, (_e, p) => h.licenseHooksInfo(p));
  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_PREVIEW, (_e, p) => h.diagnosticsPreview(p));
  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_EXPORT, (_e, p) => h.diagnosticsExport(p));
}

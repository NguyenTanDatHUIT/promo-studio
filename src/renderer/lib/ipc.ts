import type { ErrorCode, ErrorParams, IpcFailure, IpcResult } from '@shared/errors';
import type {
  AppInfo,
  AppSettings,
  AppSettingsPatch,
  CliDetectEntry,
  CliTestInput,
  CliTestResult,
  EnvCheckReport,
  ProjectSummary,
} from '@shared/ipc-contract';

function missingBridgeFailure<T>(): IpcResult<T> {
  return { ok: false, code: 'INTERNAL' };
}

export interface UiErrorInfo {
  code: ErrorCode;
  params?: ErrorParams;
}

export function extractFailure(res: IpcFailure): UiErrorInfo {
  return {
    code: res.code,
    ...(res.params ? { params: res.params } : {}),
  };
}

export const ipc = {
  getAppInfo: (): Promise<IpcResult<AppInfo>> =>
    window.promoStudio ? window.promoStudio.getAppInfo() : Promise.resolve(missingBridgeFailure()),

  getSettings: (): Promise<IpcResult<AppSettings>> =>
    window.promoStudio ? window.promoStudio.getSettings() : Promise.resolve(missingBridgeFailure()),

  setSettings: (patch: AppSettingsPatch): Promise<IpcResult<AppSettings>> =>
    window.promoStudio
      ? window.promoStudio.setSettings(patch)
      : Promise.resolve(missingBridgeFailure()),

  detectClis: (refresh = false): Promise<IpcResult<{ clis: CliDetectEntry[] }>> =>
    window.promoStudio
      ? window.promoStudio.detectClis({ refresh })
      : Promise.resolve(missingBridgeFailure()),

  testCli: (input: CliTestInput): Promise<IpcResult<CliTestResult>> =>
    window.promoStudio ? window.promoStudio.testCli(input) : Promise.resolve(missingBridgeFailure()),

  checkEnv: (): Promise<IpcResult<EnvCheckReport>> =>
    window.promoStudio ? window.promoStudio.checkEnv() : Promise.resolve(missingBridgeFailure()),

  listProjects: (): Promise<IpcResult<{ projects: ProjectSummary[] }>> =>
    window.promoStudio
      ? window.promoStudio.listProjects()
      : Promise.resolve(missingBridgeFailure()),

  listLicenses: (): Promise<IpcResult<{ text: string; attribution: string }>> =>
    window.promoStudio
      ? window.promoStudio.listLicenses()
      : Promise.resolve(missingBridgeFailure()),

  pickFolder: (defaultPath?: string): Promise<IpcResult<{ path: string | null }>> =>
    window.promoStudio
      ? window.promoStudio.pickFolder(defaultPath)
      : Promise.resolve(missingBridgeFailure()),

  openPath: (targetPath: string): Promise<IpcResult<{ opened: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.openPath(targetPath)
      : Promise.resolve(missingBridgeFailure()),
};

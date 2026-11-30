import type { ErrorCode, ErrorParams, IpcFailure, IpcResult } from '@shared/errors';
import type {
  AppInfo,
  AppSettings,
  AppSettingsPatch,
  CliDetectEntry,
  CliTestInput,
  CliTestResult,
  EnvCheckReport,
  IngestedSourceSummary,
  InputAddBrief,
  InputAddDoc,
  InputAddImage,
  InputAddUrl,
  InputBuildProjectInput,
  InputBuildProjectInputResult,
  InputExtractBrandKit,
  InputExtractBrandKitResult,
  InputRemoveBg,
  InputRemoveBgResult,
  PickFilesInput,
  ProjectCreateInput,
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

  listProjects: (includeDeleted = false): Promise<IpcResult<{ projects: ProjectSummary[] }>> =>
    window.promoStudio
      ? window.promoStudio.listProjects({ includeDeleted })
      : Promise.resolve(missingBridgeFailure()),

  createProject: (input: ProjectCreateInput): Promise<IpcResult<{ project: ProjectSummary }>> =>
    window.promoStudio
      ? window.promoStudio.createProject(input)
      : Promise.resolve(missingBridgeFailure()),

  openProject: (projectId: string): Promise<IpcResult<{ project: ProjectSummary }>> =>
    window.promoStudio
      ? window.promoStudio.openProject(projectId)
      : Promise.resolve(missingBridgeFailure()),

  deleteProject: (projectId: string, hard = false): Promise<IpcResult<{ deleted: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.deleteProject(projectId, hard)
      : Promise.resolve(missingBridgeFailure()),

  addBrief: (input: InputAddBrief): Promise<IpcResult<IngestedSourceSummary>> =>
    window.promoStudio
      ? window.promoStudio.addBrief(input)
      : Promise.resolve(missingBridgeFailure()),

  addImage: (input: InputAddImage): Promise<IpcResult<IngestedSourceSummary>> =>
    window.promoStudio
      ? window.promoStudio.addImage(input)
      : Promise.resolve(missingBridgeFailure()),

  addUrl: (input: InputAddUrl): Promise<IpcResult<IngestedSourceSummary>> =>
    window.promoStudio
      ? window.promoStudio.addUrl(input)
      : Promise.resolve(missingBridgeFailure()),

  addDoc: (input: InputAddDoc): Promise<IpcResult<IngestedSourceSummary>> =>
    window.promoStudio
      ? window.promoStudio.addDoc(input)
      : Promise.resolve(missingBridgeFailure()),

  removeBg: (input: InputRemoveBg): Promise<IpcResult<InputRemoveBgResult>> =>
    window.promoStudio
      ? window.promoStudio.removeBg(input)
      : Promise.resolve(missingBridgeFailure()),

  extractBrandKit: (
    input: InputExtractBrandKit,
  ): Promise<IpcResult<InputExtractBrandKitResult>> =>
    window.promoStudio
      ? window.promoStudio.extractBrandKit(input)
      : Promise.resolve(missingBridgeFailure()),

  buildProjectInput: (
    input: InputBuildProjectInput,
  ): Promise<IpcResult<InputBuildProjectInputResult>> =>
    window.promoStudio
      ? window.promoStudio.buildProjectInput(input)
      : Promise.resolve(missingBridgeFailure()),

  listLicenses: (): Promise<IpcResult<{ text: string; attribution: string }>> =>
    window.promoStudio
      ? window.promoStudio.listLicenses()
      : Promise.resolve(missingBridgeFailure()),

  pickFolder: (defaultPath?: string): Promise<IpcResult<{ path: string | null }>> =>
    window.promoStudio
      ? window.promoStudio.pickFolder(defaultPath)
      : Promise.resolve(missingBridgeFailure()),

  pickFiles: (opts?: PickFilesInput): Promise<IpcResult<{ filePaths: string[] }>> =>
    window.promoStudio
      ? window.promoStudio.pickFiles(opts)
      : Promise.resolve(missingBridgeFailure()),

  openPath: (targetPath: string): Promise<IpcResult<{ opened: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.openPath(targetPath)
      : Promise.resolve(missingBridgeFailure()),
};

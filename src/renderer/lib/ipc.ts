import type { ErrorCode, ErrorParams, IpcFailure, IpcResult } from '@shared/errors';
import type {
  AppInfo,
  AppSettings,
  AppSettingsPatch,
  ArtifactSummary,
  CliDetectEntry,
  CliListModelsInput,
  CliListModelsResult,
  CliTestInput,
  CliTestResult,
  DiagnosticItemId,
  DiagnosticPreviewItem,
  E2eSimulateWorkflowInput,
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
  InputRemove,
  InputListResult,
  ProjectUpdateInput,
  InputRemoveBgResult,
  LicenseHooksInfo,
  PersistedWorkflowEvent,
  PickFilesInput,
  ProjectCreateInput,
  ProjectOpenResult,
  ProjectSummary,
  PronunciationOverrideEntry,
  PronUpsertInput,
  RenderRecordSummary,
  ScriptGetResult,
  ScriptMutateResult,
  ScriptUpdateInput,
  SecretKeyId,
  StoryboardGetResult,
  StoryboardUpdateResult,
  VoicePreviewInput,
  VoicePreviewResult,
} from '@shared/ipc-contract';
import type { NodeId } from '@shared/schemas/common';
import type { Approval } from '@shared/schemas/review';
import type { Script, Storyboard } from '@shared/schemas/script-storyboard';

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

  setSecret: (key: SecretKeyId, value: string): Promise<IpcResult<{ saved: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.setSecret(key, value)
      : Promise.resolve(missingBridgeFailure()),

  hasSecret: (key: SecretKeyId): Promise<IpcResult<{ exists: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.hasSecret(key)
      : Promise.resolve(missingBridgeFailure()),

  deleteSecret: (key: SecretKeyId): Promise<IpcResult<{ deleted: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.deleteSecret(key)
      : Promise.resolve(missingBridgeFailure()),

  detectClis: (refresh = false): Promise<IpcResult<{ clis: CliDetectEntry[] }>> =>
    window.promoStudio
      ? window.promoStudio.detectClis({ refresh })
      : Promise.resolve(missingBridgeFailure()),

  testCli: (input: CliTestInput): Promise<IpcResult<CliTestResult>> =>
    window.promoStudio ? window.promoStudio.testCli(input) : Promise.resolve(missingBridgeFailure()),

  listCliModels: (input: CliListModelsInput): Promise<IpcResult<CliListModelsResult>> =>
    window.promoStudio
      ? window.promoStudio.listCliModels(input)
      : Promise.resolve(missingBridgeFailure()),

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

  openProject: (projectId: string): Promise<IpcResult<ProjectOpenResult>> =>
    window.promoStudio
      ? window.promoStudio.openProject(projectId)
      : Promise.resolve(missingBridgeFailure()),

  deleteProject: (projectId: string, hard = false): Promise<IpcResult<{ deleted: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.deleteProject(projectId, hard)
      : Promise.resolve(missingBridgeFailure()),

  duplicateProject: (
    projectId: string,
    newName?: string,
  ): Promise<IpcResult<{ project: ProjectSummary }>> =>
    window.promoStudio
      ? window.promoStudio.duplicateProject(projectId, newName)
      : Promise.resolve(missingBridgeFailure()),

  exportProject: (
    projectId: string,
    opts?: { includeVideos?: boolean; outPath?: string },
  ): Promise<IpcResult<{ zipPath: string; sizeBytes: number }>> =>
    window.promoStudio
      ? window.promoStudio.exportProject(projectId, opts)
      : Promise.resolve(missingBridgeFailure()),

  listRenders: (projectId: string): Promise<IpcResult<{ renders: RenderRecordSummary[] }>> =>
    window.promoStudio
      ? window.promoStudio.listRenders(projectId)
      : Promise.resolve(missingBridgeFailure()),

  openRenderFolder: (
    projectId: string,
  ): Promise<IpcResult<{ opened: boolean; folder: string }>> =>
    window.promoStudio
      ? window.promoStudio.openRenderFolder(projectId)
      : Promise.resolve(missingBridgeFailure()),

  markRenderSeen: (projectId: string, renderId: string): Promise<IpcResult<{ seen: true }>> =>
    window.promoStudio
      ? window.promoStudio.markRenderSeen({ projectId, renderId })
      : Promise.resolve(missingBridgeFailure()),

  deleteRender: (projectId: string, renderId: string): Promise<IpcResult<{ deleted: true }>> =>
    window.promoStudio
      ? window.promoStudio.deleteRender({ projectId, renderId })
      : Promise.resolve(missingBridgeFailure()),

  listArtifacts: (projectId: string): Promise<IpcResult<{ artifacts: ArtifactSummary[] }>> =>
    window.promoStudio
      ? window.promoStudio.listArtifacts(projectId)
      : Promise.resolve(missingBridgeFailure()),

  simulateWorkflowE2e: (
    input: E2eSimulateWorkflowInput,
  ): Promise<IpcResult<{ emitted: number }>> =>
    window.promoStudio
      ? window.promoStudio.simulateWorkflowE2e(input)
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

  removeInput: (input: InputRemove): Promise<IpcResult<{ removed: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.removeInput(input)
      : Promise.resolve(missingBridgeFailure()),

  listInputs: (projectId: string): Promise<IpcResult<InputListResult>> =>
    window.promoStudio
      ? window.promoStudio.listInputs(projectId)
      : Promise.resolve(missingBridgeFailure()),

  updateProject: (input: ProjectUpdateInput): Promise<IpcResult<{ project: ProjectSummary }>> =>
    window.promoStudio
      ? window.promoStudio.updateProject(input)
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

  startPipeline: (projectId: string): Promise<IpcResult<{ started: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.startPipeline(projectId)
      : Promise.resolve(missingBridgeFailure()),

  cancelPipeline: (projectId: string): Promise<IpcResult<{ cancelled: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.cancelPipeline(projectId)
      : Promise.resolve(missingBridgeFailure()),

  resumePipeline: (projectId: string): Promise<IpcResult<{ resumed: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.resumePipeline(projectId)
      : Promise.resolve(missingBridgeFailure()),

  retryNode: (projectId: string, node: NodeId): Promise<IpcResult<{ retried: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.retryNode(projectId, node)
      : Promise.resolve(missingBridgeFailure()),

  getScript: (projectId: string, version?: number): Promise<IpcResult<ScriptGetResult>> =>
    window.promoStudio
      ? window.promoStudio.getScript(projectId, version)
      : Promise.resolve(missingBridgeFailure()),

  updateScript: (input: ScriptUpdateInput): Promise<IpcResult<ScriptMutateResult>> =>
    window.promoStudio
      ? window.promoStudio.updateScript(input)
      : Promise.resolve(missingBridgeFailure()),

  approveScript: (
    projectId: string,
    version: number,
  ): Promise<IpcResult<{ script: Script; approval: Approval }>> =>
    window.promoStudio
      ? window.promoStudio.approveScript(projectId, version)
      : Promise.resolve(missingBridgeFailure()),

  requestScriptChanges: (
    projectId: string,
    version: number,
    comment: string,
  ): Promise<IpcResult<{ approval: Approval }>> =>
    window.promoStudio
      ? window.promoStudio.requestScriptChanges(projectId, version, comment)
      : Promise.resolve(missingBridgeFailure()),

  saveManualScript: (input: ScriptUpdateInput): Promise<IpcResult<ScriptMutateResult>> =>
    window.promoStudio
      ? window.promoStudio.saveManualScript(input)
      : Promise.resolve(missingBridgeFailure()),

  getStoryboard: (
    projectId: string,
    version?: number,
  ): Promise<IpcResult<StoryboardGetResult>> =>
    window.promoStudio
      ? window.promoStudio.getStoryboard(projectId, version)
      : Promise.resolve(missingBridgeFailure()),

  updateStoryboard: (input: {
    projectId: string;
    storyboard: Storyboard;
  }): Promise<IpcResult<StoryboardUpdateResult>> =>
    window.promoStudio
      ? window.promoStudio.updateStoryboard(input)
      : Promise.resolve(missingBridgeFailure()),

  approveStoryboard: (
    projectId: string,
    version: number,
  ): Promise<IpcResult<{ approval: Approval }>> =>
    window.promoStudio
      ? window.promoStudio.approveStoryboard(projectId, version)
      : Promise.resolve(missingBridgeFailure()),

  requestStoryboardChanges: (
    projectId: string,
    version: number,
    comment: string,
  ): Promise<IpcResult<{ approval: Approval }>> =>
    window.promoStudio
      ? window.promoStudio.requestStoryboardChanges(projectId, version, comment)
      : Promise.resolve(missingBridgeFailure()),

  previewVoice: (input: VoicePreviewInput): Promise<IpcResult<VoicePreviewResult>> =>
    window.promoStudio
      ? window.promoStudio.previewVoice(input)
      : Promise.resolve(missingBridgeFailure()),

  listPronunciation: (
    projectId?: string,
  ): Promise<IpcResult<{ entries: PronunciationOverrideEntry[] }>> =>
    window.promoStudio
      ? window.promoStudio.listPronunciation(projectId)
      : Promise.resolve(missingBridgeFailure()),

  upsertPronunciation: (
    input: PronUpsertInput,
  ): Promise<IpcResult<{ entry: PronunciationOverrideEntry }>> =>
    window.promoStudio
      ? window.promoStudio.upsertPronunciation(input)
      : Promise.resolve(missingBridgeFailure()),

  removePronunciation: (id: string): Promise<IpcResult<{ removed: boolean }>> =>
    window.promoStudio
      ? window.promoStudio.removePronunciation(id)
      : Promise.resolve(missingBridgeFailure()),

  listEvents: (
    projectId: string,
    afterId?: number,
  ): Promise<IpcResult<{ events: PersistedWorkflowEvent[] }>> =>
    window.promoStudio
      ? window.promoStudio.listEvents(projectId, afterId)
      : Promise.resolve(missingBridgeFailure()),

  listLicenses: (): Promise<IpcResult<{ text: string; attribution: string }>> =>
    window.promoStudio
      ? window.promoStudio.listLicenses()
      : Promise.resolve(missingBridgeFailure()),

  getLicenseHooksInfo: (): Promise<IpcResult<LicenseHooksInfo>> =>
    window.promoStudio
      ? window.promoStudio.getLicenseHooksInfo()
      : Promise.resolve(missingBridgeFailure()),

  previewDiagnostics: (
    projectId?: string,
  ): Promise<IpcResult<{ items: DiagnosticPreviewItem[] }>> =>
    window.promoStudio
      ? window.promoStudio.previewDiagnostics(projectId)
      : Promise.resolve(missingBridgeFailure()),

  exportDiagnostics: (opts?: {
    projectId?: string;
    includeItems?: DiagnosticItemId[];
    outPath?: string;
  }): Promise<IpcResult<{ zipPath: string; sizeBytes: number; includedItems: DiagnosticItemId[] }>> =>
    window.promoStudio
      ? window.promoStudio.exportDiagnostics(opts)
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

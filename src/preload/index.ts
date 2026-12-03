import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc-channels';
import type { PromoStudioBridge } from '../shared/ipc-contract';
import type { WorkflowEvent } from '../shared/workflow';

export type { PromoStudioBridge };

const bridge: PromoStudioBridge = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_INFO, {}),
  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET, {}),
  setSettings: (patch) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SET, patch),
  setSecret: (key, value) => ipcRenderer.invoke(IPC_CHANNELS.SECRET_SET, { key, value }),
  hasSecret: (key) => ipcRenderer.invoke(IPC_CHANNELS.SECRET_HAS, { key }),
  deleteSecret: (key) => ipcRenderer.invoke(IPC_CHANNELS.SECRET_DELETE, { key }),
  detectClis: (opts) => ipcRenderer.invoke(IPC_CHANNELS.CLI_DETECT, opts ?? {}),
  testCli: (input) => ipcRenderer.invoke(IPC_CHANNELS.CLI_TEST, input),
  listCliModels: (input) => ipcRenderer.invoke(IPC_CHANNELS.CLI_LIST_MODELS, input),
  checkEnv: () => ipcRenderer.invoke(IPC_CHANNELS.ENV_CHECK, {}),
  listProjects: (opts) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_LIST, opts ?? {}),
  createProject: (input) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_CREATE, input),
  openProject: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_OPEN, { projectId }),
  deleteProject: (projectId, hard) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_DELETE, { projectId, hard }),
  duplicateProject: (projectId, newName) =>
    ipcRenderer.invoke(IPC_CHANNELS.PROJECT_DUPLICATE, { projectId, newName }),
  exportProject: (projectId, opts) =>
    ipcRenderer.invoke(IPC_CHANNELS.PROJECT_EXPORT, { projectId, ...opts }),
  listRenders: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.RENDER_LIST, { projectId }),
  openRenderFolder: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.RENDER_OPEN_FOLDER, { projectId }),
  markRenderSeen: (input) => ipcRenderer.invoke(IPC_CHANNELS.RENDER_MARK_SEEN, input),
  deleteRender: (input) => ipcRenderer.invoke(IPC_CHANNELS.RENDER_DELETE, input),
  listArtifacts: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.ARTIFACTS_LIST, { projectId }),
  simulateWorkflowE2e: (input) => ipcRenderer.invoke(IPC_CHANNELS.E2E_SIMULATE_WORKFLOW, input),
  addBrief: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_BRIEF, input),
  addImage: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_IMAGE, input),
  addUrl: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_URL, input),
  addDoc: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_DOC, input),
  removeInput: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_REMOVE, input),
  listInputs: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_LIST, { projectId }),
  updateProject: (input) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_UPDATE, input),
  removeBg: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_REMOVE_BG, input),
  extractBrandKit: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_EXTRACT_BRAND_KIT, input),
  buildProjectInput: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_BUILD_PROJECT_INPUT, input),
  startPipeline: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PIPELINE_START, { projectId }),
  cancelPipeline: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PIPELINE_CANCEL, { projectId }),
  resumePipeline: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PIPELINE_RESUME, { projectId }),
  retryNode: (projectId, node) => ipcRenderer.invoke(IPC_CHANNELS.PIPELINE_RETRY_NODE, { projectId, node }),
  getScript: (projectId, version) => ipcRenderer.invoke(IPC_CHANNELS.SCRIPT_GET, { projectId, version }),
  updateScript: (input) => ipcRenderer.invoke(IPC_CHANNELS.SCRIPT_UPDATE, input),
  approveScript: (projectId, version) => ipcRenderer.invoke(IPC_CHANNELS.SCRIPT_APPROVE, { projectId, version }),
  requestScriptChanges: (projectId, version, comment) =>
    ipcRenderer.invoke(IPC_CHANNELS.SCRIPT_REQUEST_CHANGES, { projectId, version, comment }),
  saveManualScript: (input) => ipcRenderer.invoke(IPC_CHANNELS.SCRIPT_SAVE_MANUAL, input),
  getStoryboard: (projectId, version) => ipcRenderer.invoke(IPC_CHANNELS.STORYBOARD_GET, { projectId, version }),
  updateStoryboard: (input) => ipcRenderer.invoke(IPC_CHANNELS.STORYBOARD_UPDATE, input),
  approveStoryboard: (projectId, version) =>
    ipcRenderer.invoke(IPC_CHANNELS.STORYBOARD_APPROVE, { projectId, version }),
  requestStoryboardChanges: (projectId, version, comment) =>
    ipcRenderer.invoke(IPC_CHANNELS.STORYBOARD_REQUEST_CHANGES, { projectId, version, comment }),
  previewVoice: (input) => ipcRenderer.invoke(IPC_CHANNELS.VOICE_PREVIEW, input),
  listPronunciation: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PRON_LIST, { projectId }),
  upsertPronunciation: (input) => ipcRenderer.invoke(IPC_CHANNELS.PRON_UPSERT, input),
  removePronunciation: (id) => ipcRenderer.invoke(IPC_CHANNELS.PRON_REMOVE, { id }),
  listEvents: (projectId, afterId) => ipcRenderer.invoke(IPC_CHANNELS.EVENTS_LIST, { projectId, afterId }),
  listLicenses: () => ipcRenderer.invoke(IPC_CHANNELS.LICENSE_LIST, {}),
  getLicenseHooksInfo: () => ipcRenderer.invoke(IPC_CHANNELS.LICENSE_HOOKS_INFO, {}),
  previewDiagnostics: (projectId) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_PREVIEW, { projectId }),
  exportDiagnostics: (opts) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_EXPORT, opts ?? {}),
  pickFolder: (defaultPath) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_FOLDER, { defaultPath }),
  pickFiles: (opts) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_FILES, opts ?? {}),
  openPath: (targetPath) => ipcRenderer.invoke(IPC_CHANNELS.SHELL_OPEN_PATH, { targetPath }),
  onSystemThemeChanged: (cb) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: { isDark: boolean; reducedMotion: boolean },
    ) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.THEME_SYSTEM_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.THEME_SYSTEM_CHANGED, handler);
  },
  onWorkflowEvent: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, event: WorkflowEvent) => cb(event);
    ipcRenderer.on(IPC_CHANNELS.WORKFLOW_EVENT, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.WORKFLOW_EVENT, handler);
  },
};

contextBridge.exposeInMainWorld('promoStudio', bridge);

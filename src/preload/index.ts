import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc-channels';
import type { PromoStudioBridge } from '../shared/ipc-contract';
import type { WorkflowEvent } from '../shared/workflow';

export type { PromoStudioBridge };

const bridge: PromoStudioBridge = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_INFO, {}),
  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET, {}),
  setSettings: (patch) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SET, patch),
  detectClis: (opts) => ipcRenderer.invoke(IPC_CHANNELS.CLI_DETECT, opts ?? {}),
  testCli: (input) => ipcRenderer.invoke(IPC_CHANNELS.CLI_TEST, input),
  checkEnv: () => ipcRenderer.invoke(IPC_CHANNELS.ENV_CHECK, {}),
  listProjects: (opts) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_LIST, opts ?? {}),
  createProject: (input) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_CREATE, input),
  openProject: (projectId) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_OPEN, { projectId }),
  deleteProject: (projectId, hard) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_DELETE, { projectId, hard }),
  addBrief: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_BRIEF, input),
  addImage: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_IMAGE, input),
  addUrl: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_URL, input),
  addDoc: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_ADD_DOC, input),
  removeBg: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_REMOVE_BG, input),
  extractBrandKit: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_EXTRACT_BRAND_KIT, input),
  buildProjectInput: (input) => ipcRenderer.invoke(IPC_CHANNELS.INPUT_BUILD_PROJECT_INPUT, input),
  listLicenses: () => ipcRenderer.invoke(IPC_CHANNELS.LICENSE_LIST, {}),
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

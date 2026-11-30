import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type AppInfo,
  type AppSettings,
  type AppSettingsPatch,
  type CliDetectEntry,
  type CliTestInput,
  type CliTestResult,
  type EnvCheckReport,
  type ProjectCreateInput,
  type ProjectSummary,
} from '../shared/ipc-contract';
import type { IpcResult } from '../shared/errors';
import type { WorkflowEvent } from '../shared/workflow';

export interface PromoStudioBridge {
  getAppInfo: () => Promise<IpcResult<AppInfo>>;
  getSettings: () => Promise<IpcResult<AppSettings>>;
  setSettings: (patch: AppSettingsPatch) => Promise<IpcResult<AppSettings>>;
  detectClis: (opts?: { refresh?: boolean }) => Promise<IpcResult<{ clis: CliDetectEntry[] }>>;
  testCli: (input: CliTestInput) => Promise<IpcResult<CliTestResult>>;
  checkEnv: () => Promise<IpcResult<EnvCheckReport>>;
  listProjects: (opts?: { includeDeleted?: boolean }) => Promise<IpcResult<{ projects: ProjectSummary[] }>>;
  createProject: (input: ProjectCreateInput) => Promise<IpcResult<{ project: ProjectSummary }>>;
  openProject: (projectId: string) => Promise<IpcResult<{ project: ProjectSummary }>>;
  deleteProject: (projectId: string, hard?: boolean) => Promise<IpcResult<{ deleted: boolean }>>;
  listLicenses: () => Promise<IpcResult<{ text: string; attribution: string }>>;
  pickFolder: (defaultPath?: string) => Promise<IpcResult<{ path: string | null }>>;
  openPath: (targetPath: string) => Promise<IpcResult<{ opened: boolean }>>;
  onSystemThemeChanged: (cb: (payload: { isDark: boolean; reducedMotion: boolean }) => void) => () => void;
  onWorkflowEvent: (cb: (event: WorkflowEvent) => void) => () => void;
}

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
  listLicenses: () => ipcRenderer.invoke(IPC_CHANNELS.LICENSE_LIST, {}),
  pickFolder: (defaultPath) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_FOLDER, { defaultPath }),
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

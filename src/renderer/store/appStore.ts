import { create } from 'zustand';
import type {
  AppInfo,
  AppSettings,
  AppSettingsPatch,
  CliDetectEntry,
  CliId,
  CliListModelsInput,
  CliListModelsResult,
  CliTestInput,
  CliTestResult,
  EnvCheckReport,
  ProjectOpenResult,
  ProjectSummary,
} from '@shared/ipc-contract';
import type { WorkflowEvent } from '@shared/workflow';
import { setUiLanguage, translate, translateError, getUiLanguage } from '../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../lib/ipc';
import { applyReduceMotion, applyThemeMode } from '../lib/theme';

export type AppView =
  | 'library'
  | 'wizard'
  | 'studio'
  | 'workflow'
  | 'script_review'
  | 'storyboard_review'
  | 'render'
  | 'settings'
  | 'about';
export type SettingsTabId = 'general' | 'ai' | 'voice' | 'pron' | 'video' | 'storage' | 'advanced';

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}

export interface CliTestState {
  status: 'idle' | 'testing' | 'ok' | 'fail';
  result?: CliTestResult;
  error?: UiErrorInfo;
}

export interface CliModelsState {
  models: string[];
  source: 'remote' | 'preset';
  loading: boolean;
}

interface AppState {
  bootstrapping: boolean;
  bootstrapError: UiErrorInfo | null;
  appInfo: AppInfo | null;
  settings: AppSettings | null;
  detectedClis: CliDetectEntry[];
  detectingClis: boolean;
  cliTests: Partial<Record<CliId, CliTestState>>;
  cliModels: Partial<Record<CliId, CliModelsState>>;
  envReport: EnvCheckReport | null;
  checkingEnv: boolean;
  projects: ProjectSummary[];
  activeProjectId: string | null;
  activeProjectSnapshot: ProjectOpenResult | null;
  liveEvents: WorkflowEvent[];
  streamConnected: boolean;
  activeView: AppView;
  wizardEditProjectId: string | null;
  settingsTab: SettingsTabId;
  onboardingOpen: boolean;
  sidebarCollapsed: boolean;
  toasts: ToastMessage[];

  bootstrap: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  openProjectWorkspace: (
    projectId: string,
    targetView?: 'studio' | 'workflow' | 'script_review' | 'storyboard_review' | 'render',
  ) => Promise<boolean>;
  pushWorkflowEvent: (event: WorkflowEvent) => void;
  setStreamConnected: (connected: boolean) => void;
  deleteProject: (projectId: string) => Promise<boolean>;
  openProjectReview: (projectId: string, view: 'script_review' | 'storyboard_review') => void;
  updateSettings: (patch: AppSettingsPatch, showSavedToast?: boolean) => Promise<boolean>;
  detectClis: (refresh?: boolean) => Promise<void>;
  testCli: (input: CliTestInput) => Promise<void>;
  listCliModels: (input: CliListModelsInput) => Promise<CliListModelsResult | null>;
  checkEnv: () => Promise<void>;
  pickProjectsFolder: () => Promise<string | null>;
  openFolder: (folderPath: string) => Promise<void>;
  setActiveProjectId: (projectId: string | null) => void;
  setActiveView: (view: AppView) => void;
  /** Mở wizard ở chế độ chỉnh sửa thông tin của dự án đã tạo. */
  startEditProject: (projectId: string) => void;
  setSettingsTab: (tab: SettingsTabId) => void;
  setOnboardingOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_CLI_TESTS: Partial<Record<CliId, CliTestState>> = {};

export const useAppStore = create<AppState>((set, get) => ({
  bootstrapping: true,
  bootstrapError: null,
  appInfo: null,
  settings: null,
  detectedClis: [],
  detectingClis: false,
  cliTests: DEFAULT_CLI_TESTS,
  cliModels: {},
  envReport: null,
  checkingEnv: false,
  projects: [],
  activeProjectId: null,
  activeProjectSnapshot: null,
  liveEvents: [],
  streamConnected: true,
  activeView: 'library',
  wizardEditProjectId: null,
  settingsTab: 'general',
  onboardingOpen: false,
  sidebarCollapsed: false,
  toasts: [],

  bootstrap: async () => {
    set({ bootstrapping: true, bootstrapError: null });
    // Chỉ chờ phần tối thiểu để vào giao diện (cài đặt, thông tin app, danh sách dự án).
    // Dò CLI và kiểm tra môi trường có thể chậm (khởi chạy tiến trình con) → chạy nền, cập nhật sau.
    const [infoRes, settingsRes, projectsRes] = await Promise.all([
      ipc.getAppInfo(),
      ipc.getSettings(),
      ipc.listProjects(),
    ]);

    if (!settingsRes.ok) {
      set({
        bootstrapping: false,
        bootstrapError: extractFailure(settingsRes),
      });
      return;
    }

    const settings = settingsRes.data;
    const appInfo = infoRes.ok ? infoRes.data : null;
    setUiLanguage(settings.uiLanguage);
    applyThemeMode(settings.theme);
    applyReduceMotion(settings.reduceMotion, appInfo?.systemReducedMotion);

    const projects = projectsRes.ok ? projectsRes.data.projects : [];
    set({
      bootstrapping: false,
      appInfo,
      settings,
      projects,
      activeProjectId: get().activeProjectId,
      onboardingOpen: !settings.onboardingCompleted,
    });

    set({ detectingClis: true, checkingEnv: true });
    void ipc.detectClis(false).then((res) => {
      set({ detectedClis: res.ok ? res.data.clis : get().detectedClis, detectingClis: false });
    });
    void ipc.checkEnv().then((res) => {
      set({ envReport: res.ok ? res.data : get().envReport, checkingEnv: false });
    });
  },

  refreshProjects: async () => {
    const res = await ipc.listProjects();
    if (!res.ok) {
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      return;
    }
    set({ projects: res.data.projects });
  },

  openProjectWorkspace: async (projectId, targetView = 'workflow') => {
    const res = await ipc.openProject(projectId);
    if (!res.ok) {
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      return false;
    }
    set({
      activeProjectId: projectId,
      activeProjectSnapshot: res.data,
      liveEvents: [],
      activeView: targetView,
    });
    return true;
  },

  pushWorkflowEvent: (event) => {
    set((state) => {
      if (event.projectId !== state.activeProjectId) {
        return state;
      }
      return {
        liveEvents: [...state.liveEvents, event],
        streamConnected: true,
      };
    });
    if (event.type === 'node' && (event.state === 'done' || event.state === 'waiting' || event.state === 'error')) {
      void get().refreshProjects();
    }
  },

  setStreamConnected: (connected) => set({ streamConnected: connected }),

  deleteProject: async (projectId) => {
    const res = await ipc.deleteProject(projectId, false);
    if (!res.ok) {
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      return false;
    }
    if (get().activeProjectId === projectId) {
      set({ activeProjectId: null, activeProjectSnapshot: null, liveEvents: [] });
    }
    await get().refreshProjects();
    return true;
  },

  openProjectReview: (projectId, view) => {
    set({ activeProjectId: projectId, activeView: view });
  },

  updateSettings: async (patch, showSavedToast = false) => {
    const prev = get().settings;
    if (patch.uiLanguage) {
      setUiLanguage(patch.uiLanguage);
    }
    if (patch.theme) {
      applyThemeMode(patch.theme);
    }
    if (patch.reduceMotion) {
      applyReduceMotion(patch.reduceMotion, get().appInfo?.systemReducedMotion);
    }

    const res = await ipc.setSettings(patch);
    if (!res.ok) {
      if (prev) {
        setUiLanguage(prev.uiLanguage);
        applyThemeMode(prev.theme);
        applyReduceMotion(prev.reduceMotion, get().appInfo?.systemReducedMotion);
      }
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      return false;
    }

    const next = res.data;
    setUiLanguage(next.uiLanguage);
    applyThemeMode(next.theme);
    applyReduceMotion(next.reduceMotion, get().appInfo?.systemReducedMotion);
    set({ settings: next });

    if (showSavedToast) {
      get().addToast({
        tone: 'success',
        title: translate(next.uiLanguage, 'settings.saved'),
      });
    }
    return true;
  },

  detectClis: async (refresh = true) => {
    set({ detectingClis: true });
    const res = await ipc.detectClis(refresh);
    if (!res.ok) {
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      set({ detectingClis: false });
      return;
    }
    set({ detectedClis: res.data.clis, detectingClis: false });
  },

  testCli: async (input) => {
    set((state) => ({
      cliTests: {
        ...state.cliTests,
        [input.cliId]: { status: 'testing' },
      },
    }));

    const res = await ipc.testCli(input);
    if (!res.ok) {
      const err = extractFailure(res);
      set((state) => ({
        cliTests: {
          ...state.cliTests,
          [input.cliId]: { status: 'fail', error: err },
        },
      }));
      return;
    }

    set((state) => ({
      cliTests: {
        ...state.cliTests,
        [input.cliId]: {
          status: res.data.parsedOk ? 'ok' : 'fail',
          result: res.data,
        },
      },
    }));
  },

  listCliModels: async (input) => {
    set((state) => ({
      cliModels: {
        ...state.cliModels,
        [input.cliId]: {
          models: state.cliModels[input.cliId]?.models ?? [],
          source: state.cliModels[input.cliId]?.source ?? 'preset',
          loading: true,
        },
      },
    }));

    const res = await ipc.listCliModels(input);
    if (!res.ok) {
      const err = extractFailure(res);
      set((state) => ({
        cliModels: {
          ...state.cliModels,
          [input.cliId]: {
            models: state.cliModels[input.cliId]?.models ?? [],
            source: state.cliModels[input.cliId]?.source ?? 'preset',
            loading: false,
          },
        },
      }));
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      return null;
    }

    set((state) => ({
      cliModels: {
        ...state.cliModels,
        [input.cliId]: {
          models: res.data.models,
          source: res.data.source,
          loading: false,
        },
      },
    }));
    return res.data;
  },

  checkEnv: async () => {
    set({ checkingEnv: true });
    const res = await ipc.checkEnv();
    if (!res.ok) {
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      set({ checkingEnv: false });
      return;
    }
    set({ envReport: res.data, checkingEnv: false });
  },

  pickProjectsFolder: async () => {
    const current = get().settings?.projectsDir;
    const res = await ipc.pickFolder(current);
    if (!res.ok) {
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
      return null;
    }
    if (!res.data.path) {
      return null;
    }
    const saved = await get().updateSettings({ projectsDir: res.data.path }, true);
    return saved ? res.data.path : null;
  },

  openFolder: async (folderPath) => {
    const res = await ipc.openPath(folderPath);
    if (!res.ok) {
      const err = extractFailure(res);
      get().addToast({
        tone: 'error',
        title: translateError(getUiLanguage(), err.code, err.params),
        description: err.code,
      });
    }
  },

  setActiveProjectId: (projectId) => set({ activeProjectId: projectId }),
  setActiveView: (view) =>
    set(view === 'wizard' ? { activeView: view, wizardEditProjectId: null } : { activeView: view }),
  startEditProject: (projectId) =>
    set({ wizardEditProjectId: projectId, activeProjectId: projectId, activeView: 'wizard' }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),
  setOnboardingOpen: (open) => set({ onboardingOpen: open }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id }],
    }));
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((item) => item.id !== id),
    })),
}));

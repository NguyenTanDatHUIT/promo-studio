import type {
  AgentRoleId,
  EffortLevel,
  ProjectStatus,
  ReduceMotionMode,
  ThemeMode,
  VoiceEngineId,
} from '@shared/ipc-contract';
import type { SettingsTabId } from '../store/appStore';
import type { I18nKey } from './index';

export const THEME_LABEL_KEYS: Record<ThemeMode, I18nKey> = {
  light: 'theme.light',
  dark: 'theme.dark',
  system: 'theme.system',
};

export const VOICE_LABEL_KEYS: Record<VoiceEngineId, I18nKey> = {
  vieneu: 'onboarding.s3.voice.vieneu',
  edge: 'onboarding.s3.voice.edge',
  elevenlabs: 'onboarding.s3.voice.elevenlabs',
  mock: 'onboarding.s3.voice.mock',
};

export const VOICE_DESC_KEYS: Record<VoiceEngineId, I18nKey> = {
  vieneu: 'onboarding.s3.voice.vieneuDesc',
  edge: 'onboarding.s3.voice.edgeDesc',
  elevenlabs: 'onboarding.s3.voice.elevenlabsDesc',
  mock: 'onboarding.s3.voice.mockDesc',
};

export const ROLE_LABEL_KEYS: Record<AgentRoleId, I18nKey> = {
  strategist: 'settings.ai.strategist',
  scriptwriter: 'settings.ai.scriptwriter',
  script_review: 'settings.ai.script_review',
  storyboarder: 'settings.ai.storyboarder',
  storyboard_review: 'settings.ai.storyboard_review',
  visual_qa: 'settings.ai.visual_qa',
};

export const EFFORT_LABEL_KEYS: Record<EffortLevel, I18nKey> = {
  low: 'settings.ai.effort.low',
  medium: 'settings.ai.effort.medium',
  high: 'settings.ai.effort.high',
};

export const SETTINGS_TAB_KEYS: Record<SettingsTabId, I18nKey> = {
  general: 'settings.tab.general',
  ai: 'settings.tab.ai',
  voice: 'settings.tab.voice',
  pron: 'settings.tab.pron',
  video: 'settings.tab.video',
  storage: 'settings.tab.storage',
  advanced: 'settings.tab.advanced',
};

export const MOTION_LABEL_KEYS: Record<ReduceMotionMode, I18nKey> = {
  system: 'settings.advanced.reduceMotion.system',
  on: 'settings.advanced.reduceMotion.on',
  off: 'settings.advanced.reduceMotion.off',
};

export const PROJECT_STATUS_KEYS: Record<ProjectStatus, I18nKey> = {
  draft: 'library.status.draft',
  running: 'library.status.working',
  waiting: 'library.status.waiting',
  done: 'library.status.done',
  error: 'library.status.error',
  cancelled: 'library.status.cancelled',
};

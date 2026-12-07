import type {
  AgentRoleId,
  DiagnosticItemId,
  EffortLevel,
  IngestedSourceSummary,
  OpenAiCompatPreset,
  ProjectStatus,
  ReduceMotionMode,
  ThemeMode,
  VoiceEngineId,
} from '@shared/ipc-contract';
import type { AssetRef, NodeId, NodeState } from '@shared/schemas/common';
import type { WorkflowLane } from '@shared/workflow';
import type { ProjectInput } from '@shared/schemas/input-brief';
import type { ReviewIssue } from '@shared/schemas/review';
import type { ScriptLine, StoryboardScene } from '@shared/schemas/script-storyboard';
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

export const OPENAI_PRESET_LABEL_KEYS: Record<OpenAiCompatPreset, I18nKey> = {
  deepseek: 'settings.ai.preset.deepseek',
  openrouter: 'settings.ai.preset.openrouter',
  gemini: 'settings.ai.preset.gemini',
  groq: 'settings.ai.preset.groq',
  ollama: 'settings.ai.preset.ollama',
  custom: 'settings.ai.preset.custom',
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

export const WIZARD_PURPOSE_KEYS: Record<ProjectInput['purpose'], I18nKey> = {
  product_intro: 'wizard.purpose.product_intro',
  promotion: 'wizard.purpose.promotion',
  brand: 'wizard.purpose.brand',
  explainer: 'wizard.purpose.explainer',
  algorithm: 'wizard.purpose.algorithm',
  event: 'wizard.purpose.event',
  recruit: 'wizard.purpose.recruit',
  other: 'wizard.purpose.other',
};

export const WIZARD_TONE_KEYS: Record<ProjectInput['tone'], I18nKey> = {
  friendly: 'wizard.tone.friendly',
  professional: 'wizard.tone.professional',
  energetic: 'wizard.tone.energetic',
  luxury: 'wizard.tone.luxury',
  playful: 'wizard.tone.playful',
};

export const WIZARD_SOURCE_KIND_KEYS: Record<IngestedSourceSummary['kind'], I18nKey> = {
  brief: 'wizard.sourceKind.brief',
  url: 'wizard.sourceKind.url',
  document: 'wizard.sourceKind.document',
  image: 'wizard.sourceKind.image',
};

export const WIZARD_FACT_SOURCE_KEYS: Record<
  ProjectInput['facts'][number]['source'],
  I18nKey
> = {
  brief: 'wizard.sourceKind.brief',
  url: 'wizard.sourceKind.url',
  document: 'wizard.sourceKind.document',
};

export const WIZARD_ASSET_KIND_KEYS: Record<AssetRef['kind'], I18nKey> = {
  logo: 'wizard.assetKind.logo',
  product_image: 'wizard.assetKind.product_image',
  screenshot: 'wizard.assetKind.screenshot',
  stock: 'wizard.assetKind.stock',
  other: 'wizard.assetKind.other',
};

export const VIDEO_THEMES = [
  'clean-blue',
  'fresh-mint',
  'midnight-gold',
  'mono-paper',
  'vivid-pop',
  'warm-coral',
] as const;

export type VideoThemeId = (typeof VIDEO_THEMES)[number];

export const WIZARD_THEME_KEYS: Record<VideoThemeId, I18nKey> = {
  'clean-blue': 'wizard.theme.clean-blue',
  'fresh-mint': 'wizard.theme.fresh-mint',
  'midnight-gold': 'wizard.theme.midnight-gold',
  'mono-paper': 'wizard.theme.mono-paper',
  'vivid-pop': 'wizard.theme.vivid-pop',
  'warm-coral': 'wizard.theme.warm-coral',
};

export const SCRIPT_BEAT_KEYS: Record<ScriptLine['beat'], I18nKey> = {
  hook: 'review.script.beat.hook',
  problem: 'review.script.beat.problem',
  solution: 'review.script.beat.solution',
  features: 'review.script.beat.features',
  proof: 'review.script.beat.proof',
  offer: 'review.script.beat.offer',
  cta: 'review.script.beat.cta',
  concept: 'review.script.beat.concept',
  trace: 'review.script.beat.trace',
  code: 'review.script.beat.code',
  complexity: 'review.script.beat.complexity',
  summary: 'review.script.beat.summary',
};

export const REVIEW_SEVERITY_KEYS: Record<ReviewIssue['severity'], I18nKey> = {
  blocker: 'review.script.severity.blocker',
  major: 'review.script.severity.major',
  minor: 'review.script.severity.minor',
};

export const TRANSITION_LABEL_KEYS: Record<StoryboardScene['transitionIn'], I18nKey> = {
  cut: 'review.scenes.transition.cut',
  fade: 'review.scenes.transition.fade',
  slide: 'review.scenes.transition.slide',
  zoom: 'review.scenes.transition.zoom',
  wipe: 'review.scenes.transition.wipe',
};

export const PRODUCT_PLACEMENTS = ['hero', 'side', 'inset', 'backdrop'] as const;
export type ProductPlacement = (typeof PRODUCT_PLACEMENTS)[number];

export const PRODUCT_PLACEMENT_LABEL_KEYS: Record<ProductPlacement, I18nKey> = {
  hero: 'review.scenes.productPlacement.hero',
  side: 'review.scenes.productPlacement.side',
  inset: 'review.scenes.productPlacement.inset',
  backdrop: 'review.scenes.productPlacement.backdrop',
};

export const WORKFLOW_NODE_KEYS: Record<NodeId, I18nKey> = {
  ingest: 'workflow.node.ingest',
  strategy: 'workflow.node.strategy',
  script: 'workflow.node.script',
  script_review: 'workflow.node.script_review',
  script_approval: 'workflow.node.script_approval',
  storyboard: 'workflow.node.storyboard',
  storyboard_review: 'workflow.node.storyboard_review',
  storyboard_approval: 'workflow.node.storyboard_approval',
  voice: 'workflow.node.voice',
  align: 'workflow.node.align',
  compose: 'workflow.node.compose',
  render: 'workflow.node.render',
  visual_qa: 'workflow.node.visual_qa',
  done: 'workflow.node.done',
};

export const WORKFLOW_STATE_KEYS: Record<NodeState, I18nKey> = {
  idle: 'workflow.state.idle',
  running: 'workflow.state.running',
  waiting: 'workflow.state.waiting',
  done: 'workflow.state.done',
  error: 'workflow.state.error',
  skipped: 'workflow.state.skipped',
};

export const WORKFLOW_LANE_KEYS: Record<WorkflowLane, I18nKey> = {
  prepare: 'workflow.lane.prepare',
  script: 'workflow.lane.script',
  scenes: 'workflow.lane.scenes',
  production: 'workflow.lane.production',
};

export const UNRESOLVED_REASON_KEYS: Record<string, I18nKey> = {
  guessed_acronym: 'review.script.reason.guessed_acronym',
  unknown_word: 'review.script.reason.unknown_word',
};

export const DIAGNOSTIC_ITEM_KEYS: Record<DiagnosticItemId, I18nKey> = {
  logs: 'diagnostics.item.logs',
  system: 'diagnostics.item.system',
  settings: 'diagnostics.item.settings',
  events: 'diagnostics.item.events',
  fileTree: 'diagnostics.item.fileTree',
};

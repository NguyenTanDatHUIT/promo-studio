import { z } from 'zod';
import { AspectRatio, AssetRef, BrandKit, Lang, NodeId } from './schemas/common';
import { ProjectInput } from './schemas/input-brief';
import { Approval, ReviewReport } from './schemas/review';
import { Script, ScriptLine, SpeechTag, Storyboard } from './schemas/script-storyboard';
import type { IpcResult } from './errors';
import { IPC_CHANNELS } from './ipc-channels';
import type { WorkflowEvent } from './workflow';

export { IPC_CHANNELS };

export const CliId = z.enum(['agy', 'claude', 'codex', 'openai_compat']);
export type CliId = z.infer<typeof CliId>;

export const OpenAiCompatPresetSchema = z.enum([
  'deepseek',
  'openrouter',
  'gemini',
  'groq',
  'ollama',
  'custom',
]);
export type OpenAiCompatPreset = z.infer<typeof OpenAiCompatPresetSchema>;

export const OpenAiCompatConfigSchema = z.object({
  preset: OpenAiCompatPresetSchema.default('deepseek'),
  baseUrl: z.string().min(1).max(300).default('https://api.deepseek.com/v1'),
  supportsImages: z.boolean().default(false),
});
export type OpenAiCompatConfig = z.infer<typeof OpenAiCompatConfigSchema>;

export const AgentRoleId = z.enum([
  'strategist',
  'scriptwriter',
  'script_review',
  'storyboarder',
  'storyboard_review',
  'visual_qa',
]);
export type AgentRoleId = z.infer<typeof AgentRoleId>;

export const EffortLevel = z.enum(['low', 'medium', 'high']);
export type EffortLevel = z.infer<typeof EffortLevel>;

export const AgentAssignmentSchema = z.object({
  cli: CliId.nullable(),
  model: z.string().max(120).optional(),
  effort: EffortLevel.optional(),
});
export type AgentAssignment = z.infer<typeof AgentAssignmentSchema>;

export const ThemeMode = z.enum(['light', 'dark', 'system']);
export type ThemeMode = z.infer<typeof ThemeMode>;

export const ReduceMotionMode = z.enum(['system', 'on', 'off']);
export type ReduceMotionMode = z.infer<typeof ReduceMotionMode>;

export const VoiceEngineId = z.enum(['vieneu', 'edge', 'elevenlabs', 'mock']);
export type VoiceEngineId = z.infer<typeof VoiceEngineId>;

export const VoiceEnglishMode = z.enum(['auto_english', 'vietnamese_phonetic']);
export type VoiceEnglishMode = z.infer<typeof VoiceEnglishMode>;

export const VoiceNumberStyleSchema = z.object({
  four: z.enum(['tu', 'bon']).default('tu'),
  zero: z.enum(['linh', 'le']).default('linh'),
  thousand: z.enum(['nghin', 'ngan']).default('nghin'),
});
export type VoiceNumberStyle = z.infer<typeof VoiceNumberStyleSchema>;

export const AgentAssignmentsSchema = z.object({
  strategist: AgentAssignmentSchema,
  scriptwriter: AgentAssignmentSchema,
  script_review: AgentAssignmentSchema,
  storyboarder: AgentAssignmentSchema,
  storyboard_review: AgentAssignmentSchema,
  visual_qa: AgentAssignmentSchema,
});
export type AgentAssignments = z.infer<typeof AgentAssignmentsSchema>;

export const AppSettingsSchema = z.object({
  uiLanguage: Lang,
  theme: ThemeMode,
  projectsDir: z.string().min(1),
  defaultCli: CliId.nullable(),
  agentAssignments: AgentAssignmentsSchema,
  cliCustomPaths: z.object({
    agy: z.string().optional(),
    claude: z.string().optional(),
    codex: z.string().optional(),
  }),
  defaultModels: z
    .object({
      agy: z.string().max(120).optional(),
      claude: z.string().max(120).optional(),
      codex: z.string().max(120).optional(),
      openai_compat: z.string().max(120).optional(),
    })
    .default({}),
  openAiCompat: OpenAiCompatConfigSchema.default({
    preset: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    supportsImages: false,
  }),
  enableVisualQa: z.boolean().default(true),
  renderQuality: z.enum(['draft', 'full']).default('full'),
  cliTimeoutSec: z.number().int().min(30).max(900),
  voiceEngine: VoiceEngineId,
  voiceId: z.string().optional(),
  voiceSpeed: z.number().min(0.8).max(1.3),
  voiceAutoFallback: z.boolean().default(false),
  voiceEnglishMode: VoiceEnglishMode.default('auto_english'),
  voiceNumberStyle: VoiceNumberStyleSchema.default({
    four: 'tu',
    zero: 'linh',
    thousand: 'nghin',
  }),
  reviewStoryboard: z.boolean(),
  /** Tự duyệt lời thoại và cảnh khi không có lỗi chặn; vẫn dừng lại nếu có blocker. */
  autoApproveAll: z.boolean().default(false),
  reduceMotion: ReduceMotionMode,
  logLevel: z.enum(['info', 'debug']),
  onboardingCompleted: z.boolean(),
  lastEnvCheckAt: z.number().nullable(),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const AgentAssignmentPatchSchema = z.object({
  cli: CliId.nullable().optional(),
  model: z.string().max(120).nullable().optional(),
  effort: EffortLevel.nullable().optional(),
});
export type AgentAssignmentPatch = z.infer<typeof AgentAssignmentPatchSchema>;

export const AgentAssignmentsPatchSchema = z.object({
  strategist: AgentAssignmentPatchSchema.optional(),
  scriptwriter: AgentAssignmentPatchSchema.optional(),
  script_review: AgentAssignmentPatchSchema.optional(),
  storyboarder: AgentAssignmentPatchSchema.optional(),
  storyboard_review: AgentAssignmentPatchSchema.optional(),
  visual_qa: AgentAssignmentPatchSchema.optional(),
});

export const AppSettingsPatchSchema = AppSettingsSchema.partial().extend({
  agentAssignments: AgentAssignmentsPatchSchema.optional(),
  cliCustomPaths: z
    .object({
      agy: z.string().nullable().optional(),
      claude: z.string().nullable().optional(),
      codex: z.string().nullable().optional(),
    })
    .optional(),
  defaultModels: z
    .object({
      agy: z.string().max(120).nullable().optional(),
      claude: z.string().max(120).nullable().optional(),
      codex: z.string().max(120).nullable().optional(),
      openai_compat: z.string().max(120).nullable().optional(),
    })
    .optional(),
  openAiCompat: OpenAiCompatConfigSchema.partial().optional(),
  voiceId: z.string().nullable().optional(),
  voiceEnglishMode: VoiceEnglishMode.optional(),
  voiceNumberStyle: VoiceNumberStyleSchema.partial().optional(),
});
export type AppSettingsPatch = z.infer<typeof AppSettingsPatchSchema>;

export const CliDetectEntrySchema = z.object({
  id: CliId,
  found: z.boolean(),
  path: z.string().optional(),
  version: z.string().optional(),
  loggedIn: z.boolean().optional(),
  supportsImages: z.boolean(),
});
export type CliDetectEntry = z.infer<typeof CliDetectEntrySchema>;

export const CliTestInputSchema = z.object({
  cliId: CliId,
  path: z.string().optional(),
  model: z.string().optional(),
});
export type CliTestInput = z.infer<typeof CliTestInputSchema>;

export const CliTestResultSchema = z.object({
  cliId: CliId,
  latencyMs: z.number(),
  parsedOk: z.boolean(),
  version: z.string().optional(),
  model: z.string().optional(),
});
export type CliTestResult = z.infer<typeof CliTestResultSchema>;

export const CliListModelsInputSchema = z.object({
  cliId: CliId,
  baseUrl: z.string().optional(),
});
export type CliListModelsInput = z.infer<typeof CliListModelsInputSchema>;

export const CliListModelsResultSchema = z.object({
  cliId: CliId,
  models: z.array(z.string()),
  source: z.enum(['remote', 'preset']),
});
export type CliListModelsResult = z.infer<typeof CliListModelsResultSchema>;

export const EnvCheckItemSchema = z.object({
  id: z.enum(['cli', 'engine', 'voice', 'disk_space', 'projects_dir']),
  status: z.enum(['pass', 'warn', 'fail']),
  detail: z.string().optional(),
  action: z.enum(['install_cli', 'repair_engine', 'change_setting', 'none']).optional(),
});
export type EnvCheckItem = z.infer<typeof EnvCheckItemSchema>;

export const EnvCheckReportSchema = z.object({
  checkedAt: z.number(),
  items: z.array(EnvCheckItemSchema),
});
export type EnvCheckReport = z.infer<typeof EnvCheckReportSchema>;

export const ProjectStatus = z.enum(['draft', 'running', 'waiting', 'done', 'error', 'cancelled']);
export type ProjectStatus = z.infer<typeof ProjectStatus>;

export const ProjectCreateInputSchema = z.object({
  name: z.string().min(1).max(120),
  language: Lang,
  formats: z.array(AspectRatio).min(1),
  durationSec: z.union([
    z.literal(15),
    z.literal(30),
    z.literal(60),
    z.literal(90),
    z.literal(120),
    z.literal(180),
  ]),
  tone: z.enum(['friendly', 'professional', 'energetic', 'luxury', 'playful']).default('friendly'),
  themeId: z.string().default('clean-blue'),
});
export type ProjectCreateInput = z.input<typeof ProjectCreateInputSchema>;
export type ProjectCreateParsed = z.infer<typeof ProjectCreateInputSchema>;

export const ProjectSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  language: Lang,
  status: ProjectStatus,
  currentNode: NodeId.nullable(),
  folder: z.string(),
  themeId: z.string(),
  formats: z.array(AspectRatio),
  durationSec: z.number().int(),
  tone: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable(),
});
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;

export const AppInfoSchema = z.object({
  version: z.string(),
  electronVersion: z.string(),
  nodeVersion: z.string(),
  systemLocale: z.string(),
  systemReducedMotion: z.boolean(),
});
export type AppInfo = z.infer<typeof AppInfoSchema>;

export const ExtractedFactSchema = z.object({
  text: z.string().max(400),
  source: z.enum(['brief', 'url', 'document']),
  sourceRef: z.string().optional(),
});
export type ExtractedFact = z.infer<typeof ExtractedFactSchema>;

export const PiiFindingSchema = z.object({
  kind: z.enum(['email', 'phone', 'id_number', 'card']),
  sample: z.string(),
  sourceRef: z.string().optional(),
});
export type PiiFinding = z.infer<typeof PiiFindingSchema>;

export const IngestedSourceSummarySchema = z.object({
  inputId: z.string(),
  kind: z.enum(['brief', 'url', 'document', 'image']),
  ref: z.string().optional(),
  title: z.string().optional(),
  excerpt: z.string(),
  facts: z.array(ExtractedFactSchema),
  warnings: z.array(z.string()),
  piiFindings: z.array(PiiFindingSchema),
  assets: z.array(AssetRef),
  detectedColors: z.array(z.string()).optional(),
  detectedFonts: z.array(z.string()).optional(),
});
export type IngestedSourceSummary = z.infer<typeof IngestedSourceSummarySchema>;

export const InputAddBriefSchema = z.object({
  projectId: z.string().min(1),
  text: z.string().max(8000),
});
export type InputAddBrief = z.infer<typeof InputAddBriefSchema>;

export const InputAddImageSchema = z.object({
  projectId: z.string().min(1),
  filePath: z.string().min(1),
  kind: z.enum(['logo', 'product_image', 'screenshot', 'other']).optional(),
});
export type InputAddImage = z.infer<typeof InputAddImageSchema>;

export const InputAddUrlSchema = z.object({
  projectId: z.string().min(1),
  url: z.string().min(1),
  captureScreenshots: z.boolean().optional(),
  /** Số trang tối đa đọc cho website này (gồm trang chính). 1 = chỉ trang đã nhập. */
  crawlMaxPages: z.number().int().min(1).max(9).optional(),
});
export type InputAddUrl = z.infer<typeof InputAddUrlSchema>;

export const InputRemoveSchema = z.object({
  projectId: z.string().min(1),
  inputId: z.string().min(1).optional(),
  assetId: z.string().min(1).optional(),
});
export type InputRemove = z.infer<typeof InputRemoveSchema>;

export const InputListSchema = z.object({ projectId: z.string().min(1) });
export type InputList = z.infer<typeof InputListSchema>;

export const ProjectUpdateInputSchema = ProjectCreateInputSchema.extend({
  projectId: z.string().min(1),
});
export type ProjectUpdateInput = z.input<typeof ProjectUpdateInputSchema>;

export const InputAddDocSchema = z.object({
  projectId: z.string().min(1),
  filePath: z.string().min(1),
});
export type InputAddDoc = z.infer<typeof InputAddDocSchema>;

export const InputRemoveBgSchema = z.object({
  projectId: z.string().min(1),
  assetId: z.string().min(1),
  confirmDownload: z.boolean().optional(),
});
export type InputRemoveBg = z.infer<typeof InputRemoveBgSchema>;

export const InputRemoveBgResultSchema = z.object({
  asset: AssetRef.optional(),
  needsDownloadConfirm: z.boolean().optional(),
  modelId: z.string().optional(),
  approxSizeMb: z.number().optional(),
  warning: z.string().optional(),
});
export type InputRemoveBgResult = z.infer<typeof InputRemoveBgResultSchema>;

export const InputExtractBrandKitSchema = z.object({
  projectId: z.string().min(1),
  logoAssetId: z.string().optional(),
  themeBackgroundHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  overrideColors: BrandKit.partial().optional(),
});
export type InputExtractBrandKit = z.infer<typeof InputExtractBrandKitSchema>;

export const InputExtractBrandKitResultSchema = z.object({
  brand: BrandKit,
  warnings: z.array(z.string()),
  adjusted: z.boolean(),
});
export type InputExtractBrandKitResult = z.infer<typeof InputExtractBrandKitResultSchema>;

export const InputBuildProjectInputSchema = z.object({
  projectId: z.string().min(1),
  purpose: ProjectInput.shape.purpose,
  audience: z.string().max(400).optional(),
  tone: ProjectInput.shape.tone.optional(),
  formats: z.array(AspectRatio).min(1).optional(),
  targetDurationSec: ProjectInput.shape.targetDurationSec.optional(),
  language: Lang.optional(),
  brand: BrandKit.optional(),
  offer: ProjectInput.shape.offer.optional(),
  stripPii: z.boolean().optional(),
});
export type InputBuildProjectInput = z.infer<typeof InputBuildProjectInputSchema>;

export const InputBuildProjectInputResultSchema = z.object({
  projectInput: ProjectInput,
  piiFindings: z.array(PiiFindingSchema),
});
export type InputBuildProjectInputResult = z.infer<typeof InputBuildProjectInputResultSchema>;

export const InputListResultSchema = z.object({
  project: ProjectSummarySchema,
  sources: z.array(IngestedSourceSummarySchema),
  assets: z.array(AssetRef),
  /** project_input đã lưu gần nhất (null nếu chưa từng hoàn tất wizard). */
  savedInput: ProjectInput.nullable(),
});
export type InputListResult = z.infer<typeof InputListResultSchema>;

export const PickFilesInputSchema = z.object({
  title: z.string().optional(),
  filters: z
    .array(
      z.object({
        name: z.string(),
        extensions: z.array(z.string()),
      }),
    )
    .optional(),
  multi: z.boolean().optional(),
});
export type PickFilesInput = z.infer<typeof PickFilesInputSchema>;

// Phase 4: Pipeline, Review Gates, Pronunciation & Voice Preview
export const PipelineProjectInputSchema = z.object({
  projectId: z.string().min(1),
});

export const PipelineRetryNodeInputSchema = z.object({
  projectId: z.string().min(1),
  node: NodeId,
});

export const SecretKeyIdSchema = z.enum(['elevenlabs', 'openai_compat']);
export type SecretKeyId = z.infer<typeof SecretKeyIdSchema>;

export const SecretSetInputSchema = z.object({
  key: SecretKeyIdSchema,
  value: z.string().min(1),
});

export const SecretKeyInputSchema = z.object({
  key: SecretKeyIdSchema,
});

export const NormalizationTraceEntrySchema = z.object({
  step: z.string(),
  before: z.string(),
  after: z.string(),
});
export type NormalizationTraceEntry = z.infer<typeof NormalizationTraceEntrySchema>;

export const UnresolvedTermSchema = z.object({
  term: z.string(),
  reason: z.string().optional(),
});
export type UnresolvedTerm = z.infer<typeof UnresolvedTermSchema>;

export const NormalizedScriptLineSchema = z.object({
  lineId: z.string(),
  displayText: z.string(),
  spokenText: z.string(),
  displayTokens: z.array(z.string()),
  spokenWordCounts: z.array(z.number().int()),
  unresolved: z.array(UnresolvedTermSchema),
  autoEnglishTerms: z.array(z.string()).default([]),
  trace: z.array(NormalizationTraceEntrySchema),
});
export type NormalizedScriptLine = z.infer<typeof NormalizedScriptLineSchema>;

export const ScriptGetInputSchema = z.object({
  projectId: z.string().min(1),
  version: z.number().int().min(1).optional(),
});

export const ScriptGetResultSchema = z.object({
  script: Script.nullable(),
  review: ReviewReport.nullable(),
  approval: Approval.nullable(),
  normalizedLines: z.array(NormalizedScriptLineSchema),
});
export type ScriptGetResult = z.infer<typeof ScriptGetResultSchema>;

export const ScriptUpdateInputSchema = z.object({
  projectId: z.string().min(1),
  lines: z.array(ScriptLine).min(3),
});
export type ScriptUpdateInput = z.infer<typeof ScriptUpdateInputSchema>;

export const ScriptMutateResultSchema = z.object({
  script: Script,
  review: ReviewReport,
  normalizedLines: z.array(NormalizedScriptLineSchema),
});
export type ScriptMutateResult = z.infer<typeof ScriptMutateResultSchema>;

export const GateApproveInputSchema = z.object({
  projectId: z.string().min(1),
  version: z.number().int().min(1),
});

export const GateRequestChangesInputSchema = z.object({
  projectId: z.string().min(1),
  version: z.number().int().min(1),
  comment: z.string().trim().min(1).max(2000),
});

export const StoryboardGetInputSchema = z.object({
  projectId: z.string().min(1),
  version: z.number().int().min(1).optional(),
});

export const StoryboardAssetPreviewSchema = z.object({
  id: z.string(),
  kind: AssetRef.shape.kind,
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  hasAlpha: z.boolean().optional(),
  dataUrl: z.string().optional(),
});
export type StoryboardAssetPreview = z.infer<typeof StoryboardAssetPreviewSchema>;

export const StoryboardGetResultSchema = z.object({
  storyboard: Storyboard.nullable(),
  version: z.number().int().nullable(),
  review: ReviewReport.nullable(),
  approval: Approval.nullable(),
  script: Script.nullable(),
  assets: z.array(StoryboardAssetPreviewSchema).optional(),
});
export type StoryboardGetResult = z.infer<typeof StoryboardGetResultSchema>;

export const StoryboardUpdateInputSchema = z.object({
  projectId: z.string().min(1),
  storyboard: Storyboard,
});

export const StoryboardUpdateResultSchema = z.object({
  storyboard: Storyboard,
  version: z.number().int(),
  review: ReviewReport,
});
export type StoryboardUpdateResult = z.infer<typeof StoryboardUpdateResultSchema>;

export const VoicePreviewInputSchema = z.object({
  projectId: z.string().min(1),
  lineId: z.string().min(1),
  text: z.string().min(1).max(500),
  tags: z.array(SpeechTag).optional(),
  language: Lang.optional(),
  provider: VoiceEngineId.optional(),
  voice: z.string().optional(),
});
export type VoicePreviewInput = z.infer<typeof VoicePreviewInputSchema>;

export const VoicePreviewResultSchema = z.object({
  audioPath: z.string(),
  durationMs: z.number(),
  spokenText: z.string(),
  unresolved: z.array(UnresolvedTermSchema),
  provider: VoiceEngineId,
});
export type VoicePreviewResult = z.infer<typeof VoicePreviewResultSchema>;

export const PronunciationOverrideEntrySchema = z.object({
  id: z.string(),
  scope: z.enum(['global', 'project']),
  projectId: z.string().nullable(),
  term: z.string().min(1),
  spoken: z.string().min(1),
  caseSensitive: z.boolean(),
  notes: z.string().nullable(),
  updatedAt: z.number(),
});
export type PronunciationOverrideEntry = z.infer<typeof PronunciationOverrideEntrySchema>;

export const PronListInputSchema = z.object({
  projectId: z.string().optional(),
});

export const PronUpsertInputSchema = z.object({
  scope: z.enum(['global', 'project']),
  projectId: z.string().optional(),
  term: z.string().trim().min(1).max(120),
  spoken: z.string().trim().min(1).max(200),
  caseSensitive: z.boolean().default(false),
  notes: z.string().max(400).optional(),
});
export type PronUpsertInput = z.input<typeof PronUpsertInputSchema>;

export const PronRemoveInputSchema = z.object({
  id: z.string().min(1),
});

export const EventsListInputSchema = z.object({
  projectId: z.string().min(1),
  afterId: z.number().int().min(0).optional(),
});

export interface PersistedWorkflowEvent {
  id: number;
  projectId: string;
  event: WorkflowEvent;
  at: number;
}

// Phase 5: Workflow Hydration, Library Actions, Render Results & E2E Hook
export const ProjectDuplicateInputSchema = z.object({
  projectId: z.string().min(1),
  newName: z.string().trim().min(1).max(120).optional(),
});

export const ProjectExportInputSchema = z.object({
  projectId: z.string().min(1),
  includeVideos: z.boolean().optional(),
  outPath: z.string().optional(),
});

export const RenderListInputSchema = z.object({
  projectId: z.string().min(1),
});

export const RenderOpenFolderInputSchema = z.object({
  projectId: z.string().min(1),
});

export const RenderItemInputSchema = z.object({
  projectId: z.string().min(1),
  renderId: z.string().min(1),
});
export type RenderItemInput = z.infer<typeof RenderItemInputSchema>;

export const ArtifactsListInputSchema = z.object({
  projectId: z.string().min(1),
});

export const E2eSimulateWorkflowInputSchema = z.object({
  projectId: z.string().min(1),
  events: z.array(z.unknown()).default([]),
  projectStatus: ProjectStatus.optional(),
  currentNode: NodeId.nullable().optional(),
  resetExisting: z.boolean().optional(),
  nodeRuns: z
    .array(
      z.object({
        node: NodeId,
        attempt: z.number().int().min(1),
        state: z.enum(['idle', 'running', 'waiting', 'done', 'error', 'skipped']),
        errorCode: z.string().optional(),
      }),
    )
    .optional(),
});
export type E2eSimulateWorkflowInput = z.input<typeof E2eSimulateWorkflowInputSchema>;

export interface NodeRunSummary {
  id: string;
  projectId: string;
  node: NodeId;
  attempt: number;
  state: 'idle' | 'running' | 'waiting' | 'done' | 'error' | 'skipped';
  startedAt: number | null;
  endedAt: number | null;
  errorCode: string | null;
}

export interface ArtifactSummary {
  id: string;
  projectId: string;
  kind: 'project_input' | 'brief' | 'script' | 'storyboard' | 'review';
  version: number;
  status: string | null;
  inputHash: string;
  producedBy: string | null;
  createdAt: number;
  summary?: string;
}

export interface RenderRecordSummary {
  id: string;
  projectId: string;
  format: AspectRatio;
  scriptVersion: number;
  storyboardVersion: number;
  relPath: string;
  filePath: string;
  durationMs: number | null;
  sizeBytes: number | null;
  engine: string;
  qaReportJson: string | null;
  createdAt: number;
  /** null = video mới, chưa được mở xem. */
  seenAt: number | null;
}

export interface ProjectOpenResult {
  project: ProjectSummary;
  events: PersistedWorkflowEvent[];
  nodeRuns: NodeRunSummary[];
  approvals: Approval[];
  renders: RenderRecordSummary[];
  artifacts: ArtifactSummary[];
}

// Phase 6: Diagnostics Bundle & License/Update Placeholder Hooks
export const DiagnosticItemIdSchema = z.enum(['logs', 'system', 'settings', 'events', 'fileTree']);
export type DiagnosticItemId = z.infer<typeof DiagnosticItemIdSchema>;

export const DiagnosticsPreviewInputSchema = z.object({
  projectId: z.string().optional(),
});

export const DiagnosticsExportInputSchema = z.object({
  projectId: z.string().optional(),
  includeItems: z.array(DiagnosticItemIdSchema).optional(),
  outPath: z.string().optional(),
});

export interface DiagnosticPreviewItem {
  id: DiagnosticItemId;
  summary: string;
  sizeBytes: number;
  includedByDefault: boolean;
}

export interface LicenseHooksInfo {
  appVersion: string;
  licenseState: 'placeholder_ready' | 'active';
  updateChannel: 'external_installer';
  updateCheckSupported: boolean;
  supportUrl: string;
  releaseNotesUrl: string;
  licenseKeyMask?: string;
}

export interface PromoStudioBridge {
  getAppInfo: () => Promise<IpcResult<AppInfo>>;
  getSettings: () => Promise<IpcResult<AppSettings>>;
  setSettings: (patch: AppSettingsPatch) => Promise<IpcResult<AppSettings>>;
  setSecret: (key: SecretKeyId, value: string) => Promise<IpcResult<{ saved: boolean }>>;
  hasSecret: (key: SecretKeyId) => Promise<IpcResult<{ exists: boolean }>>;
  deleteSecret: (key: SecretKeyId) => Promise<IpcResult<{ deleted: boolean }>>;
  detectClis: (opts?: { refresh?: boolean }) => Promise<IpcResult<{ clis: CliDetectEntry[] }>>;
  testCli: (input: CliTestInput) => Promise<IpcResult<CliTestResult>>;
  listCliModels: (input: CliListModelsInput) => Promise<IpcResult<CliListModelsResult>>;
  checkEnv: () => Promise<IpcResult<EnvCheckReport>>;
  listProjects: (opts?: { includeDeleted?: boolean }) => Promise<IpcResult<{ projects: ProjectSummary[] }>>;
  createProject: (input: ProjectCreateInput) => Promise<IpcResult<{ project: ProjectSummary }>>;
  openProject: (projectId: string) => Promise<IpcResult<ProjectOpenResult>>;
  deleteProject: (projectId: string, hard?: boolean) => Promise<IpcResult<{ deleted: boolean }>>;
  duplicateProject: (projectId: string, newName?: string) => Promise<IpcResult<{ project: ProjectSummary }>>;
  exportProject: (
    projectId: string,
    opts?: { includeVideos?: boolean; outPath?: string },
  ) => Promise<IpcResult<{ zipPath: string; sizeBytes: number }>>;
  listRenders: (projectId: string) => Promise<IpcResult<{ renders: RenderRecordSummary[] }>>;
  openRenderFolder: (projectId: string) => Promise<IpcResult<{ opened: boolean; folder: string }>>;
  markRenderSeen: (input: RenderItemInput) => Promise<IpcResult<{ seen: true }>>;
  deleteRender: (input: RenderItemInput) => Promise<IpcResult<{ deleted: true }>>;
  listArtifacts: (projectId: string) => Promise<IpcResult<{ artifacts: ArtifactSummary[] }>>;
  simulateWorkflowE2e: (
    input: E2eSimulateWorkflowInput,
  ) => Promise<IpcResult<{ emitted: number }>>;
  addBrief: (input: InputAddBrief) => Promise<IpcResult<IngestedSourceSummary>>;
  addImage: (input: InputAddImage) => Promise<IpcResult<IngestedSourceSummary>>;
  addUrl: (input: InputAddUrl) => Promise<IpcResult<IngestedSourceSummary>>;
  addDoc: (input: InputAddDoc) => Promise<IpcResult<IngestedSourceSummary>>;
  removeInput: (input: InputRemove) => Promise<IpcResult<{ removed: boolean }>>;
  listInputs: (projectId: string) => Promise<IpcResult<InputListResult>>;
  updateProject: (input: ProjectUpdateInput) => Promise<IpcResult<{ project: ProjectSummary }>>;
  removeBg: (input: InputRemoveBg) => Promise<IpcResult<InputRemoveBgResult>>;
  extractBrandKit: (input: InputExtractBrandKit) => Promise<IpcResult<InputExtractBrandKitResult>>;
  buildProjectInput: (input: InputBuildProjectInput) => Promise<IpcResult<InputBuildProjectInputResult>>;
  startPipeline: (projectId: string) => Promise<IpcResult<{ started: boolean }>>;
  cancelPipeline: (projectId: string) => Promise<IpcResult<{ cancelled: boolean }>>;
  resumePipeline: (projectId: string) => Promise<IpcResult<{ resumed: boolean }>>;
  retryNode: (projectId: string, node: NodeId) => Promise<IpcResult<{ retried: boolean }>>;
  getScript: (projectId: string, version?: number) => Promise<IpcResult<ScriptGetResult>>;
  updateScript: (input: ScriptUpdateInput) => Promise<IpcResult<ScriptMutateResult>>;
  approveScript: (projectId: string, version: number) => Promise<IpcResult<{ script: Script; approval: Approval }>>;
  requestScriptChanges: (
    projectId: string,
    version: number,
    comment: string,
  ) => Promise<IpcResult<{ approval: Approval }>>;
  saveManualScript: (input: ScriptUpdateInput) => Promise<IpcResult<ScriptMutateResult>>;
  getStoryboard: (projectId: string, version?: number) => Promise<IpcResult<StoryboardGetResult>>;
  updateStoryboard: (input: {
    projectId: string;
    storyboard: Storyboard;
  }) => Promise<IpcResult<StoryboardUpdateResult>>;
  approveStoryboard: (projectId: string, version: number) => Promise<IpcResult<{ approval: Approval }>>;
  requestStoryboardChanges: (
    projectId: string,
    version: number,
    comment: string,
  ) => Promise<IpcResult<{ approval: Approval }>>;
  previewVoice: (input: VoicePreviewInput) => Promise<IpcResult<VoicePreviewResult>>;
  listPronunciation: (projectId?: string) => Promise<IpcResult<{ entries: PronunciationOverrideEntry[] }>>;
  upsertPronunciation: (input: PronUpsertInput) => Promise<IpcResult<{ entry: PronunciationOverrideEntry }>>;
  removePronunciation: (id: string) => Promise<IpcResult<{ removed: boolean }>>;
  listEvents: (projectId: string, afterId?: number) => Promise<IpcResult<{ events: PersistedWorkflowEvent[] }>>;
  listLicenses: () => Promise<IpcResult<{ text: string; attribution: string }>>;
  getLicenseHooksInfo: () => Promise<IpcResult<LicenseHooksInfo>>;
  previewDiagnostics: (projectId?: string) => Promise<IpcResult<{ items: DiagnosticPreviewItem[] }>>;
  exportDiagnostics: (opts?: {
    projectId?: string;
    includeItems?: DiagnosticItemId[];
    outPath?: string;
  }) => Promise<IpcResult<{ zipPath: string; sizeBytes: number; includedItems: DiagnosticItemId[] }>>;
  pickFolder: (defaultPath?: string) => Promise<IpcResult<{ path: string | null }>>;
  pickFiles: (opts?: PickFilesInput) => Promise<IpcResult<{ filePaths: string[] }>>;
  openPath: (targetPath: string) => Promise<IpcResult<{ opened: boolean }>>;
  onSystemThemeChanged: (cb: (payload: { isDark: boolean; reducedMotion: boolean }) => void) => () => void;
  onWorkflowEvent: (cb: (event: WorkflowEvent) => void) => () => void;
}

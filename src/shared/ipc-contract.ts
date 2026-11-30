import { z } from 'zod';
import { AspectRatio, Lang, NodeId } from './schemas/common';
import type { IpcResult } from './errors';
import { IPC_CHANNELS } from './ipc-channels';
import type { WorkflowEvent } from './workflow';

export { IPC_CHANNELS };

export const CliId = z.enum(['agy', 'claude', 'codex']);
export type CliId = z.infer<typeof CliId>;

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
  cliTimeoutSec: z.number().int().min(30).max(900),
  voiceEngine: VoiceEngineId,
  voiceSpeed: z.number().min(0.8).max(1.3),
  reviewStoryboard: z.boolean(),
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
  durationSec: z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(90)]),
  tone: z.enum(['friendly', 'professional', 'energetic', 'luxury', 'playful']).default('friendly'),
  themeId: z.string().default('midnight-indigo'),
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

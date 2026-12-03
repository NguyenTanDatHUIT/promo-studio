import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  AppSettingsPatchSchema,
  AppSettingsSchema,
  type AppSettings,
  type AppSettingsPatch,
} from '../../../shared/ipc-contract';
import type { Lang } from '../../../shared/schemas/common';
import { withTransaction } from '../client';

const SETTINGS_KEY = 'app_settings';

export function buildDefaultSettings(systemLocale = 'vi'): AppSettings {
  const uiLanguage: Lang = systemLocale.toLowerCase().startsWith('vi') ? 'vi' : 'en';
  const defaultProjectsDir = path.join(os.homedir(), 'Documents', 'PromoStudio', 'Projects');

  return {
    uiLanguage,
    theme: 'system',
    projectsDir: defaultProjectsDir,
    defaultCli: null,
    agentAssignments: {
      strategist: { cli: null },
      scriptwriter: { cli: null },
      script_review: { cli: null },
      storyboarder: { cli: null },
      storyboard_review: { cli: null },
      visual_qa: { cli: null },
    },
    cliCustomPaths: {},
    defaultModels: {},
    openAiCompat: {
      preset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      supportsImages: false,
    },
    enableVisualQa: true,
    renderQuality: 'full',
    cliTimeoutSec: 300,
    voiceEngine: 'edge',
    voiceSpeed: 1.0,
    voiceAutoFallback: false,
    voiceEnglishMode: 'auto_english',
    voiceNumberStyle: { four: 'tu', zero: 'linh', thousand: 'nghin' },
    reviewStoryboard: true,
    autoApproveAll: false,
    reduceMotion: 'system',
    logLevel: 'info',
    onboardingCompleted: false,
    lastEnvCheckAt: null,
  };
}

export class SettingsRepo {
  private readonly db: DatabaseSync;
  private readonly defaults: AppSettings;

  constructor(db: DatabaseSync, systemLocale = 'vi') {
    this.db = db;
    this.defaults = buildDefaultSettings(systemLocale);
  }

  get(): AppSettings {
    const row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get(SETTINGS_KEY) as { value_json: string } | undefined;

    if (!row) {
      return this.defaults;
    }

    try {
      const raw = JSON.parse(row.value_json) as Record<string, unknown>;
      const merged = {
        ...this.defaults,
        ...raw,
        agentAssignments: {
          ...this.defaults.agentAssignments,
          ...((raw.agentAssignments as Record<string, unknown> | undefined) ?? {}),
        },
        cliCustomPaths: {
          ...this.defaults.cliCustomPaths,
          ...((raw.cliCustomPaths as Record<string, unknown> | undefined) ?? {}),
        },
        defaultModels: {
          ...this.defaults.defaultModels,
          ...((raw.defaultModels as Record<string, unknown> | undefined) ?? {}),
        },
        openAiCompat: {
          ...this.defaults.openAiCompat,
          ...((raw.openAiCompat as Record<string, unknown> | undefined) ?? {}),
        },
        voiceNumberStyle: {
          ...this.defaults.voiceNumberStyle,
          ...((raw.voiceNumberStyle as Record<string, unknown> | undefined) ?? {}),
        },
      };
      const parsed = AppSettingsSchema.safeParse(merged);
      return parsed.success ? parsed.data : this.defaults;
    } catch {
      return this.defaults;
    }
  }

  set(patch: AppSettingsPatch): AppSettings {
    const validPatch = AppSettingsPatchSchema.parse(patch);
    const current = this.get();

    const nextAssignments = { ...current.agentAssignments };
    if (validPatch.agentAssignments) {
      for (const role of Object.keys(validPatch.agentAssignments) as Array<
        keyof typeof current.agentAssignments
      >) {
        const rolePatch = validPatch.agentAssignments[role];
        if (!rolePatch) continue;
        const merged = { ...nextAssignments[role] };
        if (rolePatch.cli !== undefined) merged.cli = rolePatch.cli;
        if (rolePatch.model === null || rolePatch.model === '') {
          delete merged.model;
        } else if (rolePatch.model !== undefined) {
          const trimmed = rolePatch.model.trim();
          if (trimmed) merged.model = trimmed;
          else delete merged.model;
        }
        if (rolePatch.effort === null) {
          delete merged.effort;
        } else if (rolePatch.effort !== undefined) {
          merged.effort = rolePatch.effort;
        }
        nextAssignments[role] = merged;
      }
    }

    const nextCustomPaths = { ...current.cliCustomPaths };
    if (validPatch.cliCustomPaths) {
      for (const cliId of ['agy', 'claude', 'codex'] as const) {
        const val = validPatch.cliCustomPaths[cliId];
        if (val === undefined) continue;
        if (val === null || val.trim() === '') {
          delete nextCustomPaths[cliId];
        } else {
          nextCustomPaths[cliId] = val.trim();
        }
      }
    }

    const nextDefaultModels = { ...current.defaultModels };
    if (validPatch.defaultModels) {
      for (const cliId of ['agy', 'claude', 'codex', 'openai_compat'] as const) {
        const val = validPatch.defaultModels[cliId];
        if (val === undefined) continue;
        if (val === null || val.trim() === '') {
          delete nextDefaultModels[cliId];
        } else {
          nextDefaultModels[cliId] = val.trim();
        }
      }
    }

    const nextOpenAiCompat = {
      ...current.openAiCompat,
      ...(validPatch.openAiCompat ?? {}),
    };
    if (validPatch.openAiCompat?.baseUrl !== undefined) {
      nextOpenAiCompat.baseUrl = validPatch.openAiCompat.baseUrl.trim();
    }

    const {
      agentAssignments: _aa,
      cliCustomPaths: _cp,
      defaultModels: _dm,
      openAiCompat: _oac,
      voiceId: rawVoiceId,
      voiceNumberStyle: rawNumberStyle,
      ...scalarPatch
    } = validPatch;
    const nextVoiceId =
      rawVoiceId === null || rawVoiceId === ''
        ? undefined
        : rawVoiceId !== undefined
          ? rawVoiceId.trim()
          : current.voiceId;
    const next: AppSettings = AppSettingsSchema.parse({
      ...current,
      ...scalarPatch,
      ...(nextVoiceId ? { voiceId: nextVoiceId } : { voiceId: undefined }),
      voiceNumberStyle: {
        ...current.voiceNumberStyle,
        ...(rawNumberStyle ?? {}),
      },
      agentAssignments: nextAssignments,
      cliCustomPaths: nextCustomPaths,
      defaultModels: nextDefaultModels,
      openAiCompat: nextOpenAiCompat,
    });

    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO settings (key, value_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET
             value_json = excluded.value_json,
             updated_at = excluded.updated_at`,
        )
        .run(SETTINGS_KEY, JSON.stringify(next), now);
    });

    return next;
  }
}

import { useEffect, useState } from 'react';
import type {
  AgentAssignmentPatch,
  AgentRoleId,
  CliId,
  EffortLevel,
  OpenAiCompatPreset,
} from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import {
  EFFORT_LABEL_KEYS,
  OPENAI_PRESET_LABEL_KEYS,
  ROLE_LABEL_KEYS,
} from '../../i18n/keys';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

const CLI_IDS: readonly CliId[] = ['agy', 'claude', 'codex', 'openai_compat'] as const;
const BINARY_CLI_IDS = ['agy', 'claude', 'codex'] as const;
type BinaryCliId = (typeof BINARY_CLI_IDS)[number];

const CLI_LABEL: Record<CliId, string> = {
  agy: 'AGY',
  claude: 'Claude Code',
  codex: 'Codex CLI',
  openai_compat: 'OpenAI-Compatible API',
};

const OPENAI_PRESETS: readonly OpenAiCompatPreset[] = [
  'deepseek',
  'openrouter',
  'gemini',
  'groq',
  'ollama',
  'custom',
] as const;

const OPENAI_PRESET_DEFAULTS: Record<
  OpenAiCompatPreset,
  { baseUrl: string; defaultModel: string; models: readonly string[] }
> = {
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat',
    models: [
      'deepseek/deepseek-chat',
      'deepseek/deepseek-r1',
      'anthropic/claude-sonnet-4',
      'openai/gpt-4.1-mini',
      'google/gemini-2.5-flash',
    ],
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'],
  },
  ollama: {
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:7b',
    models: ['qwen2.5:7b', 'qwen2.5:14b', 'llama3.2:latest', 'deepseek-r1:8b'],
  },
  custom: {
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: '',
    models: ['deepseek-chat', 'gpt-4.1-mini', 'qwen2.5:7b'],
  },
};

const LOCAL_FALLBACK_MODELS: Record<BinaryCliId, readonly string[]> = {
  claude: ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5'],
  codex: ['gpt-5.3-codex', 'gpt-5.2-codex', 'gpt-5-mini', 'o3'],
  agy: ['gemini-2.5-pro', 'gemini-2.5-flash', 'claude-sonnet-4-6'],
};

const AGENT_ROLES: readonly AgentRoleId[] = [
  'strategist',
  'scriptwriter',
  'script_review',
  'storyboarder',
  'storyboard_review',
  'visual_qa',
] as const;

const EFFORT_LEVELS: readonly EffortLevel[] = ['low', 'medium', 'high'] as const;

function isLocalUrlText(url: string): boolean {
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function AiSettingsTab() {
  const { t, tError } = useT();
  const settings = useAppStore((s) => s.settings);
  const detectedClis = useAppStore((s) => s.detectedClis);
  const detectingClis = useAppStore((s) => s.detectingClis);
  const cliTests = useAppStore((s) => s.cliTests);
  const cliModels = useAppStore((s) => s.cliModels);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const detectClis = useAppStore((s) => s.detectClis);
  const testCli = useAppStore((s) => s.testCli);
  const listCliModels = useAppStore((s) => s.listCliModels);
  const addToast = useAppStore((s) => s.addToast);

  const [pathDrafts, setPathDrafts] = useState<Partial<Record<BinaryCliId, string>>>({});
  const [defaultModelDrafts, setDefaultModelDrafts] = useState<Partial<Record<CliId, string>>>({});
  const [modelDrafts, setModelDrafts] = useState<Partial<Record<AgentRoleId, string>>>({});
  const [timeoutDraft, setTimeoutDraft] = useState<string>('');
  const [baseUrlDraft, setBaseUrlDraft] = useState<string>('');
  const [hasOpenAiKey, setHasOpenAiKey] = useState(false);
  const [openAiKeyDraft, setOpenAiKeyDraft] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);

  useEffect(() => {
    if (!settings) {
      return;
    }
    setPathDrafts({
      agy: settings.cliCustomPaths.agy ?? '',
      claude: settings.cliCustomPaths.claude ?? '',
      codex: settings.cliCustomPaths.codex ?? '',
    });
    setDefaultModelDrafts({
      agy: settings.defaultModels?.agy ?? '',
      claude: settings.defaultModels?.claude ?? '',
      codex: settings.defaultModels?.codex ?? '',
      openai_compat: settings.defaultModels?.openai_compat ?? '',
    });
    setModelDrafts({
      strategist: settings.agentAssignments.strategist.model ?? '',
      scriptwriter: settings.agentAssignments.scriptwriter.model ?? '',
      script_review: settings.agentAssignments.script_review.model ?? '',
      storyboarder: settings.agentAssignments.storyboarder.model ?? '',
      storyboard_review: settings.agentAssignments.storyboard_review.model ?? '',
      visual_qa: settings.agentAssignments.visual_qa.model ?? '',
    });
    setTimeoutDraft(String(settings.cliTimeoutSec));
    setBaseUrlDraft(settings.openAiCompat?.baseUrl ?? 'https://api.deepseek.com/v1');
  }, [settings]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await ipc.hasSecret('openai_compat');
      if (active && res.ok) {
        setHasOpenAiKey(res.data.exists);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!settings) {
    return null;
  }

  const getModelSuggestions = (cliId: CliId): readonly string[] => {
    const loaded = cliModels[cliId]?.models;
    if (loaded && loaded.length > 0) {
      return loaded;
    }
    if (cliId === 'openai_compat') {
      const preset = settings.openAiCompat?.preset ?? 'deepseek';
      return OPENAI_PRESET_DEFAULTS[preset].models;
    }
    return LOCAL_FALLBACK_MODELS[cliId];
  };

  const updateAssignment = (role: AgentRoleId, patch: AgentAssignmentPatch) => {
    void updateSettings({ agentAssignments: { [role]: patch } }, true);
  };

  const commitCliPath = (cliId: BinaryCliId) => {
    const trimmed = (pathDrafts[cliId] ?? '').trim();
    const saved = settings.cliCustomPaths[cliId] ?? '';
    if (trimmed === saved) {
      return;
    }
    void updateSettings(
      {
        cliCustomPaths: {
          ...settings.cliCustomPaths,
          [cliId]: trimmed,
        },
      },
      true,
    );
  };

  const commitDefaultModel = (cliId: CliId) => {
    const trimmed = (defaultModelDrafts[cliId] ?? '').trim();
    const saved = settings.defaultModels?.[cliId] ?? '';
    if (trimmed === saved) {
      return;
    }
    void updateSettings(
      {
        defaultModels: {
          [cliId]: trimmed || null,
        },
      },
      true,
    );
  };

  const commitRoleModel = (role: AgentRoleId) => {
    const trimmed = (modelDrafts[role] ?? '').trim();
    const saved = settings.agentAssignments[role].model ?? '';
    if (trimmed === saved) {
      return;
    }
    updateAssignment(role, { model: trimmed });
  };

  const commitTimeout = () => {
    const parsed = Number(timeoutDraft);
    if (Number.isNaN(parsed) || parsed < 30 || parsed > 900) {
      setTimeoutDraft(String(settings.cliTimeoutSec));
      return;
    }
    const rounded = Math.round(parsed);
    if (rounded === settings.cliTimeoutSec) {
      setTimeoutDraft(String(rounded));
      return;
    }
    void updateSettings({ cliTimeoutSec: rounded }, true);
  };

  const handlePresetChange = (preset: OpenAiCompatPreset) => {
    const presetCfg = OPENAI_PRESET_DEFAULTS[preset];
    if (preset === 'custom') {
      void updateSettings({ openAiCompat: { preset } }, true).then(() => {
        void detectClis(true);
      });
      return;
    }
    setBaseUrlDraft(presetCfg.baseUrl);
    setDefaultModelDrafts((prev) => ({ ...prev, openai_compat: presetCfg.defaultModel }));
    void updateSettings(
      {
        openAiCompat: {
          preset,
          baseUrl: presetCfg.baseUrl,
        },
        defaultModels: {
          openai_compat: presetCfg.defaultModel,
        },
      },
      true,
    ).then(() => {
      void detectClis(true);
    });
  };

  const commitBaseUrl = () => {
    const trimmed = baseUrlDraft.trim();
    const saved = settings.openAiCompat.baseUrl;
    if (!trimmed) {
      setBaseUrlDraft(saved);
      return;
    }
    if (trimmed === saved) {
      return;
    }
    void updateSettings({ openAiCompat: { baseUrl: trimmed } }, true).then(() => {
      void detectClis(true);
    });
  };

  const handleSaveOpenAiKey = async () => {
    const val = openAiKeyDraft.trim();
    if (!val) return;
    setKeyBusy(true);
    const res = await ipc.setSecret('openai_compat', val);
    setKeyBusy(false);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    setOpenAiKeyDraft('');
    setHasOpenAiKey(true);
    addToast({ tone: 'success', title: t('settings.voice.apiKeySavedToast') });
    void detectClis(true);
  };

  const handleDeleteOpenAiKey = async () => {
    setKeyBusy(true);
    const res = await ipc.deleteSecret('openai_compat');
    setKeyBusy(false);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    setHasOpenAiKey(false);
    addToast({ tone: 'info', title: t('settings.voice.apiKeyDeletedToast') });
    void detectClis(true);
  };

  const handleFetchOpenAiModels = async () => {
    const res = await listCliModels({
      cliId: 'openai_compat',
      baseUrl: baseUrlDraft.trim() || settings.openAiCompat.baseUrl,
    });
    if (res) {
      addToast({
        tone: res.source === 'remote' ? 'success' : 'info',
        title:
          res.source === 'remote'
            ? t('settings.ai.modelsLoadedRemote', { n: res.models.length })
            : t('settings.ai.modelsLoadedPreset', { n: res.models.length }),
      });
    }
  };

  const visualQaCliId = settings.agentAssignments.visual_qa.cli ?? settings.defaultCli;
  const visualQaCli = visualQaCliId
    ? detectedClis.find((entry) => entry.id === visualQaCliId)
    : undefined;
  const visualQaUnsupported = Boolean(visualQaCli && !visualQaCli.supportsImages);

  const openAiDetected = detectedClis.find((entry) => entry.id === 'openai_compat');
  const openAiTestState = cliTests.openai_compat;
  const openAiModelsState = cliModels.openai_compat;
  const openAiIsLocal = isLocalUrlText(baseUrlDraft || settings.openAiCompat.baseUrl);

  return (
    <div className="stack-lg">
      {CLI_IDS.map((cliId) => (
        <datalist key={cliId} id={`models-${cliId}`}>
          {getModelSuggestions(cliId).map((modelId) => (
            <option key={modelId} value={modelId} />
          ))}
        </datalist>
      ))}

      <ErrorBanner tone="info" message={t('settings.ai.terms')} />

      <Card
        title={t('settings.ai.detectedClis')}
        actions={
          <Button
            size="sm"
            loading={detectingClis}
            onClick={() => {
              void detectClis(true);
            }}
          >
            <Icon name="refresh" size={15} />
            <span>{t('onboarding.s2.rescan')}</span>
          </Button>
        }
      >
        <div className="stack-md">
          <div className="field">
            <label htmlFor="settings-default-cli" className="field__label">
              {t('settings.ai.default')}
            </label>
            <select
              id="settings-default-cli"
              className="select"
              value={settings.defaultCli ?? ''}
              onChange={(event) => {
                const value = event.target.value;
                void updateSettings(
                  { defaultCli: value ? (value as CliId) : null },
                  true,
                );
              }}
            >
              <option value="">{t('common.no')}</option>
              {CLI_IDS.map((cliId) => (
                <option key={cliId} value={cliId}>
                  {CLI_LABEL[cliId]}
                </option>
              ))}
            </select>
            <span className="field__hint">{t('settings.ai.defaultDesc')}</span>
          </div>

          <div className="stack-md">
            {BINARY_CLI_IDS.map((cliId) => {
              const detected = detectedClis.find((entry) => entry.id === cliId);
              const testState = cliTests[cliId];
              const draftPath = pathDrafts[cliId] ?? '';
              const draftDefaultModel = defaultModelDrafts[cliId] ?? '';

              return (
                <div key={cliId} className="card stack-sm">
                  <div className="row-between">
                    <div className="row-wrap">
                      <strong>{CLI_LABEL[cliId]}</strong>
                      {detected?.found ? (
                        <StatusBadge tone="success">
                          {detected.version
                            ? t('onboarding.s2.statusFound', { version: detected.version })
                            : t('onboarding.s2.statusFoundNoVer')}
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="danger">
                          {t('onboarding.s2.statusMissing')}
                        </StatusBadge>
                      )}
                    </div>

                    <Button
                      size="sm"
                      loading={testState?.status === 'testing'}
                      onClick={() => {
                        void testCli({
                          cliId,
                          path: draftPath.trim() || detected?.path,
                          model: draftDefaultModel.trim() || undefined,
                        });
                      }}
                    >
                      {testState?.status === 'testing'
                        ? t('settings.ai.testing')
                        : t('settings.ai.testBtn')}
                    </Button>
                  </div>

                  <div className="field">
                    <label htmlFor={`cli-path-${cliId}`} className="field__hint">
                      {t('onboarding.s2.customPath')}
                    </label>
                    <input
                      id={`cli-path-${cliId}`}
                      className="input mono"
                      value={draftPath}
                      placeholder={detected?.path ?? t('settings.ai.cliPathPlaceholder')}
                      onChange={(event) => {
                        const value = event.target.value;
                        setPathDrafts((prev) => ({ ...prev, [cliId]: value }));
                      }}
                      onBlur={() => commitCliPath(cliId)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.currentTarget.blur();
                        }
                      }}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor={`cli-default-model-${cliId}`} className="field__hint">
                      {t('settings.ai.defaultModelLabel')}
                    </label>
                    <input
                      id={`cli-default-model-${cliId}`}
                      className="input mono"
                      list={`models-${cliId}`}
                      value={draftDefaultModel}
                      placeholder={t('settings.ai.defaultModelPlaceholder')}
                      onChange={(event) => {
                        const value = event.target.value;
                        setDefaultModelDrafts((prev) => ({ ...prev, [cliId]: value }));
                      }}
                      onBlur={() => commitDefaultModel(cliId)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.currentTarget.blur();
                        }
                      }}
                    />
                  </div>

                  {testState?.status === 'ok' && testState.result && (
                    <StatusBadge tone="success">
                      {t('settings.ai.testJsonOk', {
                        ms: Math.round(testState.result.latencyMs),
                      })}
                    </StatusBadge>
                  )}
                  {testState?.status === 'fail' && (
                    <ErrorBanner
                      tone="danger"
                      code={testState.error?.code}
                      params={testState.error?.params}
                      message={
                        testState.error
                          ? undefined
                          : t('settings.ai.testJsonBad', {
                              ms: Math.round(testState.result?.latencyMs ?? 0),
                            })
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      <Card
        title={t('settings.ai.openAiCompatTitle')}
        subtitle={t('settings.ai.openAiCompatDesc')}
        actions={
          <div className="row-wrap">
            {openAiDetected?.found ? (
              openAiDetected.loggedIn === false ? (
                <StatusBadge tone="warning">{t('settings.ai.statusNeedsKey')}</StatusBadge>
              ) : (
                <StatusBadge tone="success">
                  {t('settings.ai.statusReady', { preset: settings.openAiCompat.preset })}
                </StatusBadge>
              )
            ) : (
              <StatusBadge tone="danger">{t('onboarding.s2.statusMissing')}</StatusBadge>
            )}
            <Button
              size="sm"
              loading={openAiTestState?.status === 'testing'}
              onClick={() => {
                void testCli({
                  cliId: 'openai_compat',
                  model: (defaultModelDrafts.openai_compat ?? '').trim() || undefined,
                });
              }}
            >
              {openAiTestState?.status === 'testing'
                ? t('settings.ai.testing')
                : t('settings.ai.testBtn')}
            </Button>
          </div>
        }
      >
        <div className="stack-md">
          <div className="grid-2">
            <div className="field">
              <label htmlFor="openai-compat-preset" className="field__label">
                {t('settings.ai.presetLabel')}
              </label>
              <select
                id="openai-compat-preset"
                className="select"
                value={settings.openAiCompat.preset}
                onChange={(event) => {
                  handlePresetChange(event.target.value as OpenAiCompatPreset);
                }}
              >
                {OPENAI_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {t(OPENAI_PRESET_LABEL_KEYS[preset])}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="openai-compat-base-url" className="field__label">
                {t('settings.ai.baseUrlLabel')}
              </label>
              <input
                id="openai-compat-base-url"
                className="input mono"
                value={baseUrlDraft}
                placeholder={t('settings.ai.baseUrlPlaceholder')}
                onChange={(event) => setBaseUrlDraft(event.target.value)}
                onBlur={commitBaseUrl}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur();
                  }
                }}
              />
            </div>
          </div>

          <div className="field">
            <div className="row-between">
              <label htmlFor="openai-compat-api-key" className="field__label">
                {t('settings.ai.apiKeyLabel')}
              </label>
              <StatusBadge tone={hasOpenAiKey ? 'success' : openAiIsLocal ? 'info' : 'warning'}>
                {hasOpenAiKey
                  ? t('settings.voice.apiKeySaved')
                  : t('settings.voice.apiKeyNotSet')}
              </StatusBadge>
            </div>
            <div className="row-wrap">
              <input
                id="openai-compat-api-key"
                type="password"
                className="input mono"
                value={openAiKeyDraft}
                placeholder={t('settings.voice.apiKeyPlaceholder')}
                onChange={(event) => setOpenAiKeyDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && openAiKeyDraft.trim()) {
                    void handleSaveOpenAiKey();
                  }
                }}
              />
              <Button
                size="sm"
                loading={keyBusy}
                disabled={!openAiKeyDraft.trim()}
                onClick={() => {
                  void handleSaveOpenAiKey();
                }}
              >
                {t('settings.voice.apiKeySave')}
              </Button>
              {hasOpenAiKey && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={keyBusy}
                  onClick={() => {
                    void handleDeleteOpenAiKey();
                  }}
                >
                  {t('settings.voice.apiKeyDelete')}
                </Button>
              )}
            </div>
            {openAiIsLocal && (
              <span className="field__hint">{t('settings.ai.apiKeyLocalHint')}</span>
            )}
          </div>

          <div className="field">
            <label htmlFor="cli-default-model-openai_compat" className="field__label">
              {t('settings.ai.defaultModelLabel')}
            </label>
            <div className="row-wrap">
              <input
                id="cli-default-model-openai_compat"
                className="input mono"
                list="models-openai_compat"
                value={defaultModelDrafts.openai_compat ?? ''}
                placeholder={OPENAI_PRESET_DEFAULTS[settings.openAiCompat.preset].defaultModel || t('settings.ai.defaultModelPlaceholder')}
                onChange={(event) => {
                  const value = event.target.value;
                  setDefaultModelDrafts((prev) => ({ ...prev, openai_compat: value }));
                }}
                onBlur={() => commitDefaultModel('openai_compat')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur();
                  }
                }}
              />
              <Button
                size="sm"
                variant="secondary"
                loading={Boolean(openAiModelsState?.loading)}
                onClick={() => {
                  void handleFetchOpenAiModels();
                }}
              >
                <Icon name="refresh" size={14} />
                <span>
                  {openAiModelsState?.loading
                    ? t('settings.ai.fetchingModels')
                    : t('settings.ai.fetchModels')}
                </span>
              </Button>
            </div>
          </div>

          <div className="switch-row">
            <div className="stack-xs">
              <strong id="label-openai-supports-images">
                {t('settings.ai.supportsImagesLabel')}
              </strong>
              <span className="field__hint">{t('settings.ai.supportsImagesHint')}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.openAiCompat.supportsImages}
              aria-labelledby="label-openai-supports-images"
              className="switch"
              onClick={() => {
                void updateSettings(
                  {
                    openAiCompat: {
                      supportsImages: !settings.openAiCompat.supportsImages,
                    },
                  },
                  true,
                ).then(() => {
                  void detectClis(true);
                });
              }}
            >
              <span className="switch__thumb" />
            </button>
          </div>

          {openAiTestState?.status === 'ok' && openAiTestState.result && (
            <StatusBadge tone="success">
              {t('settings.ai.testJsonOk', {
                ms: Math.round(openAiTestState.result.latencyMs),
              })}
            </StatusBadge>
          )}
          {openAiTestState?.status === 'fail' && (
            <ErrorBanner
              tone="danger"
              code={openAiTestState.error?.code}
              params={openAiTestState.error?.params}
              message={
                openAiTestState.error
                  ? undefined
                  : t('settings.ai.testJsonBad', {
                      ms: Math.round(openAiTestState.result?.latencyMs ?? 0),
                    })
              }
            />
          )}
        </div>
      </Card>

      <Card title={t('settings.ai.perStep')}>
        <div className="stack-md">
          {visualQaUnsupported && (
            <ErrorBanner tone="warning" message={t('settings.ai.noImage')} />
          )}

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('settings.ai.taskColumn')}</th>
                  <th>{t('settings.ai.cliColumn')}</th>
                  <th>{t('settings.ai.modelColumn')}</th>
                  <th>{t('settings.ai.effortColumn')}</th>
                </tr>
              </thead>
              <tbody>
                {AGENT_ROLES.map((role) => {
                  const assignment = settings.agentAssignments[role];
                  const draftModel = modelDrafts[role] ?? '';
                  const effectiveCliId = assignment.cli ?? settings.defaultCli;
                  const providerDefaultModel = effectiveCliId
                    ? settings.defaultModels?.[effectiveCliId]?.trim()
                    : undefined;
                  const modelPlaceholder = providerDefaultModel
                    ? t('settings.ai.defaultModelPlaceholderWith', { model: providerDefaultModel })
                    : t('settings.ai.modelPlaceholder');

                  return (
                    <tr key={role}>
                      <td>
                        <label htmlFor={`role-cli-${role}`}>
                          <strong>{t(ROLE_LABEL_KEYS[role])}</strong>
                        </label>
                      </td>
                      <td>
                        <select
                          id={`role-cli-${role}`}
                          className="select"
                          value={assignment.cli ?? ''}
                          onChange={(event) => {
                            const val = event.target.value;
                            updateAssignment(role, {
                              cli: val ? (val as CliId) : null,
                            });
                          }}
                        >
                          <option value="">{t('settings.ai.useDefault')}</option>
                          {CLI_IDS.map((cliId) => (
                            <option key={cliId} value={cliId}>
                              {CLI_LABEL[cliId]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          aria-label={`${t(ROLE_LABEL_KEYS[role])} — ${t('settings.ai.modelColumn')}`}
                          className="input mono"
                          list={effectiveCliId ? `models-${effectiveCliId}` : undefined}
                          value={draftModel}
                          placeholder={modelPlaceholder}
                          onChange={(event) => {
                            const val = event.target.value;
                            setModelDrafts((prev) => ({ ...prev, [role]: val }));
                          }}
                          onBlur={() => commitRoleModel(role)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.currentTarget.blur();
                            }
                          }}
                        />
                      </td>
                      <td>
                        <select
                          aria-label={`${t(ROLE_LABEL_KEYS[role])} — ${t('settings.ai.effortColumn')}`}
                          className="select"
                          value={assignment.effort ?? ''}
                          onChange={(event) => {
                            const val = event.target.value;
                            updateAssignment(role, {
                              effort: val ? (val as EffortLevel) : null,
                            });
                          }}
                        >
                          <option value="">{t('settings.ai.useDefault')}</option>
                          {EFFORT_LEVELS.map((effort) => (
                            <option key={effort} value={effort}>
                              {t(EFFORT_LABEL_KEYS[effort])}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="field">
            <label htmlFor="cli-timeout-sec" className="field__label">
              {t('settings.ai.timeoutLabel')}
            </label>
            <input
              id="cli-timeout-sec"
              type="number"
              min={30}
              max={900}
              step={10}
              className="input tabular-nums"
              value={timeoutDraft}
              onChange={(event) => setTimeoutDraft(event.target.value)}
              onBlur={commitTimeout}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur();
                }
              }}
            />
            <span className="field__hint">{t('settings.ai.timeoutHint')}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}

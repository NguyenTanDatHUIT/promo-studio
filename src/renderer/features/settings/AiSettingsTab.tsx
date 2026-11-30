import { useEffect, useState } from 'react';
import type {
  AgentAssignment,
  AgentRoleId,
  CliId,
  EffortLevel,
} from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { EFFORT_LABEL_KEYS, ROLE_LABEL_KEYS } from '../../i18n/keys';
import { useAppStore } from '../../store/appStore';

const CLI_IDS: readonly CliId[] = ['agy', 'claude', 'codex'] as const;

const CLI_LABEL: Record<CliId, string> = {
  agy: 'AGY',
  claude: 'Claude Code',
  codex: 'Codex CLI',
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

export function AiSettingsTab() {
  const { t } = useT();
  const settings = useAppStore((s) => s.settings);
  const detectedClis = useAppStore((s) => s.detectedClis);
  const detectingClis = useAppStore((s) => s.detectingClis);
  const cliTests = useAppStore((s) => s.cliTests);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const detectClis = useAppStore((s) => s.detectClis);
  const testCli = useAppStore((s) => s.testCli);

  const [pathDrafts, setPathDrafts] = useState<Partial<Record<CliId, string>>>({});
  const [modelDrafts, setModelDrafts] = useState<Partial<Record<AgentRoleId, string>>>({});
  const [timeoutDraft, setTimeoutDraft] = useState<string>('');

  useEffect(() => {
    if (!settings) {
      return;
    }
    setPathDrafts({
      agy: settings.cliCustomPaths.agy ?? '',
      claude: settings.cliCustomPaths.claude ?? '',
      codex: settings.cliCustomPaths.codex ?? '',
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
  }, [settings]);

  if (!settings) {
    return null;
  }

  const updateAssignment = (role: AgentRoleId, patch: Partial<AgentAssignment>) => {
    const current = settings.agentAssignments[role];
    const nextAssignments: Record<AgentRoleId, AgentAssignment> = {
      ...settings.agentAssignments,
      [role]: {
        ...current,
        ...patch,
      },
    };
    void updateSettings({ agentAssignments: nextAssignments }, true);
  };

  const commitCliPath = (cliId: CliId) => {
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

  const visualQaCliId = settings.agentAssignments.visual_qa.cli ?? settings.defaultCli;
  const visualQaCli = visualQaCliId
    ? detectedClis.find((entry) => entry.id === visualQaCliId)
    : undefined;
  const visualQaUnsupported = Boolean(visualQaCli && !visualQaCli.supportsImages);

  return (
    <div className="stack-lg">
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
            {CLI_IDS.map((cliId) => {
              const detected = detectedClis.find((entry) => entry.id === cliId);
              const testState = cliTests[cliId];
              const draftPath = pathDrafts[cliId] ?? '';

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
                          value={draftModel}
                          placeholder={t('settings.ai.modelPlaceholder')}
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
                          value={assignment.effort ?? 'medium'}
                          onChange={(event) => {
                            updateAssignment(role, {
                              effort: event.target.value as EffortLevel,
                            });
                          }}
                        >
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

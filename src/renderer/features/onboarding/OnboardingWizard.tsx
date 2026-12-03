import { useMemo, useState } from 'react';
import type { CliId, ThemeMode, VoiceEngineId } from '@shared/ipc-contract';
import {
  Button,
  Card,
  ErrorBanner,
  Icon,
  StatusBadge,
  Stepper,
  type StepperStep,
} from '../../components';
import { useT } from '../../i18n';
import { THEME_LABEL_KEYS, VOICE_DESC_KEYS, VOICE_LABEL_KEYS } from '../../i18n/keys';
import { useAppStore } from '../../store/appStore';
import { EnvCheckPanel } from './EnvCheckPanel';

const CLI_DISPLAY_NAME: Record<CliId, string> = {
  agy: 'AGY',
  claude: 'Claude Code',
  codex: 'Codex CLI',
  openai_compat: 'OpenAI-Compatible API',
};

const THEME_OPTIONS: readonly ThemeMode[] = ['light', 'dark', 'system'] as const;
const VOICE_OPTIONS: readonly VoiceEngineId[] = ['edge', 'vieneu', 'elevenlabs', 'mock'] as const;

export function OnboardingWizard() {
  const { t, lang } = useT();
  const settings = useAppStore((s) => s.settings);
  const detectedClis = useAppStore((s) => s.detectedClis);
  const detectingClis = useAppStore((s) => s.detectingClis);
  const cliTests = useAppStore((s) => s.cliTests);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const detectClis = useAppStore((s) => s.detectClis);
  const testCli = useAppStore((s) => s.testCli);
  const pickProjectsFolder = useAppStore((s) => s.pickProjectsFolder);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);

  const [stepIndex, setStepIndex] = useState(0);
  const [finishing, setFinishing] = useState(false);

  const steps: readonly StepperStep[] = useMemo(
    () => [
      { id: 's1', label: t('onboarding.s1.title') },
      { id: 's2', label: t('onboarding.s2.title') },
      { id: 's3', label: t('onboarding.s3.title') },
      { id: 's4', label: t('onboarding.s4.title') },
    ],
    [t],
  );

  if (!settings) {
    return null;
  }

  const foundNames = detectedClis
    .filter((entry) => entry.found && entry.loggedIn !== false)
    .map((entry) => CLI_DISPLAY_NAME[entry.id]);

  const finishOnboarding = async () => {
    setFinishing(true);
    const ok = await updateSettings({ onboardingCompleted: true });
    setFinishing(false);
    if (ok) {
      setOnboardingOpen(false);
    }
  };

  return (
    <div className="onboarding-shell">
      <div className="onboarding-card stack-lg">
        <Card
          title={t('onboarding.title')}
          subtitle={t('onboarding.subtitle')}
          actions={
            <StatusBadge tone="info" icon="sparkles">
              {t('onboarding.step', { current: stepIndex + 1, total: steps.length })}
            </StatusBadge>
          }
        >
          <div className="stack-xl">
            <Stepper
              steps={steps}
              currentIndex={stepIndex}
              onStepClick={(idx) => setStepIndex(idx)}
              ariaLabel={t('onboarding.title')}
            />

            {stepIndex === 0 && (
              <div className="stack-lg">
                <div>
                  <h3>{t('onboarding.s1.title')}</h3>
                  <p className="muted prose-limit">{t('onboarding.s1.desc')}</p>
                </div>

                <div className="field">
                  <span className="field__label">{t('lang.label')}</span>
                  <div className="segmented" role="group" aria-label={t('lang.label')}>
                    <button
                      type="button"
                      className="segmented__btn"
                      aria-pressed={lang === 'vi'}
                      onClick={() => {
                        void updateSettings({ uiLanguage: 'vi' });
                      }}
                    >
                      {t('lang.vi')}
                    </button>
                    <button
                      type="button"
                      className="segmented__btn"
                      aria-pressed={lang === 'en'}
                      onClick={() => {
                        void updateSettings({ uiLanguage: 'en' });
                      }}
                    >
                      {t('lang.en')}
                    </button>
                  </div>
                </div>

                <div className="field">
                  <span className="field__label">{t('theme.label')}</span>
                  <div className="segmented" role="group" aria-label={t('theme.label')}>
                    {THEME_OPTIONS.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className="segmented__btn"
                        aria-pressed={settings.theme === mode}
                        onClick={() => {
                          void updateSettings({ theme: mode });
                        }}
                      >
                        <Icon
                          name={mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'monitor'}
                          size={15}
                        />
                        <span>{t(THEME_LABEL_KEYS[mode])}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {stepIndex === 1 && (
              <div className="stack-lg">
                <div className="row-between">
                  <div>
                    <h3>{t('onboarding.s2.title')}</h3>
                    <p className="muted prose-limit">{t('onboarding.s2.hint')}</p>
                  </div>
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
                </div>

                {foundNames.length > 0 ? (
                  <ErrorBanner
                    tone="success"
                    message={t('onboarding.s2.found', { names: foundNames.join(', ') })}
                  />
                ) : (
                  <ErrorBanner
                    tone="warning"
                    code="CLI_NOT_FOUND"
                    message={t('onboarding.s2.none')}
                  />
                )}

                <div className="stack-md">
                  {(['agy', 'claude', 'codex', 'openai_compat'] as const).map((cliId) => {
                    const detected = detectedClis.find((item) => item.id === cliId);
                    const testState = cliTests[cliId];
                    const isDefault = settings.defaultCli === cliId;

                    return (
                      <div key={cliId} className="card stack-sm">
                        <div className="row-between">
                          <div className="row-wrap">
                            <strong>{CLI_DISPLAY_NAME[cliId]}</strong>
                            {detected?.found ? (
                              detected.loggedIn === false ? (
                                <StatusBadge tone="warning">
                                  {t('settings.ai.statusNeedsKey')}
                                </StatusBadge>
                              ) : (
                                <StatusBadge tone="success">
                                  {detected.version
                                    ? t('onboarding.s2.statusFound', { version: detected.version })
                                    : t('onboarding.s2.statusFoundNoVer')}
                                </StatusBadge>
                              )
                            ) : (
                              <StatusBadge tone="danger">
                                {t('onboarding.s2.statusMissing')}
                              </StatusBadge>
                            )}
                          </div>

                          <div className="row-wrap">
                            <Button
                              size="sm"
                              variant={isDefault ? 'primary' : 'secondary'}
                              onClick={() => {
                                void updateSettings({ defaultCli: cliId });
                              }}
                            >
                              {isDefault && <Icon name="check" size={14} />}
                              <span>{t('onboarding.s2.defaultLabel')}</span>
                            </Button>

                            <Button
                              size="sm"
                              loading={testState?.status === 'testing'}
                              onClick={() => {
                                void testCli({
                                  cliId,
                                  path:
                                    cliId !== 'openai_compat'
                                      ? settings.cliCustomPaths[cliId] || detected?.path
                                      : undefined,
                                  model: settings.defaultModels?.[cliId] || undefined,
                                });
                              }}
                            >
                              {testState?.status === 'testing'
                                ? t('onboarding.s2.testing')
                                : t('onboarding.s2.test')}
                            </Button>
                          </div>
                        </div>

                        {detected?.path && (
                          <div className="field__hint mono">{detected.path}</div>
                        )}

                        {testState?.status === 'ok' && testState.result && (
                          <StatusBadge tone="success">
                            {t('onboarding.s2.testOk', {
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
                              testState.error ? undefined : t('onboarding.s2.testFail')
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <p className="field__hint prose-limit">{t('onboarding.privacyNote')}</p>
              </div>
            )}

            {stepIndex === 2 && (
              <div className="stack-lg">
                <div>
                  <h3>{t('onboarding.s3.title')}</h3>
                  <p className="muted prose-limit">{t('onboarding.s3.desc')}</p>
                </div>

                <div className="grid-2">
                  {VOICE_OPTIONS.map((engine) => (
                    <button
                      key={engine}
                      type="button"
                      className="option-card"
                      aria-pressed={settings.voiceEngine === engine}
                      onClick={() => {
                        void updateSettings({ voiceEngine: engine });
                      }}
                    >
                      <strong>{t(VOICE_LABEL_KEYS[engine])}</strong>
                      <span className="field__hint">{t(VOICE_DESC_KEYS[engine])}</span>
                    </button>
                  ))}
                </div>

                <div className="banner banner--info">
                  <div className="banner__body">
                    <Icon name="volume" size={18} />
                    <div className="stack-xs">
                      <strong>{t('onboarding.s3.sampleLabel')}</strong>
                      <div>{t('onboarding.s3.sampleText')}</div>
                      <div className="field__hint">{t('onboarding.s3.previewNote')}</div>
                    </div>
                  </div>
                </div>

                <p className="field__hint prose-limit">{t('onboarding.privacyNote')}</p>
              </div>
            )}

            {stepIndex === 3 && (
              <div className="stack-lg">
                <div>
                  <h3>{t('onboarding.s4.title')}</h3>
                  <p className="muted prose-limit">{t('onboarding.s4.desc')}</p>
                </div>

                <div className="field">
                  <label htmlFor="onboarding-projects-dir" className="field__label">
                    {t('onboarding.s4.folderLabel')}
                  </label>
                  <div className="row">
                    <input
                      id="onboarding-projects-dir"
                      className="input mono"
                      readOnly
                      value={settings.projectsDir}
                    />
                    <Button
                      onClick={() => {
                        void pickProjectsFolder();
                      }}
                    >
                      <Icon name="folder" size={16} />
                      <span>{t('onboarding.s4.chooseFolder')}</span>
                    </Button>
                  </div>
                </div>

                <EnvCheckPanel />
              </div>
            )}

            <div className="row-between">
              <Button
                variant="ghost"
                disabled={finishing}
                onClick={() => {
                  void finishOnboarding();
                }}
              >
                {t('common.skip')}
              </Button>

              <div className="row">
                {stepIndex > 0 && (
                  <Button
                    variant="secondary"
                    disabled={finishing}
                    onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                  >
                    {t('common.back')}
                  </Button>
                )}

                {stepIndex < steps.length - 1 ? (
                  <Button
                    variant="primary"
                    onClick={() => setStepIndex((prev) => Math.min(steps.length - 1, prev + 1))}
                  >
                    {t('common.next')}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    loading={finishing}
                    onClick={() => {
                      void finishOnboarding();
                    }}
                  >
                    {t('onboarding.finish')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

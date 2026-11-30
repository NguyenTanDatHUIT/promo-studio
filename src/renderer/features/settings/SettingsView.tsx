import type {
  ReduceMotionMode,
  ThemeMode,
  VoiceEngineId,
} from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon } from '../../components';
import { useT } from '../../i18n';
import {
  MOTION_LABEL_KEYS,
  SETTINGS_TAB_KEYS,
  THEME_LABEL_KEYS,
  VOICE_LABEL_KEYS,
} from '../../i18n/keys';
import { useAppStore, type SettingsTabId } from '../../store/appStore';
import { EnvCheckPanel } from '../onboarding/EnvCheckPanel';
import { AiSettingsTab } from './AiSettingsTab';

const SETTINGS_TABS: readonly SettingsTabId[] = [
  'general',
  'ai',
  'voice',
  'pron',
  'video',
  'storage',
  'advanced',
] as const;

const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'] as const;
const VOICE_ENGINES: readonly VoiceEngineId[] = ['vieneu', 'edge', 'elevenlabs', 'mock'] as const;
const MOTION_MODES: readonly ReduceMotionMode[] = ['system', 'on', 'off'] as const;

export function SettingsView() {
  const { t, lang } = useT();
  const settings = useAppStore((s) => s.settings);
  const settingsTab = useAppStore((s) => s.settingsTab);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const pickProjectsFolder = useAppStore((s) => s.pickProjectsFolder);
  const openFolder = useAppStore((s) => s.openFolder);

  if (!settings) {
    return null;
  }

  return (
    <div className="stack-lg">
      <h1>{t('settings.title')}</h1>

      <div className="tabs" role="tablist" aria-label={t('settings.title')}>
        {SETTINGS_TABS.map((tab) => (
          <button
            key={tab}
            id={`settings-tab-${tab}`}
            type="button"
            role="tab"
            className="tabs__tab"
            aria-selected={settingsTab === tab}
            aria-controls={`settings-panel-${tab}`}
            onClick={() => setSettingsTab(tab)}
          >
            {t(SETTINGS_TAB_KEYS[tab])}
          </button>
        ))}
      </div>

      <div
        id={`settings-panel-${settingsTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${settingsTab}`}
      >
        {settingsTab === 'general' && (
          <div className="stack-lg">
            <Card title={t('settings.tab.general')}>
              <div className="stack-lg">
                <div className="field">
                  <span className="field__label">{t('lang.label')}</span>
                  <div className="segmented" role="group" aria-label={t('lang.label')}>
                    <button
                      type="button"
                      className="segmented__btn"
                      aria-pressed={lang === 'vi'}
                      onClick={() => {
                        void updateSettings({ uiLanguage: 'vi' }, true);
                      }}
                    >
                      {t('lang.vi')}
                    </button>
                    <button
                      type="button"
                      className="segmented__btn"
                      aria-pressed={lang === 'en'}
                      onClick={() => {
                        void updateSettings({ uiLanguage: 'en' }, true);
                      }}
                    >
                      {t('lang.en')}
                    </button>
                  </div>
                </div>

                <div className="field">
                  <span className="field__label">{t('theme.label')}</span>
                  <div className="segmented" role="group" aria-label={t('theme.label')}>
                    {THEME_MODES.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className="segmented__btn"
                        aria-pressed={settings.theme === mode}
                        onClick={() => {
                          void updateSettings({ theme: mode }, true);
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

                <div className="row-between">
                  <div>
                    <strong>{t('settings.general.rerunOnboarding')}</strong>
                    <div className="field__hint">{t('settings.general.rerunOnboardingDesc')}</div>
                  </div>
                  <Button onClick={() => setOnboardingOpen(true)}>
                    {t('settings.general.rerunOnboarding')}
                  </Button>
                </div>

                <div>
                  <strong>{t('settings.general.updates')}</strong>
                  <div className="field__hint">{t('settings.general.updatesDesc')}</div>
                </div>
              </div>
            </Card>
          </div>
        )}

        {settingsTab === 'ai' && <AiSettingsTab />}

        {settingsTab === 'voice' && (
          <Card title={t('settings.tab.voice')}>
            <div className="stack-lg">
              <div className="field">
                <label htmlFor="settings-voice-engine" className="field__label">
                  {t('settings.voice.engine')}
                </label>
                <select
                  id="settings-voice-engine"
                  className="select"
                  value={settings.voiceEngine}
                  onChange={(event) => {
                    void updateSettings(
                      { voiceEngine: event.target.value as VoiceEngineId },
                      true,
                    );
                  }}
                >
                  {VOICE_ENGINES.map((engine) => (
                    <option key={engine} value={engine}>
                      {t(VOICE_LABEL_KEYS[engine])}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="settings-voice-speed" className="field__label tabular-nums">
                  {t('settings.voice.speed', { speed: settings.voiceSpeed.toFixed(2) })}
                </label>
                <input
                  id="settings-voice-speed"
                  type="range"
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  value={settings.voiceSpeed}
                  onChange={(event) => {
                    void updateSettings(
                      { voiceSpeed: Number(event.target.value) },
                      true,
                    );
                  }}
                />
              </div>

              <ErrorBanner tone="info" message={t('settings.voice.phase2Hint')} />
            </div>
          </Card>
        )}

        {settingsTab === 'pron' && (
          <Card title={t('settings.tab.pron')}>
            <ErrorBanner tone="info" message={t('settings.pron.phase2Hint')} />
          </Card>
        )}

        {settingsTab === 'video' && (
          <Card title={t('settings.tab.video')}>
            <div className="stack-lg">
              <div className="switch-row">
                <div>
                  <strong id="label-review-scenes">{t('settings.video.reviewScenes')}</strong>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.reviewStoryboard}
                  aria-labelledby="label-review-scenes"
                  className="switch"
                  onClick={() => {
                    void updateSettings(
                      { reviewStoryboard: !settings.reviewStoryboard },
                      true,
                    );
                  }}
                >
                  <span className="switch__thumb" />
                </button>
              </div>

              <ErrorBanner tone="info" message={t('settings.video.reviewScriptLocked')} />
            </div>
          </Card>
        )}

        {settingsTab === 'storage' && (
          <Card title={t('settings.tab.storage')}>
            <div className="stack-md">
              <div className="field">
                <label htmlFor="settings-projects-dir" className="field__label">
                  {t('settings.storage.folder')}
                </label>
                <div className="row-wrap">
                  <input
                    id="settings-projects-dir"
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
                    <span>{t('settings.storage.change')}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void openFolder(settings.projectsDir);
                    }}
                  >
                    {t('settings.storage.openFolder')}
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}

        {settingsTab === 'advanced' && (
          <div className="stack-lg">
            <Card title={t('settings.tab.advanced')}>
              <div className="stack-lg">
                <div className="field">
                  <span className="field__label">{t('settings.advanced.reduceMotion')}</span>
                  <div
                    className="segmented"
                    role="group"
                    aria-label={t('settings.advanced.reduceMotion')}
                  >
                    {MOTION_MODES.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className="segmented__btn"
                        aria-pressed={settings.reduceMotion === mode}
                        onClick={() => {
                          void updateSettings({ reduceMotion: mode }, true);
                        }}
                      >
                        {t(MOTION_LABEL_KEYS[mode])}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="settings-log-level" className="field__label">
                    {t('settings.advanced.logLevel')}
                  </label>
                  <select
                    id="settings-log-level"
                    className="select"
                    value={settings.logLevel}
                    onChange={(event) => {
                      void updateSettings(
                        { logLevel: event.target.value as 'info' | 'debug' },
                        true,
                      );
                    }}
                  >
                    <option value="info">{t('settings.advanced.logLevel.info')}</option>
                    <option value="debug">{t('settings.advanced.logLevel.debug')}</option>
                  </select>
                </div>
              </div>
            </Card>

            <Card>
              <EnvCheckPanel
                onNavigateSettingsAi={() => setSettingsTab('ai')}
                onNavigateSettingsStorage={() => setSettingsTab('storage')}
              />
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

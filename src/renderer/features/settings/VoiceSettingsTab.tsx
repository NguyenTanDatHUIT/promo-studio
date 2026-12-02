import { useEffect, useState } from 'react';
import type { VoiceEngineId, VoiceEnglishMode } from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { VOICE_LABEL_KEYS } from '../../i18n/keys';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { VIENEU_VOICES } from '@shared/vieneuVoices';

const VOICE_ENGINES: readonly VoiceEngineId[] = ['edge', 'vieneu', 'elevenlabs', 'mock'] as const;
const VOICE_ENGLISH_MODES: readonly VoiceEnglishMode[] = [
  'auto_english',
  'vietnamese_phonetic',
] as const;

interface VoicePreset {
  id: string;
  engine: VoiceEngineId;
  label: string;
}

/** Vietnamese narration: VieNeu-TTS (bilingual, local). English: Edge Neural multilingual. */
const VIENEU_PRESETS: readonly VoicePreset[] = VIENEU_VOICES.map((v) => ({
  id: v.id,
  engine: 'vieneu' as const,
  label: `${v.id} (${v.gender === 'male' ? '♂' : '♀'} ${v.region})`,
}));

export function VoiceSettingsTab() {
  const { t, tError } = useT();
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const addToast = useAppStore((s) => s.addToast);

  const [voiceIdDraft, setVoiceIdDraft] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);

  useEffect(() => {
    setVoiceIdDraft(settings?.voiceId ?? '');
  }, [settings?.voiceId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await ipc.hasSecret('elevenlabs');
      if (active && res.ok) {
        setHasKey(res.data.exists);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!settings) {
    return null;
  }

  const commitVoiceId = () => {
    const trimmed = voiceIdDraft.trim();
    const saved = settings.voiceId ?? '';
    if (trimmed === saved) return;
    void updateSettings({ voiceId: trimmed || null }, true);
  };

  const handleSaveApiKey = async () => {
    const val = apiKeyDraft.trim();
    if (!val) return;
    setKeyBusy(true);
    const res = await ipc.setSecret('elevenlabs', val);
    setKeyBusy(false);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    setApiKeyDraft('');
    setHasKey(true);
    addToast({ tone: 'success', title: t('settings.voice.apiKeySavedToast') });
  };

  const handleDeleteApiKey = async () => {
    setKeyBusy(true);
    const res = await ipc.deleteSecret('elevenlabs');
    setKeyBusy(false);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    setHasKey(false);
    addToast({ tone: 'info', title: t('settings.voice.apiKeyDeletedToast') });
  };

  const numStyle = settings.voiceNumberStyle;

  return (
    <div className="stack-lg">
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

          {settings.voiceEngine === 'mock' && (
            <ErrorBanner
              tone="warning"
              message={t('settings.voice.mockWarning')}
              action={
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void updateSettings({ voiceEngine: 'edge' }, true)}
                >
                  {t('settings.voice.switchToEdge')}
                </Button>
              }
            />
          )}

          <div className="field">
            <label htmlFor="settings-voice-id" className="field__label">
              {t('settings.voice.voiceId')}
            </label>
            <input
              id="settings-voice-id"
              className="input mono"
              value={voiceIdDraft}
              placeholder={t('settings.voice.voiceIdPlaceholder')}
              onChange={(event) => setVoiceIdDraft(event.target.value)}
              onBlur={commitVoiceId}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
            />
            <div className="stack-xs" style={{ marginTop: 6 }}>
              <span className="field__hint">{t('settings.voice.presetsLabel')}</span>
              <div className="row-wrap" role="group" aria-label={t('settings.voice.presetsLabel')}>
                {[
                  ...VIENEU_PRESETS,
                  {
                    id: 'en-US-AvaMultilingualNeural',
                    engine: 'edge' as const,
                    label: t('settings.voice.preset.avaMultilingual'),
                  },
                  {
                    id: 'en-US-AndrewMultilingualNeural',
                    engine: 'edge' as const,
                    label: t('settings.voice.preset.andrewMultilingual'),
                  },
                ].map((preset) => (
                  <Button
                    key={preset.id}
                    size="sm"
                    variant={settings.voiceId === preset.id ? 'primary' : 'secondary'}
                    aria-pressed={settings.voiceId === preset.id}
                    onClick={() => {
                      setVoiceIdDraft(preset.id);
                      void updateSettings({ voiceEngine: preset.engine, voiceId: preset.id }, true);
                    }}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="settings-voice-english-mode" className="field__label">
              {t('settings.voice.englishModeLabel')}
            </label>
            <select
              id="settings-voice-english-mode"
              className="select"
              value={settings.voiceEnglishMode}
              onChange={(event) => {
                void updateSettings(
                  { voiceEnglishMode: event.target.value as VoiceEnglishMode },
                  true,
                );
              }}
            >
              {VOICE_ENGLISH_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode === 'auto_english'
                    ? t('settings.voice.englishModeAuto')
                    : t('settings.voice.englishModePhonetic')}
                </option>
              ))}
            </select>
            <span className="field__hint">{t('settings.voice.englishModeHint')}</span>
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
                void updateSettings({ voiceSpeed: Number(event.target.value) }, true);
              }}
            />
          </div>

          <div className="switch-row">
            <div>
              <strong id="label-voice-fallback">{t('settings.voice.autoFallback')}</strong>
              <div className="field__hint">{t('settings.voice.autoFallbackHint')}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.voiceAutoFallback}
              aria-labelledby="label-voice-fallback"
              className="switch"
              onClick={() => {
                void updateSettings({ voiceAutoFallback: !settings.voiceAutoFallback }, true);
              }}
            >
              <span className="switch__thumb" />
            </button>
          </div>
        </div>
      </Card>

      <Card
        title={t('settings.voice.apiKey')}
        actions={
          <StatusBadge tone={hasKey ? 'success' : 'neutral'}>
            {hasKey ? t('settings.voice.apiKeySaved') : t('settings.voice.apiKeyNotSet')}
          </StatusBadge>
        }
      >
        <div className="row-wrap">
          <input
            aria-label={t('settings.voice.apiKey')}
            type="password"
            className="input mono"
            style={{ flex: 1, minWidth: 220 }}
            value={apiKeyDraft}
            placeholder={t('settings.voice.apiKeyPlaceholder')}
            onChange={(event) => setApiKeyDraft(event.target.value)}
          />
          <Button
            variant="primary"
            loading={keyBusy}
            disabled={!apiKeyDraft.trim()}
            onClick={() => void handleSaveApiKey()}
          >
            {t('settings.voice.apiKeySave')}
          </Button>
          {hasKey && (
            <Button
              variant="danger"
              loading={keyBusy}
              onClick={() => void handleDeleteApiKey()}
            >
              {t('settings.voice.apiKeyDelete')}
            </Button>
          )}
        </div>
      </Card>

      <Card title={t('settings.voice.numberStyleTitle')}>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="num-style-four" className="field__label">
              {t('settings.voice.styleFour')}
            </label>
            <select
              id="num-style-four"
              className="select"
              value={numStyle.four}
              onChange={(event) => {
                void updateSettings(
                  { voiceNumberStyle: { ...numStyle, four: event.target.value as 'tu' | 'bon' } },
                  true,
                );
              }}
            >
              <option value="tu">{t('settings.voice.styleFourTu')}</option>
              <option value="bon">{t('settings.voice.styleFourBon')}</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="num-style-zero" className="field__label">
              {t('settings.voice.styleZero')}
            </label>
            <select
              id="num-style-zero"
              className="select"
              value={numStyle.zero}
              onChange={(event) => {
                void updateSettings(
                  { voiceNumberStyle: { ...numStyle, zero: event.target.value as 'linh' | 'le' } },
                  true,
                );
              }}
            >
              <option value="linh">{t('settings.voice.styleZeroLinh')}</option>
              <option value="le">{t('settings.voice.styleZeroLe')}</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="num-style-thousand" className="field__label">
              {t('settings.voice.styleThousand')}
            </label>
            <select
              id="num-style-thousand"
              className="select"
              value={numStyle.thousand}
              onChange={(event) => {
                void updateSettings(
                  {
                    voiceNumberStyle: {
                      ...numStyle,
                      thousand: event.target.value as 'nghin' | 'ngan',
                    },
                  },
                  true,
                );
              }}
            >
              <option value="nghin">{t('settings.voice.styleThousandNghin')}</option>
              <option value="ngan">{t('settings.voice.styleThousandNgan')}</option>
            </select>
          </div>
        </div>
      </Card>
    </div>
  );
}

import { useEffect, useState } from 'react';
import type { VoiceEngineId } from '@shared/ipc-contract';
import { Button, Card, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { VOICE_LABEL_KEYS } from '../../i18n/keys';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

const VOICE_ENGINES: readonly VoiceEngineId[] = ['vieneu', 'edge', 'elevenlabs', 'mock'] as const;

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

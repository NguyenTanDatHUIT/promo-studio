import type { AspectRatio } from '@shared/schemas/common';
import type { ProjectInput } from '@shared/schemas/input-brief';
import { Card, ErrorBanner } from '../../components';
import { useT } from '../../i18n';
import {
  VIDEO_THEMES,
  VOICE_LABEL_KEYS,
  WIZARD_THEME_KEYS,
  WIZARD_TONE_KEYS,
} from '../../i18n/keys';
import { useAppStore } from '../../store/appStore';
import type { WizardDraft, WizardDuration } from './types';

const DURATIONS: readonly WizardDuration[] = [15, 30, 60, 90] as const;
const TONES: readonly ProjectInput['tone'][] = [
  'friendly',
  'professional',
  'energetic',
  'luxury',
  'playful',
] as const;

export interface WizardStepStyleProps {
  draft: WizardDraft;
  formatError: string | null;
  onChange: (patch: Partial<WizardDraft>) => void;
}

export function WizardStepStyle({ draft, formatError, onChange }: WizardStepStyleProps) {
  const { t } = useT();
  const settings = useAppStore((s) => s.settings);

  const toggleFormat = (ratio: AspectRatio) => {
    const exists = draft.formats.includes(ratio);
    const next = exists
      ? draft.formats.filter((item) => item !== ratio)
      : [...draft.formats, ratio];
    onChange({ formats: next });
  };

  return (
    <Card title={t('wizard.step4')}>
      <div className="stack-lg">
        <div className="field">
          <span className="field__label">{t('wizard.format')}</span>
          <div className="stack-sm">
            <label className="row" htmlFor="wizard-format-vertical">
              <input
                id="wizard-format-vertical"
                type="checkbox"
                checked={draft.formats.includes('9:16')}
                onChange={() => toggleFormat('9:16')}
              />
              <span>{t('wizard.format.vertical')}</span>
            </label>
            <label className="row" htmlFor="wizard-format-horizontal">
              <input
                id="wizard-format-horizontal"
                type="checkbox"
                checked={draft.formats.includes('16:9')}
                onChange={() => toggleFormat('16:9')}
              />
              <span>{t('wizard.format.horizontal')}</span>
            </label>
          </div>
          {formatError && <span className="field__error">{formatError}</span>}
        </div>

        <div className="field">
          <span className="field__label">{t('wizard.duration')}</span>
          <div className="segmented" role="group" aria-label={t('wizard.duration')}>
            {DURATIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                className="segmented__btn tabular-nums"
                aria-pressed={draft.durationSec === sec}
                onClick={() => onChange({ durationSec: sec })}
              >
                {t('wizard.duration.sec', { n: sec })}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">{t('wizard.tone')}</span>
          <div className="grid-2" role="group" aria-label={t('wizard.tone')}>
            {TONES.map((tone) => (
              <button
                key={tone}
                type="button"
                className="option-card"
                aria-pressed={draft.tone === tone}
                onClick={() => onChange({ tone })}
              >
                <strong>{t(WIZARD_TONE_KEYS[tone])}</strong>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">{t('wizard.videoTheme')}</span>
          <div className="grid-2" role="group" aria-label={t('wizard.videoTheme')}>
            {VIDEO_THEMES.map((themeId) => (
              <button
                key={themeId}
                type="button"
                className="option-card"
                aria-pressed={draft.themeId === themeId}
                onClick={() => onChange({ themeId })}
              >
                <strong>{t(WIZARD_THEME_KEYS[themeId])}</strong>
              </button>
            ))}
          </div>
        </div>

        {settings && (
          <ErrorBanner
            tone="info"
            message={t('wizard.voiceCurrent', {
              engine: t(VOICE_LABEL_KEYS[settings.voiceEngine]),
            })}
          />
        )}
      </div>
    </Card>
  );
}

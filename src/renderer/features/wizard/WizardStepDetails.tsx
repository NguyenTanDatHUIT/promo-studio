import type { Lang } from '@shared/schemas/common';
import type { ProjectInput } from '@shared/schemas/input-brief';
import { Card } from '../../components';
import { useT } from '../../i18n';
import { WIZARD_PURPOSE_KEYS } from '../../i18n/keys';
import type { WizardDraft } from './types';

const PURPOSES: readonly ProjectInput['purpose'][] = [
  'product_intro',
  'promotion',
  'brand',
  'explainer',
  'algorithm',
  'event',
  'recruit',
  'other',
] as const;

const SCRIPT_LANGS: readonly Lang[] = ['vi', 'en'] as const;

export interface WizardStepDetailsProps {
  draft: WizardDraft;
  nameError: string | null;
  onChange: (patch: Partial<WizardDraft>) => void;
}

export function WizardStepDetails({ draft, nameError, onChange }: WizardStepDetailsProps) {
  const { t } = useT();

  return (
    <Card title={t('wizard.step1')}>
      <div className="stack-lg">
        <div className="field">
          <label htmlFor="wizard-project-name" className="field__label">
            {t('wizard.name')} *
          </label>
          <input
            id="wizard-project-name"
            className="input"
            maxLength={120}
            value={draft.name}
            aria-invalid={nameError ? 'true' : undefined}
            aria-describedby={nameError ? 'wizard-project-name-error' : undefined}
            onChange={(event) => onChange({ name: event.target.value })}
          />
          {nameError && (
            <span id="wizard-project-name-error" className="field__error">
              {nameError}
            </span>
          )}
        </div>

        <div className="field">
          <span className="field__label">{t('wizard.purpose')}</span>
          <div className="grid-2" role="group" aria-label={t('wizard.purpose')}>
            {PURPOSES.map((purpose) => (
              <button
                key={purpose}
                type="button"
                className="option-card"
                aria-pressed={draft.purpose === purpose}
                onClick={() => {
                  const nextPatch: Partial<WizardDraft> = { purpose };
                  if (!draft.durationTouched) {
                    if (purpose === 'algorithm' && draft.durationSec === 30) {
                      nextPatch.durationSec = 60;
                    } else if (
                      purpose !== 'algorithm' &&
                      draft.purpose === 'algorithm' &&
                      draft.durationSec === 60
                    ) {
                      nextPatch.durationSec = 30;
                    }
                  }
                  onChange(nextPatch);
                }}
              >
                <strong>{t(WIZARD_PURPOSE_KEYS[purpose])}</strong>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">{t('wizard.scriptLang')}</span>
          <div className="segmented" role="group" aria-label={t('wizard.scriptLang')}>
            {SCRIPT_LANGS.map((langCode) => (
              <button
                key={langCode}
                type="button"
                className="segmented__btn"
                aria-pressed={draft.scriptLanguage === langCode}
                onClick={() => onChange({ scriptLanguage: langCode })}
              >
                {langCode === 'vi' ? t('lang.vi') : t('lang.en')}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="wizard-audience" className="field__label">
            {t('wizard.audience')}
          </label>
          <input
            id="wizard-audience"
            className="input"
            maxLength={400}
            placeholder={
              draft.purpose === 'algorithm' ? t('wizard.audienceAlgoPlaceholder') : undefined
            }
            value={draft.audience}
            onChange={(event) => onChange({ audience: event.target.value })}
          />
        </div>
      </div>
    </Card>
  );
}

import { useCallback, useEffect, useState } from 'react';
import type { PiiFinding } from '@shared/ipc-contract';
import { purposeUsesPricing, type ProjectInput } from '@shared/schemas/input-brief';
import { Button, Card, ErrorBanner, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { WIZARD_FACT_SOURCE_KEYS } from '../../i18n/keys';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import type { WizardDraft } from './types';

export interface WizardStepReviewProps {
  draft: WizardDraft;
  onChange: (patch: Partial<WizardDraft>) => void;
}

export function WizardStepReview({ draft, onChange }: WizardStepReviewProps) {
  const { t } = useT();
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<UiErrorInfo | null>(null);
  const [previewInput, setPreviewInput] = useState<ProjectInput | null>(null);
  const [piiFindings, setPiiFindings] = useState<PiiFinding[]>([]);
  const usesPricing = purposeUsesPricing(draft.purpose);

  const runPreviewBuild = useCallback(
    async (stripPii: boolean) => {
      if (!draft.projectId) return;
      setBuilding(true);
      setBuildError(null);
      const effectiveOffer: ProjectInput['offer'] = usesPricing
        ? draft.offer
        : {
            ...(draft.offer.cta ? { cta: draft.offer.cta } : {}),
            ...(draft.offer.contact ? { contact: draft.offer.contact } : {}),
          };
      const res = await ipc.buildProjectInput({
        projectId: draft.projectId,
        purpose: draft.purpose,
        audience: draft.audience.trim() || undefined,
        tone: draft.tone,
        formats: draft.formats,
        targetDurationSec: draft.durationSec,
        language: draft.scriptLanguage,
        brand: draft.brand,
        offer: effectiveOffer,
        stripPii,
      });
      setBuilding(false);
      if (!res.ok) {
        setBuildError(extractFailure(res));
        return;
      }
      setPreviewInput(res.data.projectInput);
      setPiiFindings(res.data.piiFindings);
      if (usesPricing) {
        if (
          !draft.offer.price &&
          !draft.offer.discount &&
          !draft.offer.contact &&
          (res.data.projectInput.offer.price ||
            res.data.projectInput.offer.discount ||
            res.data.projectInput.offer.contact)
        ) {
          onChange({ offer: res.data.projectInput.offer });
        }
      } else if (
        !draft.offer.cta &&
        !draft.offer.contact &&
        (res.data.projectInput.offer.cta || res.data.projectInput.offer.contact)
      ) {
        onChange({
          offer: {
            ...draft.offer,
            ...(res.data.projectInput.offer.cta ? { cta: res.data.projectInput.offer.cta } : {}),
            ...(res.data.projectInput.offer.contact
              ? { contact: res.data.projectInput.offer.contact }
              : {}),
          },
        });
      }
    },
    [
      draft.projectId,
      draft.purpose,
      draft.audience,
      draft.tone,
      draft.formats,
      draft.durationSec,
      draft.scriptLanguage,
      draft.brand,
      draft.offer,
      usesPricing,
      onChange,
    ],
  );

  useEffect(() => {
    void runPreviewBuild(draft.stripPii);
  }, [draft.projectId, draft.stripPii, draft.purpose]);

  const updateOffer = (key: keyof ProjectInput['offer'], value: string) => {
    onChange({
      offer: {
        ...draft.offer,
        [key]: value || undefined,
      },
    });
  };

  return (
    <div className="stack-lg">
      {building && <ErrorBanner tone="info" message={t('wizard.reviewBuilding')} />}
      {buildError && <ErrorBanner code={buildError.code} params={buildError.params} />}

      {piiFindings.length > 0 && !draft.stripPii && (
        <ErrorBanner
          tone="warning"
          message={`${t('wizard.piiTitle')}: ${t('wizard.piiBody', {
            n: piiFindings.length,
          })}`}
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() => onChange({ stripPii: true })}
            >
              {t('wizard.piiStripBtn')}
            </Button>
          }
        />
      )}

      {draft.stripPii && <ErrorBanner tone="success" message={t('wizard.piiStripped')} />}

      {usesPricing && !draft.offer.price?.trim() && (
        <ErrorBanner tone="warning" message={t('wizard.warning.noPrice')} />
      )}

      <Card
        title={
          usesPricing
            ? t('wizard.reviewOfferTitle')
            : draft.purpose === 'algorithm'
              ? t('wizard.algo.reviewOfferTitle')
              : t('wizard.reviewCtaTitle')
        }
      >
        <div className="grid-2">
          {usesPricing && (
            <>
              <div className="field">
                <label htmlFor="offer-price" className="field__label">
                  {t('wizard.offerPrice')}
                </label>
                <input
                  id="offer-price"
                  className="input"
                  value={draft.offer.price ?? ''}
                  onChange={(event) => updateOffer('price', event.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="offer-discount" className="field__label">
                  {t('wizard.offerDiscount')}
                </label>
                <input
                  id="offer-discount"
                  className="input"
                  value={draft.offer.discount ?? ''}
                  onChange={(event) => updateOffer('discount', event.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="offer-valid" className="field__label">
                  {t('wizard.offerValidUntil')}
                </label>
                <input
                  id="offer-valid"
                  className="input"
                  value={draft.offer.validUntil ?? ''}
                  onChange={(event) => updateOffer('validUntil', event.target.value)}
                />
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="offer-cta" className="field__label">
              {t('wizard.offerCta')}
            </label>
            <input
              id="offer-cta"
              className="input"
              maxLength={60}
              value={draft.offer.cta ?? ''}
              onChange={(event) => updateOffer('cta', event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="offer-contact" className="field__label">
              {t('wizard.offerContact')}
            </label>
            <input
              id="offer-contact"
              className="input"
              value={draft.offer.contact ?? ''}
              onChange={(event) => updateOffer('contact', event.target.value)}
            />
          </div>
        </div>
      </Card>

      <Card
        title={t('wizard.factsTitle', { n: previewInput?.facts.length ?? 0 })}
        subtitle={t('wizard.estimate', { minutes: Math.max(2, Math.ceil(draft.durationSec / 15)) })}
      >
        {!previewInput || previewInput.facts.length === 0 ? (
          <p className="muted">{t('wizard.factsEmpty')}</p>
        ) : (
          <div className="stack-sm">
            {previewInput.facts.map((fact, idx) => (
              <div key={idx} className="row-between">
                <span className="prose-limit">{fact.text}</span>
                <StatusBadge tone="info">
                  {fact.sourceRef
                    ? `${t(WIZARD_FACT_SOURCE_KEYS[fact.source])} · ${fact.sourceRef}`
                    : t(WIZARD_FACT_SOURCE_KEYS[fact.source])}
                </StatusBadge>
              </div>
            ))}
          </div>
        )}
      </Card>

      {previewInput && previewInput.warnings.length > 0 && (
        <Card title={t('wizard.warningsTitle', { n: previewInput.warnings.length })}>
          <div className="stack-sm">
            {previewInput.warnings.map((warning, idx) => (
              <ErrorBanner key={idx} tone="warning" message={warning} />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

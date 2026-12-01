import { useCallback, useMemo, useState } from 'react';
import type { IngestedSourceSummary } from '@shared/ipc-contract';
import type { AssetRef } from '@shared/schemas/common';
import { Button, ErrorBanner, Stepper, type StepperStep } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { WizardStepContent } from './WizardStepContent';
import { WizardStepDetails } from './WizardStepDetails';
import { WizardStepImages } from './WizardStepImages';
import { WizardStepReview } from './WizardStepReview';
import { WizardStepStyle } from './WizardStepStyle';
import { createInitialWizardDraft, type WizardDraft } from './types';

export function ProjectWizard() {
  const { t, tError, lang } = useT();
  const refreshProjects = useAppStore((s) => s.refreshProjects);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const addToast = useAppStore((s) => s.addToast);

  const [stepIndex, setStepIndex] = useState(0);
  const [draft, setDraft] = useState<WizardDraft>(() => createInitialWizardDraft(lang));
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<UiErrorInfo | null>(null);

  const steps: readonly StepperStep[] = useMemo(
    () => [
      { id: 'step1', label: t('wizard.step1') },
      { id: 'step2', label: t('wizard.step2') },
      { id: 'step3', label: t('wizard.step3') },
      { id: 'step4', label: t('wizard.step4') },
      { id: 'step5', label: t('wizard.step5') },
    ],
    [t],
  );

  const updateDraft = useCallback((patch: Partial<WizardDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSourceAdded = useCallback((summary: IngestedSourceSummary) => {
    setContentError(null);
    setDraft((prev) => {
      const existingIdx =
        summary.kind === 'brief'
          ? prev.sources.findIndex((s) => s.kind === 'brief')
          : prev.sources.findIndex((s) => s.inputId === summary.inputId);

      const nextSources =
        existingIdx >= 0
          ? prev.sources.map((s, i) => (i === existingIdx ? summary : s))
          : [...prev.sources, summary];

      const existingIds = new Set(prev.assets.map((a) => a.id));
      const newAssets = summary.assets.filter((a) => !existingIds.has(a.id));

      return {
        ...prev,
        sources: nextSources,
        assets: [...prev.assets, ...newAssets],
      };
    });
  }, []);

  const handleAssetUpdated = useCallback((updated: AssetRef) => {
    setDraft((prev) => ({
      ...prev,
      assets: prev.assets.map((asset) => (asset.id === updated.id ? updated : asset)),
    }));
  }, []);

  const handleNext = async () => {
    setSubmitError(null);

    if (stepIndex === 0) {
      const trimmedName = draft.name.trim();
      if (!trimmedName) {
        setNameError(t('wizard.error.nameRequired'));
        return;
      }
      setNameError(null);

      if (!draft.projectId) {
        setBusy(true);
        const created = await ipc.createProject({
          name: trimmedName,
          language: draft.scriptLanguage,
          formats: draft.formats,
          durationSec: draft.durationSec,
          tone: draft.tone,
          themeId: draft.themeId,
        });
        setBusy(false);
        if (!created.ok) {
          setSubmitError(extractFailure(created));
          return;
        }
        updateDraft({ projectId: created.data.project.id });
        void refreshProjects();
      }
      setStepIndex(1);
      return;
    }

    if (stepIndex === 1) {
      const trimmedBrief = draft.briefText.trim();
      if (trimmedBrief && draft.briefText !== draft.briefSavedText && draft.projectId) {
        setBusy(true);
        const briefRes = await ipc.addBrief({
          projectId: draft.projectId,
          text: draft.briefText,
        });
        setBusy(false);
        if (!briefRes.ok) {
          setSubmitError(extractFailure(briefRes));
          return;
        }
        updateDraft({ briefSavedText: draft.briefText });
        handleSourceAdded(briefRes.data);
      } else if (draft.sources.length === 0 && !trimmedBrief) {
        setContentError(t('wizard.error.needContent'));
        return;
      }
      setContentError(null);
      setStepIndex(2);
      return;
    }

    if (stepIndex === 3) {
      if (draft.formats.length === 0) {
        setFormatError(t('wizard.error.formatRequired'));
        return;
      }
      setFormatError(null);
    }

    setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
  };

  const handleFinish = async () => {
    if (!draft.projectId) return;
    setSubmitError(null);
    setBusy(true);
    const res = await ipc.buildProjectInput({
      projectId: draft.projectId,
      purpose: draft.purpose,
      audience: draft.audience.trim() || undefined,
      tone: draft.tone,
      formats: draft.formats,
      targetDurationSec: draft.durationSec,
      language: draft.scriptLanguage,
      brand: draft.brand,
      offer: draft.offer,
      stripPii: draft.stripPii,
    });
    setBusy(false);

    if (!res.ok) {
      setSubmitError(extractFailure(res));
      return;
    }

    await refreshProjects();
    addToast({
      tone: 'success',
      title: t('wizard.savedProject', { name: draft.name.trim() }),
    });
    await openProjectWorkspace(draft.projectId, 'workflow');
    const startRes = await ipc.startPipeline(draft.projectId);
    if (!startRes.ok) {
      const err = extractFailure(startRes);
      addToast({
        tone: 'error',
        title: tError(err.code, err.params),
        description: err.code,
      });
    }
    void refreshProjects();
  };

  return (
    <div className="stack-lg">
      <div className="row-between">
        <h1>{t('wizard.title')}</h1>
        <Button variant="ghost" onClick={() => setActiveView('library')}>
          {t('common.cancel')}
        </Button>
      </div>

      <Stepper
        steps={steps}
        currentIndex={stepIndex}
        onStepClick={(idx) => setStepIndex(idx)}
        ariaLabel={t('wizard.title')}
      />

      {submitError && <ErrorBanner code={submitError.code} params={submitError.params} />}

      {stepIndex === 0 && (
        <WizardStepDetails
          draft={draft}
          nameError={nameError}
          onChange={(patch) => {
            if (patch.name !== undefined) {
              setNameError(null);
            }
            updateDraft(patch);
          }}
        />
      )}

      {stepIndex === 1 && (
        <WizardStepContent
          draft={draft}
          contentError={contentError}
          onChange={updateDraft}
          onSourceAdded={handleSourceAdded}
        />
      )}

      {stepIndex === 2 && (
        <WizardStepImages
          draft={draft}
          onChange={updateDraft}
          onSourceAdded={handleSourceAdded}
          onAssetUpdated={handleAssetUpdated}
        />
      )}

      {stepIndex === 3 && (
        <WizardStepStyle
          draft={draft}
          formatError={formatError}
          onChange={(patch) => {
            if (patch.formats !== undefined) {
              setFormatError(null);
            }
            updateDraft(patch);
          }}
        />
      )}

      {stepIndex === 4 && <WizardStepReview draft={draft} onChange={updateDraft} />}

      <div className="row-between">
        <div>
          {stepIndex > 0 && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
            >
              {t('common.back')}
            </Button>
          )}
        </div>

        <div className="row">
          {stepIndex < steps.length - 1 ? (
            <Button
              variant="primary"
              loading={busy}
              onClick={() => void handleNext()}
            >
              {busy && stepIndex === 0 ? t('wizard.creating') : t('common.next')}
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={busy}
              onClick={() => void handleFinish()}
            >
              {t('wizard.start')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

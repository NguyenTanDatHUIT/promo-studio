import { useState } from 'react';
import type { IngestedSourceSummary } from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { WIZARD_SOURCE_KIND_KEYS } from '../../i18n/keys';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import type { WizardDraft } from './types';

export interface WizardStepContentProps {
  draft: WizardDraft;
  contentError: string | null;
  onChange: (patch: Partial<WizardDraft>) => void;
  onSourceAdded: (summary: IngestedSourceSummary) => void;
}

export function WizardStepContent({
  draft,
  contentError,
  onChange,
  onSourceAdded,
}: WizardStepContentProps) {
  const { t } = useT();
  const [urlInput, setUrlInput] = useState('');
  const [captureScreenshots, setCaptureScreenshots] = useState(true);
  const [savingBrief, setSavingBrief] = useState(false);
  const [addingUrl, setAddingUrl] = useState(false);
  const [addingDoc, setAddingDoc] = useState(false);
  const [actionError, setActionError] = useState<UiErrorInfo | null>(null);

  const projectId = draft.projectId;

  const handleSaveBrief = async () => {
    if (!projectId) return;
    setActionError(null);
    setSavingBrief(true);
    const res = await ipc.addBrief({ projectId, text: draft.briefText });
    setSavingBrief(false);
    if (!res.ok) {
      setActionError(extractFailure(res));
      return;
    }
    onChange({ briefSavedText: draft.briefText });
    onSourceAdded(res.data);
  };

  const handleAddUrl = async () => {
    if (!projectId || !urlInput.trim()) return;
    setActionError(null);
    setAddingUrl(true);
    const res = await ipc.addUrl({
      projectId,
      url: urlInput.trim(),
      captureScreenshots,
    });
    setAddingUrl(false);
    if (!res.ok) {
      setActionError(extractFailure(res));
      return;
    }
    setUrlInput('');
    onSourceAdded(res.data);
  };

  const handlePickDocs = async () => {
    if (!projectId) return;
    setActionError(null);
    const picked = await ipc.pickFiles({
      title: t('wizard.docsPick'),
      filters: [{ name: 'Documents', extensions: ['pdf', 'docx'] }],
      multi: true,
    });
    if (!picked.ok) {
      setActionError(extractFailure(picked));
      return;
    }
    if (picked.data.filePaths.length === 0) {
      return;
    }

    setAddingDoc(true);
    for (const filePath of picked.data.filePaths) {
      const res = await ipc.addDoc({ projectId, filePath });
      if (!res.ok) {
        setActionError(extractFailure(res));
        break;
      }
      onSourceAdded(res.data);
    }
    setAddingDoc(false);
  };

  return (
    <div className="stack-lg">
      {contentError && <ErrorBanner tone="danger" message={contentError} />}
      {actionError && <ErrorBanner code={actionError.code} params={actionError.params} />}

      <Card title={t('wizard.step2')}>
        <div className="stack-lg">
          <div className="field">
            <label htmlFor="wizard-brief" className="field__label">
              {t('wizard.brief')}
            </label>
            <textarea
              id="wizard-brief"
              className="textarea"
              maxLength={8000}
              value={draft.briefText}
              onChange={(event) => onChange({ briefText: event.target.value })}
            />
            <div className="row-between">
              <span className="field__hint">{t('wizard.briefHint')}</span>
              <Button
                size="sm"
                loading={savingBrief}
                disabled={!projectId || draft.briefText.trim().length === 0}
                onClick={() => void handleSaveBrief()}
              >
                {t('wizard.briefSave')}
              </Button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="wizard-url" className="field__label">
              {t('wizard.url')}
            </label>
            <div className="row">
              <input
                id="wizard-url"
                type="url"
                className="input mono"
                placeholder={t('wizard.urlPlaceholder')}
                value={urlInput}
                onChange={(event) => setUrlInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void handleAddUrl();
                  }
                }}
              />
              <Button
                loading={addingUrl}
                disabled={!projectId || !urlInput.trim()}
                onClick={() => void handleAddUrl()}
              >
                {addingUrl ? t('wizard.urlAdding') : t('wizard.urlAdd')}
              </Button>
            </div>
            <label className="row" htmlFor="wizard-url-screenshot">
              <input
                id="wizard-url-screenshot"
                type="checkbox"
                checked={captureScreenshots}
                onChange={(event) => setCaptureScreenshots(event.target.checked)}
              />
              <span className="field__hint">{t('wizard.urlScreenshot')}</span>
            </label>
          </div>

          <div className="field">
            <span className="field__label">{t('wizard.docs')}</span>
            <div className="row">
              <Button
                loading={addingDoc}
                disabled={!projectId}
                onClick={() => void handlePickDocs()}
              >
                <Icon name="folder" size={16} />
                <span>{addingDoc ? t('wizard.docsAdding') : t('wizard.docsPick')}</span>
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <div className="stack-md">
        {draft.sources.length === 0 ? (
          <ErrorBanner tone="info" message={t('wizard.sourcesEmpty')} />
        ) : (
          draft.sources.map((src) => (
            <Card
              key={src.inputId}
              title={src.title ?? src.ref ?? t(WIZARD_SOURCE_KIND_KEYS[src.kind])}
              actions={
                <div className="row-wrap">
                  <StatusBadge tone="info">{t(WIZARD_SOURCE_KIND_KEYS[src.kind])}</StatusBadge>
                  <StatusBadge tone="success">
                    {t('wizard.sourceFactsCount', { n: src.facts.length })}
                  </StatusBadge>
                  {src.piiFindings.length > 0 && (
                    <StatusBadge tone="warning">
                      {t('wizard.sourcePiiCount', { n: src.piiFindings.length })}
                    </StatusBadge>
                  )}
                </div>
              }
            >
              <div className="stack-sm">
                {src.excerpt && <p className="muted prose-limit">{src.excerpt}</p>}
                {src.warnings.map((warning, idx) => (
                  <ErrorBanner key={idx} tone="warning" message={warning} />
                ))}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

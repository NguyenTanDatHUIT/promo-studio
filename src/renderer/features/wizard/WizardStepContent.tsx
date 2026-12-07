import { useState } from 'react';
import type { IngestedSourceSummary } from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { translate, useT, type I18nKey } from '../../i18n';
import { WIZARD_SOURCE_KIND_KEYS } from '../../i18n/keys';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import type { WizardDraft } from './types';

const ALGO_PROMPT_PRESETS: ReadonlyArray<{
  id: string;
  chipKey: I18nKey;
  promptKey: I18nKey;
}> = [
  {
    id: 'binary-search',
    chipKey: 'wizard.algo.preset.binarySearch.chip',
    promptKey: 'wizard.algo.preset.binarySearch.prompt',
  },
  {
    id: 'quick-sort',
    chipKey: 'wizard.algo.preset.quickSort.chip',
    promptKey: 'wizard.algo.preset.quickSort.prompt',
  },
  {
    id: 'bfs-dijkstra',
    chipKey: 'wizard.algo.preset.bfsDijkstra.chip',
    promptKey: 'wizard.algo.preset.bfsDijkstra.prompt',
  },
  {
    id: 'dp-stairs',
    chipKey: 'wizard.algo.preset.dpStairs.chip',
    promptKey: 'wizard.algo.preset.dpStairs.prompt',
  },
] as const;

export interface WizardStepContentProps {
  draft: WizardDraft;
  contentError: string | null;
  onChange: (patch: Partial<WizardDraft>) => void;
  onSourceAdded: (summary: IngestedSourceSummary) => void;
  onSourceRemoved: (inputId: string) => void;
}

/** Tách nhiều link dán cùng lúc (xuống dòng, khoảng trắng, dấu phẩy, chấm phẩy). */
export function parseUrlList(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (!out.includes(withScheme)) out.push(withScheme);
  }
  return out;
}

export function WizardStepContent({
  draft,
  contentError,
  onChange,
  onSourceAdded,
  onSourceRemoved,
}: WizardStepContentProps) {
  const { t } = useT();
  const [urlInput, setUrlInput] = useState('');
  const [captureScreenshots, setCaptureScreenshots] = useState(true);
  const [crawlSubpages, setCrawlSubpages] = useState(true);
  const [crawlMaxPages, setCrawlMaxPages] = useState(6);
  const [urlProgress, setUrlProgress] = useState<{ done: number; total: number } | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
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
    const urls = parseUrlList(urlInput);
    if (!projectId || urls.length === 0) return;
    setActionError(null);
    setAddingUrl(true);
    const failed: string[] = [];
    let lastError: UiErrorInfo | null = null;
    for (let i = 0; i < urls.length; i++) {
      setUrlProgress({ done: i, total: urls.length });
      const res = await ipc.addUrl({
        projectId,
        url: urls[i]!,
        captureScreenshots,
        crawlMaxPages: crawlSubpages ? crawlMaxPages : 1,
      });
      if (!res.ok) {
        failed.push(urls[i]!);
        lastError = extractFailure(res);
        continue; // một link lỗi không chặn các link còn lại
      }
      onSourceAdded(res.data);
    }
    setUrlProgress(null);
    setAddingUrl(false);
    // Giữ lại các link lỗi trong ô nhập để người dùng sửa/thử lại.
    setUrlInput(failed.join('\n'));
    if (lastError) setActionError(lastError);
  };

  const handleRemoveSource = async (inputId: string) => {
    if (!projectId) return;
    setActionError(null);
    setRemovingId(inputId);
    const res = await ipc.removeInput({ projectId, inputId });
    setRemovingId(null);
    if (!res.ok) {
      setActionError(extractFailure(res));
      return;
    }
    onSourceRemoved(inputId);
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
              {draft.purpose === 'algorithm' ? t('wizard.briefAlgo') : t('wizard.brief')}
            </label>
            {draft.purpose === 'algorithm' && (
              <div
                className="stack-xs"
                role="group"
                aria-label={t('wizard.algo.presetsLabel')}
              >
                <span className="field__hint">
                  <strong>{t('wizard.algo.presetsLabel')}:</strong> {t('wizard.algo.presetsHint')}
                </span>
                <div className="row-wrap">
                  {ALGO_PROMPT_PRESETS.map((preset) => {
                    const promptText = translate(draft.scriptLanguage, preset.promptKey);
                    const isSelected = draft.briefText.trim() === promptText.trim();
                    return (
                      <Button
                        key={preset.id}
                        size="sm"
                        variant={isSelected ? 'primary' : 'secondary'}
                        onClick={() => {
                          const current = draft.briefText.trim();
                          const allPresetTexts = new Set(
                            ALGO_PROMPT_PRESETS.flatMap((p) => [
                              translate('vi', p.promptKey).trim(),
                              translate('en', p.promptKey).trim(),
                            ]),
                          );
                          const nextBrief =
                            !current || allPresetTexts.has(current)
                              ? promptText
                              : `${draft.briefText.trimEnd()}\n\n${promptText}`;
                          onChange({ briefText: nextBrief });
                        }}
                      >
                        <Icon name="sparkles" size={14} />
                        <span>{t(preset.chipKey)}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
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
            <textarea
              id="wizard-url"
              className="textarea mono"
              rows={3}
              placeholder={t('wizard.urlPlaceholder')}
              value={urlInput}
              onChange={(event) => setUrlInput(event.target.value)}
            />
            <div className="row-between">
              <span className="field__hint">
                {urlProgress
                  ? t('wizard.urlProgress', { done: urlProgress.done + 1, total: urlProgress.total })
                  : t('wizard.urlMultiHint')}
              </span>
              <Button
                loading={addingUrl}
                disabled={!projectId || parseUrlList(urlInput).length === 0}
                onClick={() => void handleAddUrl()}
              >
                {addingUrl ? t('wizard.urlAdding') : t('wizard.urlAdd')}
              </Button>
            </div>
            <label className="row" htmlFor="wizard-url-crawl">
              <input
                id="wizard-url-crawl"
                type="checkbox"
                checked={crawlSubpages}
                onChange={(event) => setCrawlSubpages(event.target.checked)}
              />
              <span className="field__hint">{t('wizard.urlCrawl')}</span>
              {crawlSubpages && (
                <select
                  className="select"
                  aria-label={t('wizard.urlCrawlPages')}
                  value={crawlMaxPages}
                  onChange={(event) => setCrawlMaxPages(Number(event.target.value))}
                >
                  {[3, 6, 9].map((n) => (
                    <option key={n} value={n}>
                      {t('wizard.urlCrawlPagesN', { n })}
                    </option>
                  ))}
                </select>
              )}
            </label>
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
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={removingId === src.inputId}
                    onClick={() => void handleRemoveSource(src.inputId)}
                  >
                    {t('wizard.sourceRemove')}
                  </Button>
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

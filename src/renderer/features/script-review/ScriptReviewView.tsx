import { useCallback, useEffect, useState } from 'react';
import type { ScriptGetResult } from '@shared/ipc-contract';
import type { ScriptLine } from '@shared/schemas/script-storyboard';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { ManualScriptEditor } from './ManualScriptEditor';
import { ScriptIssuesPanel } from './ScriptIssuesPanel';
import { ScriptLineRow } from './ScriptLineRow';
import { useAudioPreview } from './useAudioPreview';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function ScriptReviewView() {
  const { t } = useT();
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const refreshProjects = useAppStore((s) => s.refreshProjects);
  const addToast = useAppStore((s) => s.addToast);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ScriptGetResult | null>(null);
  const [error, setError] = useState<UiErrorInfo | null>(null);
  const [editedTexts, setEditedTexts] = useState<Record<string, string>>({});
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [note, setNote] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'rewrite' | 'approve' | 'manual' | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [savingPronTerm, setSavingPronTerm] = useState<string | null>(null);

  const { playingLineId, loadingAudioId, toggleLinePreview } = useAudioPreview(
    activeProjectId,
    data?.script?.language,
  );

  const syncScriptState = (next: ScriptGetResult) => {
    setData(next);
    if (next.script) {
      const nextMap: Record<string, string> = {};
      for (const line of next.script.lines) {
        nextMap[line.id] = line.text;
      }
      setEditedTexts(nextMap);
      setShowManual(false);
    }
  };

  const loadScript = useCallback(async () => {
    if (!activeProjectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await ipc.getScript(activeProjectId);
    setLoading(false);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    syncScriptState(res.data);
  }, [activeProjectId]);

  useEffect(() => {
    void loadScript();
  }, [loadScript]);

  const script = data?.script ?? null;
  const review = data?.review ?? null;
  const normalizedLines = data?.normalizedLines ?? [];
  const unresolvedCount = normalizedLines.reduce((acc, item) => acc + item.unresolved.length, 0);
  const hasBlockingIssues = Boolean(
    review &&
      (!review.passed ||
        review.issues.some((i) => i.severity === 'blocker' || i.severity === 'major')),
  );
  const hasEdits = Boolean(
    script && script.lines.some((line) => (editedTexts[line.id] ?? line.text) !== line.text),
  );
  const canApprove = Boolean(
    script &&
      script.status !== 'draft' &&
      !hasEdits &&
      unresolvedCount === 0 &&
      !hasBlockingIssues,
  );

  const handleSaveEdits = async () => {
    if (!activeProjectId || !script) return;
    setBusyAction('save');
    const updatedLines: ScriptLine[] = script.lines.map((line) => ({
      ...line,
      text: (editedTexts[line.id] ?? line.text).trim() || line.text,
    }));
    const res = await ipc.updateScript({ projectId: activeProjectId, lines: updatedLines });
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    syncScriptState({
      script: res.data.script,
      review: res.data.review,
      approval: null,
      normalizedLines: res.data.normalizedLines,
    });
  };

  const handleRequestChanges = async () => {
    if (!activeProjectId || !script) return;
    if (!note.trim()) {
      addToast({ tone: 'warning', title: t('review.script.noteRequired') });
      return;
    }
    setBusyAction('rewrite');
    const res = await ipc.requestScriptChanges(activeProjectId, script.version, note.trim());
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setNote('');
    addToast({ tone: 'info', title: t('review.script.changesRequestedToast') });
    await loadScript();
    await refreshProjects();
  };

  const handleApprove = useCallback(async () => {
    if (!activeProjectId || !script || !canApprove) return;
    setBusyAction('approve');
    const res = await ipc.approveScript(activeProjectId, script.version);
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    addToast({ tone: 'success', title: t('review.script.approvedToast') });
    await refreshProjects();
    // Pipeline tự chạy tiếp sau khi duyệt; chuyển sang màn Tiến trình để theo dõi.
    await openProjectWorkspace(activeProjectId, 'workflow');
  }, [activeProjectId, addToast, canApprove, openProjectWorkspace, refreshProjects, script, t]);

  useEffect(() => {
    if (!script) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === 'Enter' && canApprove) {
        event.preventDefault();
        void handleApprove();
        return;
      }
      if (isEditableTarget(event.target)) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIdx((prev) => Math.min(script.lines.length - 1, prev + 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIdx((prev) => Math.max(0, prev - 1));
      } else if (event.key === ' ') {
        event.preventDefault();
        const line = script.lines[selectedIdx];
        if (line) void toggleLinePreview(line, editedTexts[line.id]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canApprove, editedTexts, handleApprove, script, selectedIdx, toggleLinePreview]);

  if (!activeProjectId) {
    return <ErrorBanner tone="info" message={t('review.script.noProjectSelected')} />;
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="row-wrap">
          <h1>
            {script
              ? t('review.script.title', { version: script.version })
              : t('library.action.reviewScript')}
          </h1>
          {script && (
            <StatusBadge
              tone={
                script.status === 'approved'
                  ? 'success'
                  : script.status === 'reviewed'
                    ? 'info'
                    : 'warning'
              }
            >
              {script.status === 'approved'
                ? t('review.script.approvedBadge')
                : script.status === 'reviewed'
                  ? t('review.script.reviewedBadge')
                  : t('review.script.draftBadge')}
            </StatusBadge>
          )}
        </div>

        <div className="row-wrap">
          {review?.scores.plainLanguage !== undefined && (
            <StatusBadge tone="info">
              {t('review.script.score.plain')}: {review.scores.plainLanguage}/10
            </StatusBadge>
          )}
          {review?.scores.readAloud !== undefined && (
            <StatusBadge tone="info">
              {t('review.script.score.read')}: {review.scores.readAloud}/10
            </StatusBadge>
          )}
          <Button size="sm" onClick={() => setShowManual((prev) => !prev)}>
            {t('review.script.openManual')}
          </Button>
          <Button size="sm" loading={loading} onClick={() => void loadScript()}>
            <Icon name="refresh" size={15} />
            <span>{t('common.refresh')}</span>
          </Button>
        </div>
      </div>

      {error && <ErrorBanner code={error.code} params={error.params} />}

      {(showManual || (!loading && !script)) && (
        <ManualScriptEditor
          initialLines={script?.lines}
          saving={busyAction === 'manual'}
          onCancel={script ? () => setShowManual(false) : undefined}
          onSubmit={async (lines) => {
            setBusyAction('manual');
            const res = await ipc.saveManualScript({ projectId: activeProjectId, lines });
            setBusyAction(null);
            if (!res.ok) {
              setError(extractFailure(res));
              return;
            }
            syncScriptState({
              script: res.data.script,
              review: res.data.review,
              approval: null,
              normalizedLines: res.data.normalizedLines,
            });
          }}
        />
      )}

      {!loading && !script && !showManual && (
        <Card title={t('review.script.emptyTitle')} subtitle={t('review.script.emptyHint')}>
          <Button variant="primary" onClick={() => setShowManual(true)}>
            {t('review.script.openManual')}
          </Button>
        </Card>
      )}

      {script && (
        <>
          <div className="stack-md">
            {script.lines.map((line, idx) => (
              <ScriptLineRow
                key={line.id}
                line={line}
                index={idx}
                selected={selectedIdx === idx}
                normalized={normalizedLines.find((n) => n.lineId === line.id)}
                editedText={editedTexts[line.id] ?? line.text}
                playing={playingLineId === line.id}
                previewLoading={loadingAudioId === line.id}
                savingPronTerm={savingPronTerm}
                onSelect={() => setSelectedIdx(idx)}
                onTextChange={(lineId, nextText) =>
                  setEditedTexts((prev) => ({ ...prev, [lineId]: nextText }))
                }
                onPreview={(targetLine) =>
                  void toggleLinePreview(targetLine, editedTexts[targetLine.id])
                }
                onSavePronunciation={async (term, spoken, scope) => {
                  setSavingPronTerm(term);
                  const res = await ipc.upsertPronunciation({
                    scope,
                    projectId: scope === 'project' ? activeProjectId : undefined,
                    term,
                    spoken,
                    caseSensitive: term !== term.toLowerCase(),
                  });
                  setSavingPronTerm(null);
                  if (!res.ok) {
                    setError(extractFailure(res));
                    return;
                  }
                  addToast({
                    tone: 'success',
                    title: t('review.script.pronSaved', { term }),
                  });
                  await loadScript();
                }}
              />
            ))}
          </div>

          {review && <ScriptIssuesPanel review={review} />}

          {!canApprove && (
            <ErrorBanner
              tone={!hasBlockingIssues && unresolvedCount === 0 ? 'info' : 'warning'}
              message={
                !hasBlockingIssues && unresolvedCount === 0 && (hasEdits || script.status === 'draft')
                  ? t('review.script.saveBeforeApprove')
                  : t('review.script.approveBlocked')
              }
            />
          )}

          <Card>
            <div className="stack-md">
              <div className="field">
                <label htmlFor="script-rewrite-note" className="field__label">
                  {t('review.script.note')}
                </label>
                <input
                  id="script-rewrite-note"
                  className="input"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </div>

              <div className="row-between">
                <div className="row-wrap">
                  <Button
                    variant="secondary"
                    loading={busyAction === 'rewrite'}
                    onClick={() => void handleRequestChanges()}
                  >
                    {t('review.script.requestRewrite')}
                  </Button>
                  <Button
                    variant={
                      hasEdits && !hasBlockingIssues && unresolvedCount === 0
                        ? 'primary'
                        : 'secondary'
                    }
                    disabled={!hasEdits}
                    loading={busyAction === 'save'}
                    onClick={() => void handleSaveEdits()}
                  >
                    {t('review.script.saveEdits')}
                  </Button>
                </div>

                <div className="row-wrap">
                  <Button
                    variant="ghost"
                    onClick={() => setActiveView('storyboard_review')}
                  >
                    {t('library.action.reviewScenes')}
                  </Button>
                  {script.status === 'approved' && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        void (async () => {
                          const res = await ipc.resumePipeline(activeProjectId);
                          if (!res.ok) {
                            setError(extractFailure(res));
                            return;
                          }
                          await refreshProjects();
                          await openProjectWorkspace(activeProjectId, 'workflow');
                        })();
                      }}
                    >
                      {t('library.action.resumePipeline')}
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    disabled={!canApprove}
                    loading={busyAction === 'approve'}
                    onClick={() => void handleApprove()}
                  >
                    <Icon name="check" size={16} />
                    <span>{t('review.script.approve')}</span>
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import type { StoryboardGetResult } from '@shared/ipc-contract';
import type { Storyboard, StoryboardScene } from '@shared/schemas/script-storyboard';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { REVIEW_SEVERITY_KEYS, TRANSITION_LABEL_KEYS } from '../../i18n/keys';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { ScenePropsEditor } from './ScenePropsEditor';
import { hasSceneOverflow } from './slotLimits';

const TRANSITIONS: readonly StoryboardScene['transitionIn'][] = [
  'cut',
  'fade',
  'slide',
  'zoom',
  'wipe',
] as const;

export function StoryboardReviewView() {
  const { t } = useT();
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const refreshProjects = useAppStore((s) => s.refreshProjects);
  const addToast = useAppStore((s) => s.addToast);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<StoryboardGetResult | null>(null);
  const [editedBoard, setEditedBoard] = useState<Storyboard | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'rewrite' | 'approve' | null>(null);
  const [error, setError] = useState<UiErrorInfo | null>(null);

  const loadStoryboard = useCallback(async () => {
    if (!activeProjectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await ipc.getStoryboard(activeProjectId);
    setLoading(false);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setData(res.data);
    setEditedBoard(res.data.storyboard);
    setDirty(false);
    setSelectedIdx(0);
  }, [activeProjectId]);

  useEffect(() => {
    void loadStoryboard();
  }, [loadStoryboard]);

  const version = data?.version ?? null;
  const review = data?.review ?? null;
  const approval = data?.approval ?? null;
  const script = data?.script ?? null;
  const selectedScene = editedBoard?.scenes[selectedIdx] ?? null;

  const anyOverflow = Boolean(editedBoard?.scenes.some((scene) => hasSceneOverflow(scene)));
  const hasBlockingIssues = Boolean(
    review &&
      (!review.passed ||
        review.issues.some((i) => i.severity === 'blocker' || i.severity === 'major')),
  );
  const canApprove = Boolean(
    editedBoard && version !== null && !dirty && !anyOverflow && !hasBlockingIssues,
  );

  const updateScene = (updater: (scene: StoryboardScene) => StoryboardScene) => {
    setEditedBoard((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((scene, idx) => (idx === selectedIdx ? updater(scene) : scene)),
      };
    });
    setDirty(true);
  };

  const handleSaveEdits = async () => {
    if (!activeProjectId || !editedBoard) return;
    setBusyAction('save');
    const res = await ipc.updateStoryboard({
      projectId: activeProjectId,
      storyboard: editedBoard,
    });
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setData((prev) =>
      prev
        ? {
            ...prev,
            storyboard: res.data.storyboard,
            version: res.data.version,
            review: res.data.review,
            approval: null,
          }
        : prev,
    );
    setEditedBoard(res.data.storyboard);
    setDirty(false);
  };

  const handleRequestChanges = async () => {
    if (!activeProjectId || version === null) return;
    if (!note.trim()) {
      addToast({ tone: 'warning', title: t('review.script.noteRequired') });
      return;
    }
    setBusyAction('rewrite');
    const res = await ipc.requestStoryboardChanges(activeProjectId, version, note.trim());
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setNote('');
    addToast({ tone: 'info', title: t('review.scenes.changesRequestedToast') });
    await loadStoryboard();
    await refreshProjects();
  };

  const handleApprove = useCallback(async () => {
    if (!activeProjectId || version === null || !canApprove) return;
    setBusyAction('approve');
    const res = await ipc.approveStoryboard(activeProjectId, version);
    setBusyAction(null);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    addToast({ tone: 'success', title: t('review.scenes.approvedToast') });
    await loadStoryboard();
    await refreshProjects();
  }, [activeProjectId, addToast, canApprove, loadStoryboard, refreshProjects, t, version]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === 'Enter' && canApprove) {
        event.preventDefault();
        void handleApprove();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canApprove, handleApprove]);

  if (!activeProjectId) {
    return <ErrorBanner tone="info" message={t('review.script.noProjectSelected')} />;
  }

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="row-wrap">
          <h1>{t('review.scenes.title')}</h1>
          {approval?.decision === 'approved' && (
            <StatusBadge tone="success">{t('review.scenes.approvedBadge')}</StatusBadge>
          )}
        </div>
        <div className="row-wrap">
          <Button size="sm" variant="ghost" onClick={() => setActiveView('script_review')}>
            {t('review.scenes.goToScript')}
          </Button>
          <Button size="sm" loading={loading} onClick={() => void loadStoryboard()}>
            <Icon name="refresh" size={15} />
            <span>{t('common.refresh')}</span>
          </Button>
        </div>
      </div>

      {error && <ErrorBanner code={error.code} params={error.params} />}

      {!loading && !editedBoard && (
        <Card title={t('review.scenes.emptyTitle')} subtitle={t('review.scenes.emptyHint')}>
          <Button variant="secondary" onClick={() => setActiveView('script_review')}>
            {t('review.scenes.goToScript')}
          </Button>
        </Card>
      )}

      {editedBoard && selectedScene && (
        <>
          <div className="segmented" role="tablist" aria-label={t('review.scenes.sceneStrip')}>
            {editedBoard.scenes.map((scene, idx) => (
              <button
                key={scene.id}
                type="button"
                role="tab"
                className="segmented__btn"
                aria-selected={selectedIdx === idx}
                onClick={() => setSelectedIdx(idx)}
              >
                {t('review.scenes.sceneItem', { index: idx + 1, type: scene.sceneType })}
              </button>
            ))}
          </div>

          <Card
            title={t('review.scenes.sceneItem', {
              index: selectedIdx + 1,
              type: selectedScene.sceneType,
            })}
            actions={
              selectedScene.minSec ? (
                <StatusBadge tone="info">
                  {t('review.scenes.minSec', { sec: selectedScene.minSec })}
                </StatusBadge>
              ) : undefined
            }
          >
            <div className="stack-lg">
              <div className="field">
                <label htmlFor="scene-transition-select" className="field__label">
                  {t('review.scenes.transition')}
                </label>
                <select
                  id="scene-transition-select"
                  className="select"
                  value={selectedScene.transitionIn}
                  onChange={(event) => {
                    const nextTr = event.target.value as StoryboardScene['transitionIn'];
                    updateScene((curr) => ({ ...curr, transitionIn: nextTr }));
                  }}
                >
                  {TRANSITIONS.map((tr) => (
                    <option key={tr} value={tr}>
                      {t(TRANSITION_LABEL_KEYS[tr])}
                    </option>
                  ))}
                </select>
              </div>

              <ScenePropsEditor scene={selectedScene} onUpdateScene={updateScene} />

              <div className="stack-sm">
                <span className="field__label">{t('review.scenes.speech')}</span>
                <div className="spoken-preview-box">
                  {selectedScene.lineIds
                    .map((id) => script?.lines.find((l) => l.id === id)?.text ?? id)
                    .join(' ')}
                </div>
                <span className="field__hint">{t('review.scenes.speechLocked')}</span>
              </div>
            </div>
          </Card>

          {review && review.issues.length > 0 && (
            <Card title={t('review.scenes.issues', { n: review.issues.length })}>
              <div className="stack-sm">
                {review.issues.map((issue, idx) => (
                  <div key={idx} className="banner">
                    <div className="row-wrap">
                      <StatusBadge
                        tone={
                          issue.severity === 'blocker'
                            ? 'danger'
                            : issue.severity === 'major'
                              ? 'warning'
                              : 'info'
                        }
                      >
                        {t(REVIEW_SEVERITY_KEYS[issue.severity])}
                      </StatusBadge>
                      <span>{issue.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {!canApprove && (
            <ErrorBanner tone="warning" message={t('review.scenes.approveBlocked')} />
          )}

          <Card>
            <div className="stack-md">
              <div className="field">
                <label htmlFor="scene-rewrite-note" className="field__label">
                  {t('review.scenes.note')}
                </label>
                <input
                  id="scene-rewrite-note"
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
                    {t('review.scenes.requestRewrite')}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={!dirty}
                    loading={busyAction === 'save'}
                    onClick={() => void handleSaveEdits()}
                  >
                    {t('review.scenes.saveEdits')}
                  </Button>
                </div>

                <div className="row-wrap">
                  {approval?.decision === 'approved' && (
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
                    <span>{t('review.scenes.approve')}</span>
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

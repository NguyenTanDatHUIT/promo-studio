import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RenderRecordSummary } from '@shared/ipc-contract';
import type { AspectRatio } from '@shared/schemas/common';
import { Button, Card, DiagnosticsModal, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { hydrateWorkflowState } from '../workflow/workflowHydration';

function toFileUrl(filePath: string): string {
  if (/^(data:|blob:|https?:|file:)/i.test(filePath)) return filePath;
  const normalized = filePath.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`;
}

function formatDurationSec(ms: number | null): string {
  if (!ms || ms <= 0) return '0:00';
  const totalSec = Math.round(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

function formatCreatedAt(ms: number, lang: string): string {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function parseQaIssues(qaJson: string | null): string[] | null {
  if (!qaJson) return null;
  try {
    const parsed = JSON.parse(qaJson) as { issues?: Array<{ message?: string }> };
    if (!Array.isArray(parsed.issues)) return [];
    return parsed.issues
      .map((item) => item.message)
      .filter((msg): msg is string => typeof msg === 'string' && msg.length > 0);
  } catch {
    return null;
  }
}

export function RenderResultView() {
  const { t, tError } = useT();
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const snapshot = useAppStore((s) => s.activeProjectSnapshot);
  const liveEvents = useAppStore((s) => s.liveEvents);
  const settings = useAppStore((s) => s.settings);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const refreshProjects = useAppStore((s) => s.refreshProjects);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const addToast = useAppStore((s) => s.addToast);

  const [renders, setRenders] = useState<RenderRecordSummary[]>(snapshot?.renders ?? []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<UiErrorInfo | null>(null);
  const [busyAction, setBusyAction] = useState<'cancel' | 'retry' | 'rerun' | 'dup' | null>(null);
  const [videoPlaybackFailed, setVideoPlaybackFailed] = useState<Record<string, boolean>>({});
  const [formatFilter, setFormatFilter] = useState<'all' | AspectRatio>('all');
  const [diagOpen, setDiagOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const uiLang = settings?.uiLanguage ?? 'vi';

  const visibleRenders = useMemo(
    () => (formatFilter === 'all' ? renders : renders.filter((r) => r.format === formatFilter)),
    [renders, formatFilter],
  );
  const formatCounts = useMemo(
    () => ({
      '9:16': renders.filter((r) => r.format === '9:16').length,
      '16:9': renders.filter((r) => r.format === '16:9').length,
    }),
    [renders],
  );

  const loadRenders = useCallback(async () => {
    if (!activeProjectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await ipc.listRenders(activeProjectId);
    setLoading(false);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setRenders(res.data.renders);
  }, [activeProjectId]);

  useEffect(() => {
    void loadRenders();
  }, [loadRenders]);

  const hydrated = useMemo(
    () => hydrateWorkflowState(snapshot, liveEvents, settings?.reviewStoryboard ?? true),
    [liveEvents, settings?.reviewStoryboard, snapshot],
  );

  if (!activeProjectId) {
    return (
      <Card>
        <div className="stack-md">
          <p className="muted">{t('result.noProjectSelected')}</p>
          <div>
            <Button variant="primary" onClick={() => setActiveView('library')}>
              {t('nav.library')}
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const renderNode = hydrated.nodes.render;

  const handleOpenFolder = async () => {
    const res = await ipc.openRenderFolder(activeProjectId);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
    }
  };

  const handleCopyPath = async (filePath: string) => {
    try {
      await navigator.clipboard.writeText(filePath);
      addToast({ tone: 'success', title: t('result.copyPathDone') });
    } catch {
      addToast({ tone: 'info', title: filePath });
    }
  };

  // Bấm xem video lần đầu → bỏ nhãn "Mới" (lưu trong DB nên giữ sau khi mở lại app).
  const handleMarkSeen = (renderId: string) => {
    const target = renders.find((r) => r.id === renderId);
    if (!target || target.seenAt !== null) return;
    setRenders((prev) => prev.map((r) => (r.id === renderId ? { ...r, seenAt: Date.now() } : r)));
    void ipc.markRenderSeen(activeProjectId, renderId);
  };

  const handleDeleteRender = async (renderId: string) => {
    setDeletingId(renderId);
    const res = await ipc.deleteRender(activeProjectId, renderId);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    setRenders((prev) => prev.filter((r) => r.id !== renderId));
    addToast({ tone: 'success', title: t('result.deletedToast') });
  };

  const handleRetryRender = async () => {
    setBusyAction('retry');
    const res = await ipc.retryNode(activeProjectId, 'render');
    setBusyAction(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    await openProjectWorkspace(activeProjectId, 'workflow');
  };

  const handleRerunCompose = async () => {
    setBusyAction('rerun');
    const res = await ipc.retryNode(activeProjectId, 'compose');
    setBusyAction(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    await openProjectWorkspace(activeProjectId, 'workflow');
  };

  const handleDuplicate = async () => {
    setBusyAction('dup');
    const res = await ipc.duplicateProject(activeProjectId);
    setBusyAction(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    addToast({ tone: 'success', title: t('result.duplicatedToast', { name: res.data.project.name }) });
    await refreshProjects();
    await openProjectWorkspace(res.data.project.id, 'workflow');
  };

  return (
    <div className="stack-lg">
      <div className="row-between">
        <h1>{t('result.title')}</h1>
        <div className="row-wrap">
          <Button size="sm" variant="secondary" onClick={() => setActiveView('workflow')}>
            {t('nav.workflow')}
          </Button>
          <Button size="sm" loading={loading} onClick={() => void loadRenders()}>
            <Icon name="refresh" size={15} />
            <span>{t('common.refresh')}</span>
          </Button>
        </div>
      </div>

      {error && <ErrorBanner code={error.code} params={error.params} />}

      {renderNode.state === 'running' && (
        <ErrorBanner
          tone="info"
          message={t('result.exporting', {
            format: snapshot?.project.formats.join(', ') ?? '9:16',
            eta: `${Math.max(10, Math.round((1 - (renderNode.progress ?? 0)) * 30))}s`,
          })}
          action={
            <Button
              size="sm"
              variant="danger"
              loading={busyAction === 'cancel'}
              onClick={() => {
                void (async () => {
                  setBusyAction('cancel');
                  await ipc.cancelPipeline(activeProjectId);
                  setBusyAction(null);
                  await openProjectWorkspace(activeProjectId, 'workflow');
                })();
              }}
            >
              {t('workflow.cancel')}
            </Button>
          }
        />
      )}

      {renderNode.state === 'error' && (
        <ErrorBanner
          tone="danger"
          code="RENDER_FAILED"
          action={
            <div className="row-wrap">
              <Button
                size="sm"
                variant="primary"
                loading={busyAction === 'retry'}
                onClick={() => void handleRetryRender()}
              >
                {t('common.retry')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setDiagOpen(true)}
              >
                {t('result.exportDiag')}
              </Button>
            </div>
          }
        />
      )}

      {!loading && renders.length === 0 ? (
        <Card title={t('result.emptyTitle')} subtitle={t('result.emptyHint')}>
          <Button variant="primary" onClick={() => setActiveView('workflow')}>
            {t('nav.workflow')}
          </Button>
        </Card>
      ) : (
        <>
          {renders.length > 0 && (formatCounts['9:16'] > 0 && formatCounts['16:9'] > 0) && (
            <div className="tabs" role="tablist" aria-label={t('result.title')}>
              {(
                [
                  { id: 'all', label: t('result.formatAll') },
                  { id: '9:16', label: t('result.vertical') },
                  { id: '16:9', label: t('result.horizontal') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className="tabs__tab"
                  aria-selected={formatFilter === tab.id}
                  onClick={() => setFormatFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          <div className="grid-2">
            {visibleRenders.map((render) => {
            const sizeMb = render.sizeBytes
              ? (render.sizeBytes / (1024 * 1024)).toFixed(1)
              : '0.0';
            const qaIssues = parseQaIssues(render.qaReportJson);

            return (
              <Card
                key={render.id}
                title={
                  <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <span>
                      {render.format === '9:16' ? t('result.vertical') : t('result.horizontal')}
                    </span>
                    {render.seenAt === null && (
                      <StatusBadge tone="success">{t('result.newBadge')}</StatusBadge>
                    )}
                  </span>
                }
                subtitle={`${t('result.createdAt', { time: formatCreatedAt(render.createdAt, uiLang) })} · ${formatDurationSec(render.durationMs)} · ${t('result.sizeMb', { mb: sizeMb })} · ${t('result.engineLabel', { engine: render.engine })}`}
              >
                <div className="stack-md">
                  {videoPlaybackFailed[render.id] ? (
                    <ErrorBanner tone="info" message={t('result.videoUnsupported')} />
                  ) : (
                    <video
                      className="render-video"
                      controls
                      preload="metadata"
                      src={toFileUrl(render.filePath)}
                      onPlay={() => handleMarkSeen(render.id)}
                      onError={() =>
                        setVideoPlaybackFailed((prev) => ({ ...prev, [render.id]: true }))
                      }
                    />
                  )}

                  <div className="field__hint mono">{render.filePath}</div>

                  <div className="row-wrap">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => void handleOpenFolder()}
                    >
                      <Icon name="folder" size={15} />
                      <span>{t('result.openFolder')}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleCopyPath(render.filePath)}
                    >
                      {t('result.copyPath')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(render.id)}
                    >
                      <Icon name="trash" size={15} />
                      <span>{t('result.deleteVideo')}</span>
                    </Button>
                  </div>

                  {confirmDeleteId === render.id && (
                    <ErrorBanner
                      tone="danger"
                      message={t('result.deleteConfirm')}
                      action={
                        <div className="row">
                          <Button
                            size="sm"
                            variant="danger"
                            loading={deletingId === render.id}
                            onClick={() => void handleDeleteRender(render.id)}
                          >
                            {t('common.delete')}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                            {t('common.cancel')}
                          </Button>
                        </div>
                      }
                    />
                  )}

                  <div className="stack-xs">
                    <strong>{t('result.qaTitle')}</strong>
                    {qaIssues === null ? (
                      <span className="field__hint">{t('result.qaNoDetails')}</span>
                    ) : qaIssues.length === 0 ? (
                      <StatusBadge tone="success">{t('result.qaOk')}</StatusBadge>
                    ) : (
                      <div className="stack-xs">
                        <StatusBadge tone="warning">
                          {t('result.qaIssues', { n: qaIssues.length })}
                        </StatusBadge>
                        {qaIssues.map((msg, idx) => (
                          <span key={idx} className="field__hint">
                            • {msg}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
          </div>
        </>
      )}

      <Card>
        <div className="row-wrap">
          <Button
            variant="secondary"
            loading={busyAction === 'rerun'}
            onClick={() => void handleRerunCompose()}
          >
            {t('result.rerunBtn')}
          </Button>
          <Button
            variant="secondary"
            loading={busyAction === 'dup'}
            onClick={() => void handleDuplicate()}
          >
            {t('result.duplicateBtn')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => setDiagOpen(true)}
          >
            {t('result.exportDiag')}
          </Button>
        </div>
      </Card>

      <DiagnosticsModal
        open={diagOpen}
        projectId={activeProjectId}
        onClose={() => setDiagOpen(false)}
      />
    </div>
  );
}

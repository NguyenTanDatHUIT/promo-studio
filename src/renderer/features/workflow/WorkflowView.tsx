import { useEffect, useMemo, useState } from 'react';
import type { NodeId } from '@shared/schemas/common';
import { WORKFLOW_NODES } from '@shared/workflow';
import { Button, Card, DiagnosticsModal, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT, type I18nKey } from '../../i18n';
import { WORKFLOW_NODE_KEYS } from '../../i18n/keys';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { WorkflowDiagram } from './WorkflowDiagram';
import { WorkflowDrawer } from './WorkflowDrawer';
import { hydrateWorkflowState } from './workflowHydration';

type BottomTab = 'log' | 'results' | 'stills';

const WORKFLOW_TAB_KEYS: Record<BottomTab, I18nKey> = {
  log: 'workflow.tab.log',
  results: 'workflow.tab.results',
  stills: 'workflow.tab.stills',
};

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export function WorkflowView() {
  const { t, tError } = useT();
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const snapshot = useAppStore((s) => s.activeProjectSnapshot);
  const liveEvents = useAppStore((s) => s.liveEvents);
  const streamConnected = useAppStore((s) => s.streamConnected);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const openProjectReview = useAppStore((s) => s.openProjectReview);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const addToast = useAppStore((s) => s.addToast);

  const [selectedNodeId, setSelectedNodeId] = useState<NodeId | null>(null);
  const [bottomTab, setBottomTab] = useState<BottomTab>('log');
  const [busyAction, setBusyAction] = useState<'start' | 'cancel' | 'resume' | 'retry' | null>(null);
  const [diagOpen, setDiagOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (activeProjectId && snapshot?.project.id !== activeProjectId) {
      void openProjectWorkspace(activeProjectId, 'workflow');
    }
  }, [activeProjectId, openProjectWorkspace, snapshot?.project.id]);

  const hydrated = useMemo(
    () =>
      hydrateWorkflowState(
        snapshot,
        liveEvents,
        settings?.reviewStoryboard ?? true,
      ),
    [liveEvents, settings?.reviewStoryboard, snapshot],
  );

  useEffect(() => {
    if (!hydrated.isRunning) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hydrated.isRunning]);

  if (!activeProjectId || !snapshot) {
    return (
      <Card>
        <div className="stack-md">
          <p className="muted">{t('workflow.noProjectSelected')}</p>
          <div>
            <Button variant="primary" onClick={() => setActiveView('library')}>
              {t('nav.library')}
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const activeMeta = hydrated.activeNodeId
    ? hydrated.nodes[hydrated.activeNodeId]
    : null;
  const elapsedMs = hydrated.startedAt ? Math.max(0, nowMs - hydrated.startedAt) : 0;
  const stills = hydrated.eventArtifacts.filter((a) => a.kind === 'still');

  const handleStart = async () => {
    setBusyAction('start');
    const res = await ipc.startPipeline(activeProjectId);
    setBusyAction(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    await openProjectWorkspace(activeProjectId, 'workflow');
  };

  const handleCancel = async () => {
    setBusyAction('cancel');
    const res = await ipc.cancelPipeline(activeProjectId);
    setBusyAction(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    addToast({ tone: 'info', title: t('workflow.cancelledToast') });
    await openProjectWorkspace(activeProjectId, 'workflow');
  };

  const handleResume = async () => {
    setBusyAction('resume');
    const res = await ipc.resumePipeline(activeProjectId);
    setBusyAction(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    await openProjectWorkspace(activeProjectId, 'workflow');
  };

  const handleRetryNode = async (nodeId: NodeId) => {
    setBusyAction('retry');
    const res = await ipc.retryNode(activeProjectId, nodeId);
    setBusyAction(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    setSelectedNodeId(null);
    await openProjectWorkspace(activeProjectId, 'workflow');
  };

  const openGate = (gate: 'script_approval' | 'storyboard_approval') => {
    setSelectedNodeId(null);
    openProjectReview(
      activeProjectId,
      gate === 'script_approval' ? 'script_review' : 'storyboard_review',
    );
  };

  const handleSelectNode = (nodeId: NodeId) => {
    const nodeState = hydrated.nodes[nodeId].state;
    if (
      nodeState === 'waiting' &&
      (nodeId === 'script_approval' || nodeId === 'storyboard_approval')
    ) {
      openGate(nodeId);
      return;
    }
    setSelectedNodeId(nodeId);
  };

  const barModifier = hydrated.waitingNode
    ? 'wf-bar--waiting'
    : hydrated.isRunning
      ? 'wf-bar--running'
      : hydrated.errorNodeId
        ? 'wf-bar--error'
        : hydrated.isDone
          ? 'wf-bar--done'
          : '';

  const barTitle = hydrated.waitingNode
    ? t('workflow.waitingYou', { name: t(WORKFLOW_NODE_KEYS[hydrated.waitingNode]) })
    : hydrated.isRunning && activeMeta
      ? t('workflow.working', { name: t(WORKFLOW_NODE_KEYS[activeMeta.id]) })
      : hydrated.errorNodeId
        ? t('workflow.errorHeader', { name: t(WORKFLOW_NODE_KEYS[hydrated.errorNodeId]) })
        : hydrated.isDone
          ? t('workflow.doneHeader')
          : t('workflow.idleHeader');

  return (
    <div className="stack-lg">
      <div className="row-between">
        <h1>{snapshot.project.name}</h1>
        <div className="row-wrap">
          {!streamConnected && <StatusBadge tone="warning">{t('workflow.syncing')}</StatusBadge>}
          {(hydrated.hasRenders || hydrated.isDone) && (
            <Button variant="primary" onClick={() => setActiveView('render')}>
              {t('workflow.viewResults')}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void openProjectWorkspace(activeProjectId, 'workflow')}
          >
            <Icon name="refresh" size={15} />
            <span>{t('common.refresh')}</span>
          </Button>
        </div>
      </div>

      <div className={`wf-bar ${barModifier}`.trim()}>
        <div>
          <div className="wf-bar__title">
            {hydrated.isRunning && !hydrated.waitingNode && (
              <span className="wf-live-dot" aria-hidden="true" />
            )}
            <span>{barTitle}</span>
          </div>
          <div className="wf-bar__sub tabular-nums">
            {t('workflow.step', {
              done: hydrated.doneCount,
              total: WORKFLOW_NODES.length,
            })}
            {activeMeta && activeMeta.attempts > 1 && (
              <> · {t('workflow.attempt', { n: activeMeta.attempts, max: 3 })}</>
            )}
            {hydrated.startedAt && (
              <> · {t('workflow.elapsed', { time: formatElapsed(elapsedMs) })}</>
            )}
          </div>
        </div>

        <div className="row-wrap">
          {hydrated.waitingNode && (
            <Button variant="primary" onClick={() => openGate(hydrated.waitingNode!)}>
              {t('workflow.openReview')}
            </Button>
          )}
          {!hydrated.isRunning &&
            !hydrated.waitingNode &&
            !hydrated.isDone &&
            !hydrated.isInterrupted &&
            !hydrated.errorNodeId && (
              <Button
                variant="primary"
                loading={busyAction === 'start' || busyAction === 'resume'}
                onClick={() => void (hydrated.doneCount > 0 ? handleResume() : handleStart())}
              >
                {hydrated.doneCount > 0 ? t('error.continue') : t('workflow.startAction')}
              </Button>
            )}
          {hydrated.isRunning && (
            <Button
              variant="danger"
              loading={busyAction === 'cancel'}
              onClick={() => void handleCancel()}
            >
              {t('workflow.cancel')}
            </Button>
          )}
          {hydrated.errorNodeId && !hydrated.isInterrupted && (
            <Button
              variant="primary"
              loading={busyAction === 'retry'}
              onClick={() => void handleRetryNode(hydrated.errorNodeId!)}
            >
              {t('workflow.rerunStep')}
            </Button>
          )}
          {Object.values(hydrated.nodes).some((node) => node.state === 'error') && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDiagOpen(true)}
            >
              {t('result.exportDiag')}
            </Button>
          )}
        </div>
      </div>

      {hydrated.isInterrupted && (
        <ErrorBanner
          tone="warning"
          code="INTERRUPTED"
          action={
            <Button
              variant="primary"
              loading={busyAction === 'resume'}
              onClick={() => void handleResume()}
            >
              {t('error.continue')}
            </Button>
          }
        />
      )}

      {settings?.voiceEngine === 'mock' && (
        <ErrorBanner
          tone="warning"
          message={t('workflow.mockVoiceWarning')}
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() => void updateSettings({ voiceEngine: 'edge' }, true)}
            >
              {t('settings.voice.switchToEdge')}
            </Button>
          }
        />
      )}

      <WorkflowDiagram
        nodes={hydrated.nodes}
        activeLoops={hydrated.activeLoops}
        selectedNodeId={selectedNodeId}
        onSelectNode={handleSelectNode}
      />

      <Card>
        <div className="tabs" role="tablist" aria-label={t('workflow.title')}>
          {(['log', 'results', 'stills'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              className="tabs__tab"
              aria-selected={bottomTab === tab}
              onClick={() => setBottomTab(tab)}
            >
              {t(WORKFLOW_TAB_KEYS[tab])}
            </button>
          ))}
        </div>

        {bottomTab === 'log' && (
          <div
            className="wf-log-box"
            role="log"
            tabIndex={0}
            aria-label={t('workflow.tab.log')}
          >
            {hydrated.logs.length === 0 ? (
              <span className="muted">{t('workflow.emptyLogs')}</span>
            ) : (
              hydrated.logs.map((entry, idx) => (
                <div key={idx} className={`wf-log-row--${entry.level}`}>
                  [{t(WORKFLOW_NODE_KEYS[entry.node])}] {entry.text}
                </div>
              ))
            )}
          </div>
        )}

        {bottomTab === 'results' && (
          <div className="stack-sm">
            {hydrated.persistedArtifacts.length === 0 ? (
              <span className="muted">{t('workflow.emptyResults')}</span>
            ) : (
              hydrated.persistedArtifacts.map((art) => (
                <div key={art.id} className="row-between">
                  <strong>
                    {art.kind} · v{art.version}
                  </strong>
                  <span className="field__hint">{art.summary ?? art.status ?? ''}</span>
                </div>
              ))
            )}
          </div>
        )}

        {bottomTab === 'stills' && (
          <div className="stack-sm">
            {stills.length === 0 ? (
              <span className="muted">{t('workflow.emptyStills')}</span>
            ) : (
              stills.map((still, idx) => (
                <div key={idx} className="field__hint mono">
                  {still.ref}
                </div>
              ))
            )}
          </div>
        )}
      </Card>

      <WorkflowDrawer
        nodeId={selectedNodeId}
        nodeState={selectedNodeId ? hydrated.nodes[selectedNodeId] : null}
        runs={selectedNodeId ? hydrated.nodeRunsByNode[selectedNodeId] : []}
        logs={hydrated.logs}
        artifacts={hydrated.eventArtifacts}
        persistedArtifacts={hydrated.persistedArtifacts}
        retrying={busyAction === 'retry'}
        onClose={() => setSelectedNodeId(null)}
        onRetryNode={(nodeId) => void handleRetryNode(nodeId)}
        onOpenGate={openGate}
      />

      <DiagnosticsModal
        open={diagOpen}
        projectId={activeProjectId}
        onClose={() => setDiagOpen(false)}
      />
    </div>
  );
}

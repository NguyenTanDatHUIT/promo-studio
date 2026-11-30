import type { NodeId } from '@shared/schemas/common';
import type { ArtifactSummary, NodeRunSummary } from '@shared/ipc-contract';
import { Button, Drawer, StatusBadge } from '../../components';
import { formatDateTime, useT } from '../../i18n';
import { WORKFLOW_NODE_KEYS, WORKFLOW_STATE_KEYS } from '../../i18n/keys';
import type { NodeVisualState, WorkflowArtifactEntry, WorkflowLogEntry } from './workflowHydration';

export interface WorkflowDrawerProps {
  nodeId: NodeId | null;
  nodeState: NodeVisualState | null;
  runs: NodeRunSummary[];
  logs: WorkflowLogEntry[];
  artifacts: WorkflowArtifactEntry[];
  persistedArtifacts: ArtifactSummary[];
  retrying: boolean;
  onClose: () => void;
  onRetryNode: (nodeId: NodeId) => void;
  onOpenGate: (gate: 'script_approval' | 'storyboard_approval') => void;
}

export function WorkflowDrawer({
  nodeId,
  nodeState,
  runs,
  logs,
  artifacts,
  persistedArtifacts,
  retrying,
  onClose,
  onRetryNode,
  onOpenGate,
}: WorkflowDrawerProps) {
  const { t, lang } = useT();

  if (!nodeId || !nodeState) {
    return null;
  }

  const stateTone =
    nodeState.state === 'done'
      ? 'success'
      : nodeState.state === 'error'
        ? 'danger'
        : nodeState.state === 'waiting'
          ? 'warning'
          : nodeState.state === 'running'
            ? 'info'
            : 'neutral';

  const nodeLogs = logs.filter((entry) => entry.node === nodeId);
  const nodeArtifacts = artifacts.filter((entry) => entry.node === nodeId);
  const matchedPersisted = persistedArtifacts.filter(
    (art) => art.producedBy === nodeId || (nodeId === 'ingest' && art.kind === 'project_input'),
  );

  const isGate = nodeId === 'script_approval' || nodeId === 'storyboard_approval';
  const canRetry = nodeId !== 'done' && nodeState.state !== 'running';

  return (
    <Drawer
      open={Boolean(nodeId)}
      title={`${t('workflow.drawer.title')}: ${t(WORKFLOW_NODE_KEYS[nodeId])}`}
      onClose={onClose}
      footer={
        <div className="row-wrap">
          {isGate && (
            <Button variant="primary" onClick={() => onOpenGate(nodeId)}>
              {t('workflow.openReview')}
            </Button>
          )}
          {canRetry && (
            <Button
              variant="secondary"
              loading={retrying}
              onClick={() => onRetryNode(nodeId)}
            >
              {t('workflow.rerunStep')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      }
    >
      <div className="stack-lg">
        <div className="row-between">
          <span className="field__label">{t('workflow.drawer.state')}</span>
          <StatusBadge tone={stateTone}>
            {t(WORKFLOW_STATE_KEYS[nodeState.state])}
          </StatusBadge>
        </div>

        {nodeState.errorCode && (
          <div className="field__hint mono">
            {t('workflow.drawer.errorCode', { code: nodeState.errorCode })}
          </div>
        )}

        <div className="stack-sm">
          <strong>{t('workflow.drawer.attempts', { n: Math.max(runs.length, nodeState.attempts) })}</strong>
          {runs.length > 0 && (
            <div className="stack-xs">
              {runs.map((run) => (
                <div key={run.id} className="row-between">
                  <span className="tabular-nums">#{run.attempt}</span>
                  <span>{t(WORKFLOW_STATE_KEYS[run.state])}</span>
                  {run.startedAt && (
                    <span className="field__hint tabular-nums">
                      {formatDateTime(lang, run.startedAt)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack-sm">
          <strong>{t('workflow.drawer.outputs')}</strong>
          {nodeArtifacts.length === 0 && matchedPersisted.length === 0 ? (
            <span className="field__hint">{t('workflow.drawer.noOutputs')}</span>
          ) : (
            <div className="stack-xs">
              {matchedPersisted.map((art) => (
                <div key={art.id} className="field__hint">
                  {art.kind} v{art.version} {art.status ? `(${art.status})` : ''}
                </div>
              ))}
              {nodeArtifacts.map((art, idx) => (
                <div key={idx} className="field__hint mono">
                  [{art.kind}] {art.ref}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack-sm">
          <strong>{t('workflow.drawer.logs')}</strong>
          {nodeLogs.length === 0 ? (
            <span className="field__hint">{t('workflow.drawer.noLogs')}</span>
          ) : (
            <div className="wf-log-box">
              {nodeLogs.map((entry, idx) => (
                <div key={idx} className={`wf-log-row--${entry.level}`}>
                  {entry.text}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Drawer>
  );
}

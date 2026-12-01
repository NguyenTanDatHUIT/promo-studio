import type { AssetRef } from '@shared/schemas/common';
import type { ReviewReport } from '@shared/schemas/review';
import type { Script, StoryboardScene } from '@shared/schemas/script-storyboard';
import { Button, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { REVIEW_SEVERITY_KEYS, TRANSITION_LABEL_KEYS } from '../../i18n/keys';
import { ScenePropsEditor } from '../storyboard-review/ScenePropsEditor';

const TRANSITIONS: readonly StoryboardScene['transitionIn'][] = [
  'cut',
  'fade',
  'slide',
  'zoom',
  'wipe',
] as const;

export interface StudioInspectorProps {
  selectedScene: StoryboardScene;
  selectedIdx: number;
  totalScenes: number;
  script: Script | null;
  assets: AssetRef[];
  review: ReviewReport | null;
  dirty: boolean;
  canApprove: boolean;
  note: string;
  busyAction: 'save' | 'rewrite' | 'approve' | null;
  onUpdateScene: (updater: (scene: StoryboardScene) => StoryboardScene) => void;
  onMoveScene: (delta: -1 | 1) => void;
  onDeleteScene: () => void;
  onToggleAsset: (assetId: string) => void;
  onNoteChange: (val: string) => void;
  onSaveEdits: () => void;
  onRequestChanges: () => void;
  onApprove: () => void;
}

export function StudioInspector({
  selectedScene,
  selectedIdx,
  totalScenes,
  script,
  assets,
  review,
  dirty,
  canApprove,
  note,
  busyAction,
  onUpdateScene,
  onMoveScene,
  onDeleteScene,
  onToggleAsset,
  onNoteChange,
  onSaveEdits,
  onRequestChanges,
  onApprove,
}: StudioInspectorProps) {
  const { t } = useT();

  const speechText = selectedScene.lineIds
    .map((id) => script?.lines.find((l) => l.id === id)?.text ?? id)
    .join(' ');

  return (
    <section className="studio-panel" aria-label={t('studio.inspectorTitle')}>
      <div className="studio-panel__head">
        <span>
          {t('review.scenes.sceneItem', {
            index: selectedIdx + 1,
            type: selectedScene.sceneType,
          })}
        </span>
        <div className="row">
          <Button
            size="sm"
            variant="ghost"
            disabled={selectedIdx === 0}
            aria-label={t('studio.inspector.moveUp')}
            onClick={() => onMoveScene(-1)}
          >
            <Icon name="chevronUp" size={14} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={selectedIdx >= totalScenes - 1}
            aria-label={t('studio.inspector.moveDown')}
            onClick={() => onMoveScene(1)}
          >
            <Icon name="chevronDown" size={14} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={totalScenes <= 3}
            aria-label={t('review.scenes.remove')}
            onClick={onDeleteScene}
          >
            <Icon name="trash" size={14} />
          </Button>
        </div>
      </div>

      <div className="studio-panel__body">
        {selectedScene.minSec && (
          <div className="row-between">
            <span className="field__label">{t('studio.inspector.durationLabel')}</span>
            <StatusBadge tone="info">
              {t('review.scenes.minSec', { sec: selectedScene.minSec })}
            </StatusBadge>
          </div>
        )}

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
              onUpdateScene((curr) => ({ ...curr, transitionIn: nextTr }));
            }}
          >
            {TRANSITIONS.map((tr) => (
              <option key={tr} value={tr}>
                {t(TRANSITION_LABEL_KEYS[tr])}
              </option>
            ))}
          </select>
        </div>

        <ScenePropsEditor scene={selectedScene} onUpdateScene={onUpdateScene} />

        {assets.length > 0 && (
          <div className="stack-xs">
            <span className="field__label">{t('review.scenes.image')}</span>
            <div className="row-wrap">
              {assets.map((asset) => {
                const selected = selectedScene.assetIds.includes(asset.id);
                return (
                  <Button
                    key={asset.id}
                    size="sm"
                    variant={selected ? 'primary' : 'secondary'}
                    aria-pressed={selected}
                    onClick={() => onToggleAsset(asset.id)}
                  >
                    <Icon name="image" size={13} />
                    <span>{asset.id}</span>
                  </Button>
                );
              })}
            </div>
          </div>
        )}

        <div className="stack-xs">
          <span className="field__label">{t('review.scenes.speech')}</span>
          <div className="spoken-preview-box">{speechText}</div>
          <span className="field__hint">{t('review.scenes.speechLocked')}</span>
        </div>

        {review && review.issues.length > 0 && (
          <div className="stack-xs">
            <strong className="field__label">
              {t('review.scenes.issues', { n: review.issues.length })}
            </strong>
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
        )}

        {!canApprove && (
          <ErrorBanner tone="warning" message={t('review.scenes.approveBlocked')} />
        )}

        <div className="stack-sm">
          <div className="field">
            <label htmlFor="scene-rewrite-note" className="field__label">
              {t('review.scenes.note')}
            </label>
            <input
              id="scene-rewrite-note"
              className="input"
              value={note}
              onChange={(event) => onNoteChange(event.target.value)}
            />
          </div>

          <div className="row-wrap">
            <Button
              size="sm"
              variant="secondary"
              loading={busyAction === 'rewrite'}
              onClick={onRequestChanges}
            >
              {t('review.scenes.requestRewrite')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!dirty}
              loading={busyAction === 'save'}
              onClick={onSaveEdits}
            >
              {t('review.scenes.saveEdits')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!canApprove}
              loading={busyAction === 'approve'}
              onClick={onApprove}
            >
              <Icon name="check" size={14} />
              <span>{t('review.scenes.approve')}</span>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

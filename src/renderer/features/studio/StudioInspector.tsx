import type { StoryboardAssetPreview } from '@shared/ipc-contract';
import type { AssetRef } from '@shared/schemas/common';
import type { ReviewReport } from '@shared/schemas/review';
import type { Script, StoryboardScene } from '@shared/schemas/script-storyboard';
import { Button, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import {
  PRODUCT_PLACEMENTS,
  PRODUCT_PLACEMENT_LABEL_KEYS,
  REVIEW_SEVERITY_KEYS,
  TRANSITION_LABEL_KEYS,
} from '../../i18n/keys';
import {
  getEffectiveProductPlacement,
  getSceneProductAssetIds,
  supportsProductPlacementSelector,
} from '../storyboard-review/productHelpers';
import { ScenePropsEditor } from '../storyboard-review/ScenePropsEditor';
import {
  formatStoryboardOverflowDetails,
  type StoryboardOverflowEntry,
} from '../storyboard-review/slotLimits';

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
  projectAssets: StoryboardAssetPreview[];
  review: ReviewReport | null;
  overflows: StoryboardOverflowEntry[];
  hasBlockingIssues: boolean;
  blockingIssuesCount: number;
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
  projectAssets,
  review,
  overflows,
  hasBlockingIssues,
  blockingIssuesCount,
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
  const assetPreviewById = new Map(projectAssets.map((a) => [a.id, a]));
  const selectedSceneProductIds = getSceneProductAssetIds(selectedScene, projectAssets);
  const selectedScenePlacement = getEffectiveProductPlacement(selectedScene);
  const showPlacementSelector = supportsProductPlacementSelector(
    selectedScene,
    selectedSceneProductIds,
  );
  const savePreferred = dirty && overflows.length === 0 && !hasBlockingIssues;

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

        {selectedSceneProductIds.length > 0 && (
          <div className="product-review-box">
            <div className="stack-sm">
              <span className="field__label">{t('review.scenes.productImage')}</span>
              <div className="product-review-thumbs">
                {selectedSceneProductIds.map((assetId) => {
                  const preview = assetPreviewById.get(assetId);
                  return (
                    <div key={assetId} className="product-review-thumb-item">
                      {preview?.dataUrl ? (
                        <img
                          src={preview.dataUrl}
                          alt={t('review.scenes.productImageAlt', { index: selectedIdx + 1 })}
                          className="product-review-thumb"
                        />
                      ) : (
                        <div className="product-review-thumb product-review-thumb--placeholder">
                          <Icon name="info" size={18} />
                        </div>
                      )}
                      <div className="stack-xs">
                        {preview?.width && preview?.height && (
                          <span className="field__hint tabular-nums">
                            {t('review.scenes.productDimensions', {
                              width: preview.width,
                              height: preview.height,
                            })}
                          </span>
                        )}
                        {preview?.hasAlpha && (
                          <StatusBadge tone="success">{t('wizard.assetAlpha')}</StatusBadge>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {showPlacementSelector && (
              <div className="field">
                <span id="studio-product-placement-label" className="field__label">
                  {t('review.scenes.productPlacement')}
                </span>
                <div
                  className="segmented segmented--wrap"
                  role="group"
                  aria-labelledby="studio-product-placement-label"
                >
                  {PRODUCT_PLACEMENTS.map((placement) => (
                    <button
                      key={placement}
                      type="button"
                      className="segmented__btn"
                      aria-pressed={selectedScenePlacement === placement}
                      onClick={() =>
                        onUpdateScene((curr) => ({
                          ...curr,
                          props: { ...curr.props, productPlacement: placement },
                        }))
                      }
                    >
                      {t(PRODUCT_PLACEMENT_LABEL_KEYS[placement])}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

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
          <ErrorBanner
            tone={overflows.length > 0 || hasBlockingIssues ? 'warning' : dirty ? 'info' : 'warning'}
            message={
              overflows.length > 0
                ? t('review.scenes.overflowSummary', {
                    details: formatStoryboardOverflowDetails(overflows),
                  })
                : hasBlockingIssues
                  ? t('review.scenes.blockingIssuesSummary', {
                      n: Math.max(1, blockingIssuesCount),
                    })
                  : dirty
                    ? t('review.scenes.saveBeforeApprove')
                    : t('review.scenes.approveBlocked')
            }
          />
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
              variant={savePreferred ? 'primary' : 'secondary'}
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

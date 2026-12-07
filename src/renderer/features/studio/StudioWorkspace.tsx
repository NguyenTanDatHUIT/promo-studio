import { useEffect, useMemo, useState } from 'react';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { useAudioPreview } from '../script-review/useAudioPreview';
import { StudioInspector } from './StudioInspector';
import { StudioPreview } from './StudioPreview';
import { StudioResourcePanel } from './StudioResourcePanel';
import { StudioTimeline } from './StudioTimeline';
import { computeTimelineLayout } from './sceneCatalogData';
import { useStudioBoard } from './useStudioBoard';

export function StudioWorkspace() {
  const { t } = useT();
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const snapshot = useAppStore((s) => s.activeProjectSnapshot);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const refreshProjects = useAppStore((s) => s.refreshProjects);

  const board = useStudioBoard(activeProjectId);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const { playingLineId, loadingAudioId, toggleLinePreview } = useAudioPreview(
    activeProjectId,
    board.script?.language,
  );

  const targetDurationSec = snapshot?.project.durationSec ?? board.script?.estimatedSec ?? 30;
  const layout = useMemo(
    () =>
      board.editedBoard
        ? computeTimelineLayout(board.editedBoard, board.script, targetDurationSec)
        : { totalSec: targetDurationSec, sceneSegments: [], voiceSegments: [] },
    [board.editedBoard, board.script, targetDurationSec],
  );

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setPlayheadSec((prev) => {
        const next = prev + 0.5;
        if (next >= layout.totalSec) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, layout.totalSec]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === 'Enter' && board.canApprove) {
        event.preventDefault();
        void board.handleApprove();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [board]);

  if (!activeProjectId) {
    return <ErrorBanner tone="info" message={t('review.script.noProjectSelected')} />;
  }

  const activeLine =
    (board.selectedScene &&
      board.script?.lines.find((l) => board.selectedScene!.lineIds.includes(l.id))) ??
    board.script?.lines[0] ??
    null;

  return (
    <div className="studio-shell">
      <div className="studio-header">
        <div className="studio-header__title">
          <h1 className="studio-header__h1">{t('review.scenes.title')}</h1>
          {board.approval?.decision === 'approved' && (
            <StatusBadge tone="success">{t('review.scenes.approvedBadge')}</StatusBadge>
          )}
          {board.dirty && <StatusBadge tone="warning">{t('studio.unsavedChanges')}</StatusBadge>}
        </div>

        <div className="row-wrap">
          <Button
            size="sm"
            variant="primary"
            disabled={!board.canApprove}
            loading={board.busyAction === 'approve'}
            onClick={() => void board.handleApprove()}
          >
            <Icon name="check" size={14} />
            <span>{t('review.scenes.approve')}</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!board.dirty}
            loading={board.busyAction === 'save'}
            onClick={() => void board.handleSaveEdits()}
          >
            {t('review.scenes.saveEdits')}
          </Button>
          {board.approval?.decision === 'approved' && snapshot?.project.status !== 'running' && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void (async () => {
                  const res = await ipc.resumePipeline(activeProjectId);
                  if (!res.ok) {
                    board.setError(extractFailure(res));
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
          <Button size="sm" variant="ghost" onClick={() => setActiveView('script_review')}>
            {t('review.scenes.goToScript')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setActiveView('workflow')}>
            {t('nav.workflow')}
          </Button>
          <Button size="sm" loading={board.loading} onClick={() => void board.loadWorkspace()}>
            <Icon name="refresh" size={14} />
            <span>{t('common.refresh')}</span>
          </Button>
        </div>
      </div>

      {board.error && <ErrorBanner code={board.error.code} params={board.error.params} />}

      {!board.loading && !board.editedBoard ? (
        <Card title={t('review.scenes.emptyTitle')} subtitle={t('review.scenes.emptyHint')}>
          <Button variant="secondary" onClick={() => setActiveView('script_review')}>
            {t('review.scenes.goToScript')}
          </Button>
        </Card>
      ) : (
        board.editedBoard &&
        board.selectedScene && (
          <>
            <div className="studio-workbench">
              <StudioResourcePanel
                assets={board.assets}
                selectedAssetIds={board.selectedScene.assetIds}
                script={board.script}
                normalizedLines={board.normalizedLines}
                playingLineId={playingLineId}
                loadingAudioId={loadingAudioId}
                activeThemeId={board.editedBoard.themeId}
                onAddImage={() => void board.handleAddImage()}
                onToggleAssetOnScene={board.handleToggleAssetOnScene}
                onPreviewLine={(line) => void toggleLinePreview(line)}
                onOpenScriptReview={() => setActiveView('script_review')}
                onAddSceneFromCatalog={board.handleAddScene}
                onReplaceSceneFromCatalog={board.handleReplaceScene}
                onChangeTheme={board.handleThemeChange}
                onOpenVoiceSettings={() => {
                  setSettingsTab('voice');
                  setActiveView('settings');
                }}
              />

              <StudioPreview
                selectedScene={board.selectedScene}
                selectedSceneIndex={board.selectedIdx}
                activeLine={activeLine}
                themeId={board.editedBoard.themeId}
                aspect={board.aspect}
                availableAspects={board.editedBoard.formats}
                playheadSec={playheadSec}
                totalSec={layout.totalSec}
                isPlaying={isPlaying}
                renders={board.renders}
                onAspectChange={board.setAspect}
                onTogglePlay={() => setIsPlaying((prev) => !prev)}
              />

              <StudioInspector
                selectedScene={board.selectedScene}
                selectedIdx={board.selectedIdx}
                totalScenes={board.editedBoard.scenes.length}
                script={board.script}
                assets={board.assets}
                projectAssets={board.projectAssets}
                review={board.review}
                overflows={board.overflows}
                hasBlockingIssues={board.hasBlockingIssues}
                blockingIssuesCount={board.blockingIssuesCount}
                dirty={board.dirty}
                canApprove={board.canApprove}
                note={board.note}
                busyAction={board.busyAction}
                onUpdateScene={board.updateSelectedScene}
                onMoveScene={board.handleMoveScene}
                onDeleteScene={board.handleDeleteScene}
                onToggleAsset={board.handleToggleAssetOnScene}
                onNoteChange={board.setNote}
                onRequestChanges={() => void board.handleRequestChanges()}
              />
            </div>

            <StudioTimeline
              storyboard={board.editedBoard}
              script={board.script}
              targetDurationSec={targetDurationSec}
              selectedIdx={board.selectedIdx}
              playheadSec={playheadSec}
              playingLineId={playingLineId}
              loadingAudioId={loadingAudioId}
              onSelectScene={(idx, startSec) => {
                board.setSelectedIdx(idx);
                setPlayheadSec(startSec);
              }}
              onSeek={setPlayheadSec}
              onAddScene={() => {
                const isAlgoBoard = board.editedBoard?.scenes.some((s) =>
                  s.sceneType.startsWith('Algo'),
                );
                board.handleAddScene(isAlgoBoard ? 'AlgoArrayTrace' : 'ProductHero');
              }}
              onPreviewLine={(line) => void toggleLinePreview(line)}
            />
          </>
        )
      )}
    </div>
  );
}

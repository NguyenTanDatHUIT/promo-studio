import { useState } from 'react';
import type { RenderRecordSummary } from '@shared/ipc-contract';
import type { AspectRatio } from '@shared/schemas/common';
import type { ScriptLine, StoryboardScene } from '@shared/schemas/script-storyboard';
import { Button, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { TRANSITION_LABEL_KEYS, WIZARD_THEME_KEYS, type VideoThemeId } from '../../i18n/keys';
import { extractSceneSummaryProps, formatTimecode } from './sceneCatalogData';

function toFileUrl(filePath: string): string {
  if (/^(data:|blob:|https?:|file:)/i.test(filePath)) return filePath;
  const normalized = filePath.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`;
}

export interface StudioPreviewProps {
  selectedScene: StoryboardScene | null;
  selectedSceneIndex: number;
  activeLine: ScriptLine | null;
  themeId: string;
  aspect: AspectRatio;
  availableAspects: AspectRatio[];
  playheadSec: number;
  totalSec: number;
  isPlaying: boolean;
  renders: RenderRecordSummary[];
  onAspectChange: (ratio: AspectRatio) => void;
  onTogglePlay: () => void;
}

export function StudioPreview({
  selectedScene,
  selectedSceneIndex,
  activeLine,
  themeId,
  aspect,
  availableAspects,
  playheadSec,
  totalSec,
  isPlaying,
  renders,
  onAspectChange,
  onTogglePlay,
}: StudioPreviewProps) {
  const { t } = useT();
  const [showVideo, setShowVideo] = useState(false);

  const matchingRender =
    renders.find((r) => r.format === aspect) ?? renders[0] ?? null;
  const summary = selectedScene
    ? extractSceneSummaryProps(selectedScene)
    : { title: t('review.scenes.emptyTitle'), subtitle: '' };

  const words = (activeLine?.text ?? '').trim().split(/\s+/).filter(Boolean);
  const ratioInTimeline = totalSec > 0 ? Math.min(0.999, Math.max(0, playheadSec / totalSec)) : 0;
  const activeWordIdx = words.length > 0 ? Math.floor(ratioInTimeline * words.length) % words.length : -1;

  const themeKey = WIZARD_THEME_KEYS[themeId as VideoThemeId];

  return (
    <section className="studio-preview" aria-label={t('studio.previewTitle')}>
      <div className="studio-panel__head">
        <div className="row">
          <span>{t('studio.previewTitle')}</span>
          {themeKey && <StatusBadge tone="neutral">{t(themeKey)}</StatusBadge>}
        </div>

        <div className="row">
          <div className="segmented" role="group" aria-label={t('wizard.format')}>
            {(['9:16', '16:9'] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                className="segmented__btn"
                aria-pressed={aspect === ratio}
                disabled={!availableAspects.includes(ratio) && availableAspects.length > 0}
                onClick={() => onAspectChange(ratio)}
              >
                {ratio}
              </button>
            ))}
          </div>

          {matchingRender && (
            <Button
              size="sm"
              variant={showVideo ? 'primary' : 'secondary'}
              onClick={() => setShowVideo((prev) => !prev)}
            >
              <Icon name="film" size={14} />
              <span>{showVideo ? t('studio.preview.liveCard') : t('studio.preview.renderedVideo')}</span>
            </Button>
          )}
        </div>
      </div>

      <div className="studio-monitor">
        {showVideo && matchingRender ? (
          <video
            className="studio-video-player"
            controls
            src={toFileUrl(matchingRender.filePath)}
          />
        ) : (
          <div
            className={`studio-stage-frame ${
              aspect === '9:16' ? 'studio-stage-frame--9-16' : 'studio-stage-frame--16-9'
            }`}
          >
            <div className="row-between">
              <span className="studio-stage-frame__tag">
                {selectedScene
                  ? t('review.scenes.sceneItem', {
                      index: selectedSceneIndex + 1,
                      type: selectedScene.sceneType,
                    })
                  : t('studio.previewTitle')}
              </span>
              {selectedScene && (
                <span className="studio-stage-frame__tag">
                  {t(TRANSITION_LABEL_KEYS[selectedScene.transitionIn])}
                </span>
              )}
            </div>

            <div className="studio-stage-frame__content">
              <p className="studio-stage-frame__title">{summary.title}</p>
              {summary.subtitle && (
                <p className="studio-stage-frame__sub">{summary.subtitle}</p>
              )}
            </div>

            <div className="studio-karaoke-bar" aria-live="off">
              {words.length === 0 ? (
                <span>{t('studio.preview.noCaptions')}</span>
              ) : (
                words.map((word, idx) => (
                  <span
                    key={`${word}-${idx}`}
                    className={idx === activeWordIdx ? 'studio-karaoke-word--active' : undefined}
                  >
                    {word}
                    {idx < words.length - 1 ? ' ' : ''}
                  </span>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <div className="studio-panel__head">
        <Button size="sm" variant="secondary" onClick={onTogglePlay}>
          <Icon name={isPlaying ? 'pause' : 'play'} size={14} />
          <span>{isPlaying ? t('studio.timeline.pause') : t('studio.timeline.play')}</span>
        </Button>

        <span className="field__hint mono tabular-nums">
          {formatTimecode(playheadSec)} / {formatTimecode(totalSec)}
        </span>
      </div>
    </section>
  );
}

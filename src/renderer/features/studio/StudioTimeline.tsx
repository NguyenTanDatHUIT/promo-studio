import { useMemo, useState } from 'react';
import type { Script, ScriptLine, Storyboard } from '@shared/schemas/script-storyboard';
import { Button, Icon } from '../../components';
import { useT } from '../../i18n';
import { SCRIPT_BEAT_KEYS, TRANSITION_LABEL_KEYS } from '../../i18n/keys';
import { computeTimelineLayout, formatTimecode } from './sceneCatalogData';

export interface StudioTimelineProps {
  storyboard: Storyboard;
  script: Script | null;
  targetDurationSec: number;
  selectedIdx: number;
  playheadSec: number;
  playingLineId: string | null;
  loadingAudioId: string | null;
  onSelectScene: (idx: number, startSec: number) => void;
  onSeek: (sec: number) => void;
  onAddScene: () => void;
  onPreviewLine: (line: ScriptLine) => void;
}

export function StudioTimeline({
  storyboard,
  script,
  targetDurationSec,
  selectedIdx,
  playheadSec,
  playingLineId,
  loadingAudioId,
  onSelectScene,
  onSeek,
  onAddScene,
  onPreviewLine,
}: StudioTimelineProps) {
  const { t } = useT();
  const [zoomPct, setZoomPct] = useState(100);

  const layout = useMemo(
    () => computeTimelineLayout(storyboard, script, targetDurationSec),
    [script, storyboard, targetDurationSec],
  );

  const ticks = useMemo(() => {
    const step = layout.totalSec <= 25 ? 5 : 10;
    const list: number[] = [];
    for (let s = 0; s <= Math.ceil(layout.totalSec); s += step) {
      list.push(s);
    }
    return list;
  }, [layout.totalSec]);

  const playheadPct = layout.totalSec > 0 ? Math.min(100, (playheadSec / layout.totalSec) * 100) : 0;

  return (
    <section className="studio-timeline" aria-label={t('studio.timelineTitle')}>
      <div className="studio-panel__head">
        <div className="row">
          <Icon name="layers" size={15} />
          <span>{t('studio.timelineTitle')}</span>
          <span className="field__hint mono tabular-nums">
            {formatTimecode(playheadSec)} / {formatTimecode(layout.totalSec)}
          </span>
        </div>

        <div className="row">
          <Button size="sm" variant="secondary" onClick={onAddScene}>
            <Icon name="plus" size={14} />
            <span>{t('review.scenes.add')}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('workflow.zoomOut')}
            onClick={() => setZoomPct((prev) => Math.max(80, prev - 20))}
          >
            -
          </Button>
          <span className="field__hint tabular-nums">{zoomPct}%</span>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('workflow.zoomIn')}
            onClick={() => setZoomPct((prev) => Math.min(200, prev + 20))}
          >
            +
          </Button>
        </div>
      </div>

      <div className="studio-timeline__scroll">
        <div className="studio-timeline__canvas" style={{ width: `${zoomPct}%` }}>
          <div
            className="studio-ruler"
            role="slider"
            tabIndex={0}
            aria-label={t('studio.timeline.ruler')}
            aria-valuemin={0}
            aria-valuemax={Math.round(layout.totalSec)}
            aria-valuenow={Math.round(playheadSec)}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
              onSeek(ratio * layout.totalSec);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') {
                event.preventDefault();
                onSeek(Math.min(layout.totalSec, playheadSec + 1));
              } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                onSeek(Math.max(0, playheadSec - 1));
              }
            }}
          >
            {ticks.map((sec) => (
              <span
                key={sec}
                className="studio-ruler__tick mono tabular-nums"
                style={{ left: `${Math.min(96, (sec / layout.totalSec) * 100)}%` }}
              >
                {formatTimecode(sec)}
              </span>
            ))}
            <div className="studio-playhead" style={{ left: `${playheadPct}%` }} />
          </div>

          <div className="studio-track">
            <div className="studio-track__label">
              <Icon name="film" size={14} />
              <span>{t('studio.track.scenes')}</span>
            </div>
            <div className="studio-track__lane">
              {storyboard.scenes.map((scene, idx) => {
                const seg = layout.sceneSegments[idx]!;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    className="studio-clip studio-clip--scene"
                    style={{ flex: `${seg.durationSec} 1 0%` }}
                    aria-pressed={selectedIdx === idx}
                    onClick={() => onSelectScene(idx, seg.startSec)}
                  >
                    <span className="studio-clip__title">
                      #{idx + 1} · {scene.sceneType}
                    </span>
                    <span className="tabular-nums">{Math.round(seg.durationSec)}s</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="studio-track">
            <div className="studio-track__label">
              <Icon name="volume" size={14} />
              <span>{t('studio.track.voice')}</span>
            </div>
            <div className="studio-track__lane">
              {(script?.lines ?? []).length === 0 ? (
                <span className="field__hint">{t('review.script.emptyTitle')}</span>
              ) : (
                (script?.lines ?? []).map((line, idx) => {
                  const seg = layout.voiceSegments[idx];
                  const flexWeight = seg?.durationSec ?? 4;
                  const isPlaying = playingLineId === line.id;
                  const isBusy = loadingAudioId === line.id;
                  return (
                    <button
                      key={line.id}
                      type="button"
                      className="studio-clip studio-clip--voice"
                      style={{ flex: `${flexWeight} 1 0%` }}
                      aria-pressed={isPlaying}
                      disabled={isBusy}
                      onClick={() => {
                        if (seg) onSeek(seg.startSec);
                        const linkedSceneIdx = storyboard.scenes.findIndex((s) =>
                          s.lineIds.includes(line.id),
                        );
                        if (linkedSceneIdx >= 0) {
                          const sSeg = layout.sceneSegments[linkedSceneIdx];
                          onSelectScene(linkedSceneIdx, sSeg?.startSec ?? seg?.startSec ?? 0);
                        }
                        onPreviewLine(line);
                      }}
                    >
                      <span className="studio-clip__title">
                        {isPlaying ? '■' : '▶'} {t(SCRIPT_BEAT_KEYS[line.beat])}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="studio-track">
            <div className="studio-track__label">
              <Icon name="type" size={14} />
              <span>{t('studio.track.captions')}</span>
            </div>
            <div className="studio-track__lane">
              {storyboard.scenes.map((scene, idx) => {
                const seg = layout.sceneSegments[idx]!;
                return (
                  <button
                    key={`${scene.id}-cap`}
                    type="button"
                    className="studio-clip studio-clip--caption"
                    style={{ flex: `${seg.durationSec} 1 0%` }}
                    onClick={() => onSelectScene(idx, seg.startSec)}
                  >
                    <span className="studio-clip__title">
                      {t(TRANSITION_LABEL_KEYS[scene.transitionIn])} · {scene.lineIds.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

import { useMemo, useState } from 'react';
import type { NormalizedScriptLine } from '@shared/ipc-contract';
import type { AssetRef } from '@shared/schemas/common';
import type { SceneTypeId, Script, ScriptLine } from '@shared/schemas/script-storyboard';
import { Button, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import {
  SCRIPT_BEAT_KEYS,
  VIDEO_THEMES,
  VOICE_LABEL_KEYS,
  WIZARD_THEME_KEYS,
} from '../../i18n/keys';
import { useAppStore } from '../../store/appStore';
import { SCENE_CATALOG } from './sceneCatalogData';

export type ResourceTabId = 'media' | 'script' | 'catalog' | 'style';

export interface StudioResourcePanelProps {
  assets: AssetRef[];
  selectedAssetIds: string[];
  script: Script | null;
  normalizedLines: NormalizedScriptLine[];
  playingLineId: string | null;
  loadingAudioId: string | null;
  activeThemeId: string;
  onAddImage: () => void;
  onToggleAssetOnScene: (assetId: string) => void;
  onPreviewLine: (line: ScriptLine) => void;
  onOpenScriptReview: () => void;
  onAddSceneFromCatalog: (sceneType: SceneTypeId) => void;
  onReplaceSceneFromCatalog: (sceneType: SceneTypeId) => void;
  onChangeTheme: (themeId: string) => void;
  onOpenVoiceSettings: () => void;
}

export function StudioResourcePanel({
  assets,
  selectedAssetIds,
  script,
  normalizedLines,
  playingLineId,
  loadingAudioId,
  activeThemeId,
  onAddImage,
  onToggleAssetOnScene,
  onPreviewLine,
  onOpenScriptReview,
  onAddSceneFromCatalog,
  onReplaceSceneFromCatalog,
  onChangeTheme,
  onOpenVoiceSettings,
}: StudioResourcePanelProps) {
  const { t } = useT();
  const settings = useAppStore((s) => s.settings);
  const [tab, setTab] = useState<ResourceTabId>('catalog');
  const [catalogSearch, setCatalogSearch] = useState('');

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return SCENE_CATALOG;
    return SCENE_CATALOG.filter(
      (item) =>
        item.id.toLowerCase().includes(q) ||
        t(item.nameKey).toLowerCase().includes(q) ||
        t(item.descKey).toLowerCase().includes(q),
    );
  }, [catalogSearch, t]);

  const tabItems: ReadonlyArray<{ id: ResourceTabId; label: string }> = [
    { id: 'media', label: t('studio.tab.media') },
    { id: 'script', label: t('studio.tab.script') },
    { id: 'catalog', label: t('studio.tab.catalog') },
    { id: 'style', label: t('studio.tab.style') },
  ];

  return (
    <section className="studio-panel" aria-label={t('studio.resourcesTitle')}>
      <div className="studio-panel__head">
        <span>{t('studio.resourcesTitle')}</span>
      </div>

      <div className="studio-tabs" role="tablist" aria-label={t('studio.resourcesTitle')}>
        {tabItems.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className="studio-tabs__btn"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="studio-panel__body">
        {tab === 'media' && (
          <div className="stack-sm">
            <Button size="sm" variant="primary" onClick={onAddImage}>
              <Icon name="upload" size={14} />
              <span>{t('studio.media.addImage')}</span>
            </Button>

            {assets.length === 0 ? (
              <p className="field__hint">{t('studio.media.empty')}</p>
            ) : (
              assets.map((asset) => {
                const attached = selectedAssetIds.includes(asset.id);
                return (
                  <div key={asset.id} className="studio-catalog-card">
                    <div className="row-between">
                      <strong className="field__label mono">{asset.id}</strong>
                      <StatusBadge tone={attached ? 'success' : 'neutral'}>
                        {attached ? t('studio.media.attached') : asset.kind}
                      </StatusBadge>
                    </div>
                    <span className="field__hint mono">{asset.path}</span>
                    <Button
                      size="sm"
                      variant={attached ? 'secondary' : 'ghost'}
                      onClick={() => onToggleAssetOnScene(asset.id)}
                    >
                      {attached ? t('studio.media.detach') : t('studio.media.attach')}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'script' && (
          <div className="stack-sm">
            <Button size="sm" variant="secondary" onClick={onOpenScriptReview}>
              {t('review.scenes.goToScript')}
            </Button>

            {!script || script.lines.length === 0 ? (
              <p className="field__hint">{t('review.script.emptyTitle')}</p>
            ) : (
              script.lines.map((line, idx) => {
                const norm = normalizedLines.find((n) => n.lineId === line.id);
                const autoEn = norm?.autoEnglishTerms ?? [];
                const unresolvedCount = norm?.unresolved.length ?? 0;
                const isPlaying = playingLineId === line.id;

                return (
                  <div key={line.id} className="studio-catalog-card">
                    <div className="row-between">
                      <StatusBadge tone="info">
                        #{idx + 1} · {t(SCRIPT_BEAT_KEYS[line.beat])}
                      </StatusBadge>
                      <Button
                        size="sm"
                        variant={isPlaying ? 'primary' : 'ghost'}
                        loading={loadingAudioId === line.id}
                        onClick={() => onPreviewLine(line)}
                      >
                        <Icon name={isPlaying ? 'pause' : 'play'} size={13} />
                        <span>{isPlaying ? t('review.script.stopLine') : t('review.script.listen')}</span>
                      </Button>
                    </div>
                    <p style={{ margin: 0, fontSize: 'var(--fs-xs)' }}>{line.text}</p>
                    {norm && (
                      <span className="field__hint">{norm.spokenText}</span>
                    )}
                    <div className="row-wrap">
                      {autoEn.map((term) => (
                        <StatusBadge key={term} tone="info">
                          {t('review.script.autoEnglishBadge', { term })}
                        </StatusBadge>
                      ))}
                      {unresolvedCount > 0 && (
                        <StatusBadge tone="warning">
                          {t('studio.script.unresolvedCount', { n: unresolvedCount })}
                        </StatusBadge>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'catalog' && (
          <div className="stack-sm">
            <input
              aria-label={t('common.search')}
              className="input"
              placeholder={t('studio.catalog.searchPlaceholder')}
              value={catalogSearch}
              onChange={(event) => setCatalogSearch(event.target.value)}
            />
            {filteredCatalog.map((entry) => (
              <div key={entry.id} className="studio-catalog-card">
                <div className="row-between">
                  <strong className="field__label">{t(entry.nameKey)}</strong>
                  <StatusBadge tone="neutral">
                    {t('review.scenes.minSec', { sec: entry.minSec })}
                  </StatusBadge>
                </div>
                <span className="field__hint">{t(entry.descKey)}</span>
                <div className="row-wrap">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => onAddSceneFromCatalog(entry.id)}
                  >
                    <Icon name="plus" size={13} />
                    <span>{t('review.scenes.add')}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onReplaceSceneFromCatalog(entry.id)}
                  >
                    {t('review.scenes.change')}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'style' && (
          <div className="stack-md">
            <div className="stack-xs">
              <span className="field__label">{t('wizard.videoTheme')}</span>
              {VIDEO_THEMES.map((themeId) => (
                <button
                  key={themeId}
                  type="button"
                  className="option-card"
                  aria-pressed={activeThemeId === themeId}
                  onClick={() => onChangeTheme(themeId)}
                >
                  <strong>{t(WIZARD_THEME_KEYS[themeId])}</strong>
                </button>
              ))}
            </div>

            {settings && (
              <div className="studio-catalog-card">
                <strong className="field__label">{t('settings.tab.voice')}</strong>
                <span className="field__hint">
                  {t(VOICE_LABEL_KEYS[settings.voiceEngine])}
                </span>
                <span className="field__hint">
                  {settings.voiceEnglishMode === 'auto_english'
                    ? t('settings.voice.englishModeAuto')
                    : t('settings.voice.englishModePhonetic')}
                </span>
                <Button size="sm" variant="secondary" onClick={onOpenVoiceSettings}>
                  <Icon name="settings" size={14} />
                  <span>{t('studio.style.openVoiceSettings')}</span>
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

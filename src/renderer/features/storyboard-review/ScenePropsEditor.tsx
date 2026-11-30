import type { StoryboardScene } from '@shared/schemas/script-storyboard';
import { useT } from '../../i18n';
import { countGraphemes, getSlotLimit, isAssetPropKey } from './slotLimits';

export interface ScenePropsEditorProps {
  scene: StoryboardScene;
  onUpdateScene: (updater: (scene: StoryboardScene) => StoryboardScene) => void;
}

export function ScenePropsEditor({ scene, onUpdateScene }: ScenePropsEditorProps) {
  const { t } = useT();
  const entries = Object.entries(scene.props).filter(([key]) => !isAssetPropKey(key));

  if (entries.length === 0) {
    return <p className="muted">{t('review.scenes.noProps')}</p>;
  }

  const renderField = (
    label: string,
    value: string,
    limit: number | null,
    onChangeVal: (next: string) => void,
    inputId: string,
  ) => {
    const used = countGraphemes(value.trim());
    const overflow = limit !== null && used > limit;

    return (
      <div key={inputId} className="field">
        <div className="row-between">
          <label htmlFor={inputId} className="field__label">
            {label}
          </label>
          {limit !== null && (
            <span className={`tabular-nums ${overflow ? 'field__error' : 'field__hint'}`}>
              {t('review.scenes.limit', { used, max: limit })}
            </span>
          )}
        </div>
        <input
          id={inputId}
          className="input"
          value={value}
          aria-invalid={overflow ? 'true' : undefined}
          onChange={(event) => onChangeVal(event.target.value)}
        />
      </div>
    );
  };

  return (
    <div className="stack-md">
      {entries.map(([key, val]) => {
        const limit = getSlotLimit(scene.sceneType, key);
        if (typeof val === 'string' || typeof val === 'number') {
          return renderField(
            key,
            String(val),
            limit,
            (next) =>
              onUpdateScene((curr) => ({
                ...curr,
                props: { ...curr.props, [key]: next },
              })),
            `scene-${scene.id}-prop-${key}`,
          );
        }

        if (Array.isArray(val)) {
          return (
            <div key={key} className="stack-sm">
              <strong className="field__label">{key}</strong>
              {val.map((item, itemIdx) => {
                if (typeof item === 'string') {
                  return renderField(
                    `${key} #${itemIdx + 1}`,
                    item,
                    limit,
                    (next) =>
                      onUpdateScene((curr) => ({
                        ...curr,
                        props: {
                          ...curr.props,
                          [key]: val.map((v, i) => (i === itemIdx ? next : v)),
                        },
                      })),
                    `scene-${scene.id}-prop-${key}-${itemIdx}`,
                  );
                }
                if (item && typeof item === 'object') {
                  const obj = item as Record<string, unknown>;
                  return (
                    <div key={itemIdx} className="card stack-sm">
                      {Object.entries(obj).map(([subKey, subVal]) => {
                        if (typeof subVal !== 'string') return null;
                        const subLimit = getSlotLimit(scene.sceneType, subKey);
                        return renderField(
                          `${subKey} #${itemIdx + 1}`,
                          subVal,
                          subLimit,
                          (next) =>
                            onUpdateScene((curr) => ({
                              ...curr,
                              props: {
                                ...curr.props,
                                [key]: val.map((v, i) =>
                                  i === itemIdx
                                    ? { ...(v as Record<string, unknown>), [subKey]: next }
                                    : v,
                                ),
                              },
                            })),
                          `scene-${scene.id}-prop-${key}-${itemIdx}-${subKey}`,
                        );
                      })}
                    </div>
                  );
                }
                return null;
              })}
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

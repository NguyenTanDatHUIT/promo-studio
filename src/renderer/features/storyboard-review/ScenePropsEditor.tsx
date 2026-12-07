import { useEffect, useRef, useState } from 'react';
import type { SceneTypeId, StoryboardScene } from '@shared/schemas/script-storyboard';
import { Button, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { ALGO_SCENES } from './productHelpers';
import { countGraphemes, getSlotLimit, isAssetPropKey } from './slotLimits';

export interface ScenePropsEditorProps {
  scene: StoryboardScene;
  onUpdateScene: (updater: (scene: StoryboardScene) => StoryboardScene) => void;
}

const ALGO_JSON_PROP_KEYS = new Set(['steps', 'codeLines', 'nodes', 'edges', 'items']);

const CODE_LANGUAGES = ['python', 'javascript', 'typescript', 'cpp', 'java', 'pseudo'] as const;
const BIG_O_CURVES = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'O(n^2)'] as const;

function getEnumOptions(sceneType: SceneTypeId, key: string): readonly string[] | null {
  if (sceneType === 'AlgoCodeTrace' && key === 'language') {
    return CODE_LANGUAGES;
  }
  if (sceneType === 'AlgoComplexitySummary' && key === 'curveHighlight') {
    return BIG_O_CURVES;
  }
  return null;
}

function shouldUseStructuredJsonEditor(
  sceneType: SceneTypeId,
  key: string,
  val: unknown,
): boolean {
  if (ALGO_SCENES.has(sceneType) && ALGO_JSON_PROP_KEYS.has(key)) {
    return true;
  }
  if (Array.isArray(val)) {
    return val.some(
      (item) =>
        Array.isArray(item) ||
        (item !== null &&
          typeof item === 'object' &&
          Object.values(item as Record<string, unknown>).some(
            (subVal) => subVal !== null && subVal !== undefined && typeof subVal !== 'string',
          )),
    );
  }
  return val !== null && typeof val === 'object';
}

interface StructuredJsonFieldProps {
  sceneKey: string;
  inputId: string;
  propKey: string;
  value: unknown;
  expectArray: boolean;
  onChangeValue: (nextVal: unknown) => void;
}

function StructuredJsonField({
  sceneKey,
  inputId,
  propKey,
  value,
  expectArray,
  onChangeValue,
}: StructuredJsonFieldProps) {
  const { t } = useT();
  const initialJson = JSON.stringify(value, null, 2);
  const [draftText, setDraftText] = useState(initialJson);
  const [parseError, setParseError] = useState<string | null>(null);
  const lastEmittedJsonRef = useRef(initialJson);
  const prevSceneKeyRef = useRef(sceneKey);

  useEffect(() => {
    const incomingCanonical = JSON.stringify(value, null, 2);
    if (
      sceneKey !== prevSceneKeyRef.current ||
      incomingCanonical !== lastEmittedJsonRef.current
    ) {
      prevSceneKeyRef.current = sceneKey;
      lastEmittedJsonRef.current = incomingCanonical;
      setDraftText(incomingCanonical);
      setParseError(null);
    }
  }, [sceneKey, value]);

  const itemCount = Array.isArray(value) ? value.length : null;
  const rows = Math.min(10, Math.max(4, draftText.split('\n').length));

  return (
    <div className="field">
      <div className="row-between">
        <label htmlFor={inputId} className="field__label mono">
          {propKey}
        </label>
        {itemCount !== null && (
          <StatusBadge tone="neutral">
            {t('review.scenes.jsonItemCount', { n: itemCount })}
          </StatusBadge>
        )}
      </div>
      <span className="field__hint">{t('review.scenes.jsonHint')}</span>
      <textarea
        id={inputId}
        className="textarea mono"
        rows={rows}
        spellCheck={false}
        value={draftText}
        aria-invalid={parseError ? 'true' : undefined}
        onBlur={() => {
          if (!parseError) {
            setDraftText(lastEmittedJsonRef.current);
          }
        }}
        onChange={(event) => {
          const nextRaw = event.target.value;
          setDraftText(nextRaw);
          try {
            const parsed: unknown = JSON.parse(nextRaw);
            if (expectArray && !Array.isArray(parsed)) {
              setParseError('Expected JSON array [...]');
              return;
            }
            if (!expectArray && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) {
              setParseError('Expected JSON object {...}');
              return;
            }
            const canonical = JSON.stringify(parsed, null, 2);
            lastEmittedJsonRef.current = canonical;
            setParseError(null);
            onChangeValue(parsed);
          } catch (err) {
            setParseError(err instanceof Error ? err.message : 'Syntax error');
          }
        }}
      />
      {parseError && (
        <div className="row-between">
          <span className="field__error">
            {t('review.scenes.jsonInvalid', { reason: parseError })}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const resetJson = JSON.stringify(value, null, 2);
              lastEmittedJsonRef.current = resetJson;
              setDraftText(resetJson);
              setParseError(null);
            }}
          >
            {t('review.scenes.jsonReset')}
          </Button>
        </div>
      )}
    </div>
  );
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
        const inputId = `scene-${scene.id}-prop-${key}`;
        const enumOptions = getEnumOptions(scene.sceneType, key);
        if (enumOptions && typeof val === 'string') {
          const selectOptions = enumOptions.includes(val) ? enumOptions : [val, ...enumOptions];
          return (
            <div key={inputId} className="field">
              <label htmlFor={inputId} className="field__label">
                {key}
              </label>
              <select
                id={inputId}
                className="select"
                value={val}
                onChange={(event) => {
                  const next = event.target.value;
                  onUpdateScene((curr) => ({
                    ...curr,
                    props: { ...curr.props, [key]: next },
                  }));
                }}
              >
                {selectOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          );
        }

        if (typeof val === 'boolean') {
          return (
            <label key={inputId} className="row" htmlFor={inputId}>
              <input
                id={inputId}
                type="checkbox"
                checked={val}
                onChange={(event) => {
                  const next = event.target.checked;
                  onUpdateScene((curr) => ({
                    ...curr,
                    props: { ...curr.props, [key]: next },
                  }));
                }}
              />
              <span className="field__label">{key}</span>
            </label>
          );
        }

        const limit = getSlotLimit(scene.sceneType, key);
        if (typeof val === 'string' || typeof val === 'number') {
          const wasNumber = typeof val === 'number';
          return renderField(
            key,
            String(val),
            limit,
            (next) =>
              onUpdateScene((curr) => {
                const parsedNum = Number(next);
                const nextPropVal =
                  wasNumber && next.trim() !== '' && !Number.isNaN(parsedNum) ? parsedNum : next;
                return {
                  ...curr,
                  props: { ...curr.props, [key]: nextPropVal },
                };
              }),
            inputId,
          );
        }

        if (shouldUseStructuredJsonEditor(scene.sceneType, key, val)) {
          return (
            <StructuredJsonField
              key={inputId}
              sceneKey={`${scene.id}:${scene.sceneType}:${key}`}
              inputId={inputId}
              propKey={key}
              value={val}
              expectArray={Array.isArray(val)}
              onChangeValue={(nextVal) =>
                onUpdateScene((curr) => ({
                  ...curr,
                  props: { ...curr.props, [key]: nextVal },
                }))
              }
            />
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

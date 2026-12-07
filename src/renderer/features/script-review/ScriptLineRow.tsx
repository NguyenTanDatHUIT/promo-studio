import { Fragment, useState, type ReactNode } from 'react';
import type { NormalizedScriptLine } from '@shared/ipc-contract';
import type { ScriptLine } from '@shared/schemas/script-storyboard';
import { Button, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { SCRIPT_BEAT_KEYS, UNRESOLVED_REASON_KEYS } from '../../i18n/keys';

export interface ScriptLineRowProps {
  line: ScriptLine;
  index: number;
  selected: boolean;
  normalized?: NormalizedScriptLine;
  editedText: string;
  playing: boolean;
  previewLoading: boolean;
  savingPronTerm: string | null;
  onSelect: () => void;
  onTextChange: (lineId: string, nextText: string) => void;
  onPreview: (line: ScriptLine) => void;
  onSavePronunciation: (
    term: string,
    spoken: string,
    scope: 'project' | 'global',
  ) => Promise<void>;
}

function highlightUnresolved(spokenText: string, terms: string[]): ReactNode {
  if (terms.length === 0) {
    return spokenText;
  }
  const escaped = terms
    .filter((t) => t.trim().length > 0)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) {
    return spokenText;
  }
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = spokenText.split(regex);
  const lowerSet = new Set(terms.map((t) => t.toLowerCase()));

  return parts.map((part, idx) =>
    lowerSet.has(part.toLowerCase()) ? (
      <mark key={idx} className="pron-mark">
        {part}
      </mark>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    ),
  );
}

export function ScriptLineRow({
  line,
  index,
  selected,
  normalized,
  editedText,
  playing,
  previewLoading,
  savingPronTerm,
  onSelect,
  onTextChange,
  onPreview,
  onSavePronunciation,
}: ScriptLineRowProps) {
  const { t } = useT();
  const [showTrace, setShowTrace] = useState(false);
  const [editingAutoTerm, setEditingAutoTerm] = useState<string | null>(null);
  const [pronDrafts, setPronDrafts] = useState<Record<string, string>>({});
  const [pronScopes, setPronScopes] = useState<Record<string, 'project' | 'global'>>({});

  const spokenText = normalized?.spokenText ?? editedText;
  const unresolved = normalized?.unresolved ?? [];
  const autoEnglishTerms = normalized?.autoEnglishTerms ?? [];
  const trace = normalized?.trace ?? [];
  const traceSummary = trace.map((item) => `${item.step}: ${item.before} → ${item.after}`).join('\n');

  return (
    <div
      className={`card ${selected ? 'card--selected' : ''}`.trim()}
      onClick={onSelect}
    >
      <div className="script-line-grid">
        <div className="stack-sm">
          <div className="row-between">
            <div className="row-wrap">
              <StatusBadge tone="info">
                #{index + 1} · {t(SCRIPT_BEAT_KEYS[line.beat])}
              </StatusBadge>
              <span className="field__hint mono">{line.id}</span>
              {line.onScreenHint && (
                <span className="field__hint mono">· {line.onScreenHint}</span>
              )}
            </div>
          </div>

          <textarea
            aria-label={`${t(SCRIPT_BEAT_KEYS[line.beat])} (${line.id})`}
            className="textarea"
            value={editedText}
            onChange={(event) => onTextChange(line.id, event.target.value)}
          />
        </div>

        <div className="stack-sm">
          <div className="row-between">
            <span className="field__label">{t('review.script.right')}</span>
            <div className="row">
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={showTrace}
                onClick={(event) => {
                  event.stopPropagation();
                  setShowTrace((prev) => !prev);
                }}
              >
                <Icon name="info" size={14} />
                <span>{t('review.script.traceLabel')}</span>
              </Button>
              <Button
                size="sm"
                variant={playing ? 'primary' : 'secondary'}
                loading={previewLoading}
                title={playing ? t('review.script.stopLine') : t('review.script.playLine')}
                onClick={(event) => {
                  event.stopPropagation();
                  onPreview(line);
                }}
              >
                <Icon name="volume" size={15} />
                <span>{playing ? t('review.script.stopLine') : t('review.script.listen')}</span>
              </Button>
            </div>
          </div>

          <div
            className="spoken-preview-box"
            title={traceSummary || undefined}
          >
            {highlightUnresolved(
              spokenText,
              unresolved.map((u) => u.term),
            )}
          </div>

          {showTrace && (
            <div className="stack-xs">
              {trace.length === 0 ? (
                <span className="field__hint">{t('review.script.traceEmpty')}</span>
              ) : (
                trace.map((entry, idx) => (
                  <div key={idx} className="field__hint mono">
                    [{entry.step}] {entry.before} → {entry.after}
                  </div>
                ))
              )}
            </div>
          )}

          {autoEnglishTerms.length > 0 && (
            <div className="stack-xs" onClick={(event) => event.stopPropagation()}>
              <div className="row-wrap">
                {autoEnglishTerms.map((term) => {
                  const isEditing = editingAutoTerm === term;
                  return (
                    <button
                      key={term}
                      type="button"
                      className={`badge badge--info auto-en-badge ${isEditing ? 'auto-en-badge--active' : ''}`.trim()}
                      aria-expanded={isEditing}
                      title={t('review.script.autoEnglishHint')}
                      onClick={() => setEditingAutoTerm((prev) => (prev === term ? null : term))}
                    >
                      <span>{t('review.script.autoEnglishBadge', { term })}</span>
                    </button>
                  );
                })}
              </div>

              {editingAutoTerm && autoEnglishTerms.includes(editingAutoTerm) && (
                <div className="banner banner--info">
                  <div className="stack-sm" style={{ width: '100%' }}>
                    <div className="row-between">
                      <strong>{t('review.script.autoEnglishOverrideTitle', { term: editingAutoTerm })}</strong>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingAutoTerm(null)}
                      >
                        {t('common.close')}
                      </Button>
                    </div>
                    <div className="row-wrap">
                      <input
                        aria-label={t('review.script.autoEnglishOverrideTitle', { term: editingAutoTerm })}
                        className="input"
                        style={{ flex: 2, minWidth: 180 }}
                        placeholder={t('review.script.pronPlaceholder')}
                        value={pronDrafts[editingAutoTerm] ?? ''}
                        onChange={(event) =>
                          setPronDrafts((prev) => ({
                            ...prev,
                            [editingAutoTerm]: event.target.value,
                          }))
                        }
                      />
                      <select
                        aria-label={t('settings.pron.scope')}
                        className="select"
                        style={{ flex: 1, minWidth: 140 }}
                        value={pronScopes[editingAutoTerm] ?? 'project'}
                        onChange={(event) =>
                          setPronScopes((prev) => ({
                            ...prev,
                            [editingAutoTerm]: event.target.value as 'project' | 'global',
                          }))
                        }
                      >
                        <option value="project">{t('review.script.pronScopeProject')}</option>
                        <option value="global">{t('review.script.pronScopeGlobal')}</option>
                      </select>
                      <Button
                        size="sm"
                        variant="primary"
                        loading={savingPronTerm === editingAutoTerm}
                        disabled={!(pronDrafts[editingAutoTerm] ?? '').trim()}
                        onClick={() => {
                          const targetTerm = editingAutoTerm;
                          const spoken = (pronDrafts[targetTerm] ?? '').trim();
                          const scope = pronScopes[targetTerm] ?? 'project';
                          void (async () => {
                            await onSavePronunciation(targetTerm, spoken, scope);
                            setEditingAutoTerm(null);
                          })();
                        }}
                      >
                        {t('review.script.pronSave')}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {unresolved.map((item) => {
            const spokenVal = pronDrafts[item.term] ?? '';
            const scopeVal = pronScopes[item.term] ?? 'project';
            const busy = savingPronTerm === item.term;

            return (
              <div
                key={item.term}
                className="banner banner--warning"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="stack-sm" style={{ width: '100%' }}>
                  <div className="row-between">
                    <strong>{t('review.script.unresolved', { term: item.term })}</strong>
                    {item.reason && (
                      <span className="field__hint">
                        {UNRESOLVED_REASON_KEYS[item.reason]
                          ? t(UNRESOLVED_REASON_KEYS[item.reason]!)
                          : item.reason}
                      </span>
                    )}
                  </div>

                  <div className="row-wrap">
                    <input
                      aria-label={t('review.script.unresolved', { term: item.term })}
                      className="input"
                      style={{ flex: 2, minWidth: 180 }}
                      placeholder={t('review.script.pronPlaceholder')}
                      value={spokenVal}
                      onChange={(event) =>
                        setPronDrafts((prev) => ({ ...prev, [item.term]: event.target.value }))
                      }
                    />
                    <select
                      aria-label={t('settings.pron.scope')}
                      className="select"
                      style={{ flex: 1, minWidth: 140 }}
                      value={scopeVal}
                      onChange={(event) =>
                        setPronScopes((prev) => ({
                          ...prev,
                          [item.term]: event.target.value as 'project' | 'global',
                        }))
                      }
                    >
                      <option value="project">{t('review.script.pronScopeProject')}</option>
                      <option value="global">{t('review.script.pronScopeGlobal')}</option>
                    </select>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busy}
                      disabled={!spokenVal.trim()}
                      onClick={() => {
                        void onSavePronunciation(item.term, spokenVal.trim(), scopeVal);
                      }}
                    >
                      {t('review.script.pronSave')}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

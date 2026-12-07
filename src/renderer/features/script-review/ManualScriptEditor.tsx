import { useState } from 'react';
import type { ScriptLine } from '@shared/schemas/script-storyboard';
import { Button, Card } from '../../components';
import { useT } from '../../i18n';
import { SCRIPT_BEAT_KEYS } from '../../i18n/keys';

const BEATS: readonly ScriptLine['beat'][] = [
  'hook',
  'problem',
  'solution',
  'features',
  'proof',
  'offer',
  'cta',
  'concept',
  'trace',
  'code',
  'complexity',
  'summary',
] as const;

export interface ManualScriptEditorProps {
  initialLines?: ScriptLine[];
  saving: boolean;
  onCancel?: () => void;
  onSubmit: (lines: ScriptLine[]) => Promise<void>;
}

export function ManualScriptEditor({
  initialLines,
  saving,
  onCancel,
  onSubmit,
}: ManualScriptEditorProps) {
  const { t } = useT();
  const [lines, setLines] = useState<ScriptLine[]>(() =>
    initialLines && initialLines.length >= 3
      ? initialLines
      : [
          { id: 's1', beat: 'hook', text: '', tags: [] },
          { id: 's2', beat: 'solution', text: '', tags: [] },
          { id: 's3', beat: 'cta', text: '', tags: [] },
        ],
  );

  const canSave = lines.length >= 3 && lines.every((line) => line.text.trim().length > 0);

  return (
    <Card title={t('review.script.manualTitle')} subtitle={t('review.script.manualHint')}>
      <div className="stack-md">
        {lines.map((line, idx) => (
          <div key={line.id} className="row-wrap">
            <select
              aria-label={`${line.id} beat`}
              className="select"
              style={{ width: 180 }}
              value={line.beat}
              onChange={(event) => {
                const beat = event.target.value as ScriptLine['beat'];
                setLines((prev) =>
                  prev.map((item, i) => (i === idx ? { ...item, beat } : item)),
                );
              }}
            >
              {BEATS.map((beat) => (
                <option key={beat} value={beat}>
                  {t(SCRIPT_BEAT_KEYS[beat])}
                </option>
              ))}
            </select>

            <input
              aria-label={`${t(SCRIPT_BEAT_KEYS[line.beat])} ${idx + 1}`}
              className="input"
              style={{ flex: 1, minWidth: 260 }}
              maxLength={260}
              value={line.text}
              onChange={(event) => {
                const text = event.target.value;
                setLines((prev) =>
                  prev.map((item, i) => (i === idx ? { ...item, text } : item)),
                );
              }}
            />

            {lines.length > 3 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
              >
                {t('review.script.manualRemoveLine')}
              </Button>
            )}
          </div>
        ))}

        <div className="row-between">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setLines((prev) => [
                ...prev,
                {
                  id: `s${prev.length + 1}`,
                  beat: 'features',
                  text: '',
                  tags: [],
                },
              ])
            }
          >
            {t('review.script.manualAddLine')}
          </Button>

          <div className="row">
            {onCancel && (
              <Button variant="ghost" onClick={onCancel}>
                {t('common.cancel')}
              </Button>
            )}
            <Button
              variant="primary"
              loading={saving}
              disabled={!canSave}
              onClick={() => void onSubmit(lines)}
            >
              {t('review.script.manualSave')}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

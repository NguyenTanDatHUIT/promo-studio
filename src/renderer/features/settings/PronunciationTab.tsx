import { useCallback, useEffect, useRef, useState } from 'react';
import type { PronunciationOverrideEntry } from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';
import { toAudioSource } from '../script-review/useAudioPreview';

export function PronunciationTab() {
  const { t, tError } = useT();
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const projects = useAppStore((s) => s.projects);
  const addToast = useAppStore((s) => s.addToast);

  const previewProjectId = activeProjectId ?? projects[0]?.id ?? null;

  const [entries, setEntries] = useState<PronunciationOverrideEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<UiErrorInfo | null>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [spoken, setSpoken] = useState('');
  const [scope, setScope] = useState<'global' | 'project'>('global');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await ipc.listPronunciation(activeProjectId ?? undefined);
    setLoading(false);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setEntries(res.data.entries);
  }, [activeProjectId]);

  useEffect(() => {
    void loadEntries();
    return () => {
      audioRef.current?.pause();
    };
  }, [loadEntries]);

  const handleAdd = async () => {
    if (!term.trim() || !spoken.trim()) return;
    setSaving(true);
    const resolvedScope = scope === 'project' && activeProjectId ? 'project' : 'global';
    const res = await ipc.upsertPronunciation({
      scope: resolvedScope,
      projectId: resolvedScope === 'project' ? (activeProjectId ?? undefined) : undefined,
      term: term.trim(),
      spoken: spoken.trim(),
      caseSensitive,
      notes: notes.trim() || undefined,
    });
    setSaving(false);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    setTerm('');
    setSpoken('');
    setNotes('');
    await loadEntries();
  };

  const handleDelete = async (id: string) => {
    const res = await ipc.removePronunciation(id);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    await loadEntries();
  };

  const handlePreview = async (entry: PronunciationOverrideEntry) => {
    if (!previewProjectId) return;
    const res = await ipc.previewVoice({
      projectId: previewProjectId,
      lineId: `pron-${entry.id}`,
      text: entry.term,
      language: 'vi',
    });
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    audioRef.current?.pause();
    const audio = new Audio(toAudioSource(res.data.audioPath));
    audioRef.current = audio;
    try {
      await audio.play();
    } catch {
      // Ignore autoplay blocks
    }
  };

  const handleExport = () => {
    const payload = entries.map((e) => ({
      term: e.term,
      spoken: e.spoken,
      caseSensitive: e.caseSensitive,
      scope: e.scope,
      ...(e.notes ? { notes: e.notes } : {}),
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pronunciation-overrides.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!Array.isArray(parsed)) {
        addToast({ tone: 'error', title: t('settings.pron.importError') });
        return;
      }
      let importedCount = 0;
      for (const raw of parsed) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        if (typeof rec.term !== 'string' || typeof rec.spoken !== 'string') continue;
        const itemScope = rec.scope === 'project' && activeProjectId ? 'project' : 'global';
        const res = await ipc.upsertPronunciation({
          scope: itemScope,
          projectId: itemScope === 'project' ? (activeProjectId ?? undefined) : undefined,
          term: rec.term,
          spoken: rec.spoken,
          caseSensitive: Boolean(rec.caseSensitive),
          notes: typeof rec.notes === 'string' ? rec.notes : undefined,
        });
        if (res.ok) importedCount++;
      }
      addToast({ tone: 'success', title: t('settings.pron.imported', { n: importedCount }) });
      await loadEntries();
    } catch {
      addToast({ tone: 'error', title: t('settings.pron.importError') });
    }
  };

  const query = search.trim().toLowerCase();
  const filtered = entries.filter(
    (item) =>
      !query ||
      item.term.toLowerCase().includes(query) ||
      item.spoken.toLowerCase().includes(query),
  );

  return (
    <div className="stack-lg">
      {error && <ErrorBanner code={error.code} params={error.params} />}

      <Card
        title={t('settings.pron.add')}
        actions={
          <div className="row">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void handleImportFile(file);
                }
                event.target.value = '';
              }}
            />
            <Button size="sm" onClick={() => fileInputRef.current?.click()}>
              {t('settings.pron.importJson')}
            </Button>
            <Button size="sm" onClick={handleExport}>
              {t('settings.pron.exportJson')}
            </Button>
          </div>
        }
      >
        <div className="stack-md">
          <div className="grid-2">
            <div className="field">
              <label htmlFor="pron-term" className="field__label">
                {t('settings.pron.term')}
              </label>
              <input
                id="pron-term"
                className="input"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pron-spoken" className="field__label">
                {t('settings.pron.spoken')}
              </label>
              <input
                id="pron-spoken"
                className="input"
                value={spoken}
                onChange={(event) => setSpoken(event.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="pron-scope" className="field__label">
                {t('settings.pron.scope')}
              </label>
              <select
                id="pron-scope"
                className="select"
                value={scope}
                onChange={(event) => setScope(event.target.value as 'global' | 'project')}
              >
                <option value="global">{t('settings.pron.scope.global')}</option>
                {activeProjectId && (
                  <option value="project">{t('settings.pron.scope.project')}</option>
                )}
              </select>
            </div>

            <div className="field">
              <label htmlFor="pron-notes" className="field__label">
                {t('settings.pron.notes')}
              </label>
              <input
                id="pron-notes"
                className="input"
                placeholder={t('settings.pron.notesPlaceholder')}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
          </div>

          <div className="row-between">
            <label className="row" htmlFor="pron-case">
              <input
                id="pron-case"
                type="checkbox"
                checked={caseSensitive}
                onChange={(event) => setCaseSensitive(event.target.checked)}
              />
              <span>{t('settings.pron.caseSensitive')}</span>
            </label>

            <Button
              variant="primary"
              loading={saving}
              disabled={!term.trim() || !spoken.trim()}
              onClick={() => void handleAdd()}
            >
              {t('settings.pron.add')}
            </Button>
          </div>
        </div>
      </Card>

      <Card title={t('settings.tab.pron')}>
        <div className="stack-md">
          <input
            aria-label={t('common.search')}
            className="input"
            placeholder={t('settings.pron.searchPlaceholder')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          {loading ? (
            <p className="muted">{t('common.loading')}</p>
          ) : filtered.length === 0 ? (
            <p className="muted">{t('settings.pron.empty')}</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('settings.pron.term')}</th>
                    <th>{t('settings.pron.spoken')}</th>
                    <th>{t('settings.pron.scope')}</th>
                    <th>{t('settings.pron.notes')}</th>
                    <th aria-label={t('common.edit')} />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <strong>{entry.term}</strong>
                      </td>
                      <td>{entry.spoken}</td>
                      <td>
                        <StatusBadge tone={entry.scope === 'global' ? 'info' : 'warning'}>
                          {entry.scope === 'global'
                            ? t('settings.pron.scope.global')
                            : t('settings.pron.scope.project')}
                        </StatusBadge>
                      </td>
                      <td className="muted">{entry.notes ?? '—'}</td>
                      <td>
                        <div className="row">
                          {previewProjectId && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void handlePreview(entry)}
                            >
                              <Icon name="volume" size={14} />
                              <span>{t('settings.pron.listen')}</span>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void handleDelete(entry.id)}
                          >
                            {t('common.delete')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

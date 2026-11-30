import { useEffect, useId, useRef, useState } from 'react';
import type { DiagnosticItemId, DiagnosticPreviewItem } from '@shared/ipc-contract';
import { formatNumber, useT } from '../i18n';
import { DIAGNOSTIC_ITEM_KEYS } from '../i18n/keys';
import { extractFailure, ipc, type UiErrorInfo } from '../lib/ipc';
import { useAppStore } from '../store/appStore';
import { Button } from './Button';
import { ErrorBanner } from './ErrorBanner';
import { Icon } from './Icon';

export interface DiagnosticsModalProps {
  open: boolean;
  projectId?: string | null;
  onClose: () => void;
}

export function DiagnosticsModal({ open, projectId, onClose }: DiagnosticsModalProps) {
  const { t, lang } = useT();
  const addToast = useAppStore((s) => s.addToast);
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [items, setItems] = useState<DiagnosticPreviewItem[]>([]);
  const [selected, setSelected] = useState<Set<DiagnosticItemId>>(new Set());
  const [error, setError] = useState<UiErrorInfo | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void (async () => {
      setLoading(true);
      setError(null);
      const res = await ipc.previewDiagnostics(projectId ?? undefined);
      if (!active) return;
      setLoading(false);
      if (!res.ok) {
        setError(extractFailure(res));
        return;
      }
      setItems(res.data.items);
      setSelected(
        new Set(
          res.data.items.filter((item) => item.includedByDefault).map((item) => item.id),
        ),
      );
    })();
    return () => {
      active = false;
    };
  }, [open, projectId]);

  if (!open) {
    return null;
  }

  const toggleItem = (id: DiagnosticItemId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExport = async () => {
    if (selected.size === 0) return;
    setExporting(true);
    setError(null);
    const res = await ipc.exportDiagnostics({
      projectId: projectId ?? undefined,
      includeItems: [...selected],
    });
    setExporting(false);
    if (!res.ok) {
      setError(extractFailure(res));
      return;
    }
    addToast({
      tone: 'success',
      title: t('about.diagnosticsDone', { path: res.data.zipPath }),
    });
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="drawer-panel__header">
          <h2 id={titleId} className="card__title">
            {t('diagnostics.title')}
          </h2>
          <Button
            ref={closeBtnRef}
            variant="icon"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </Button>
        </div>

        <div className="drawer-panel__body stack-md">
          <p className="muted prose-limit">{t('diagnostics.subtitle')}</p>

          {error && <ErrorBanner code={error.code} params={error.params} />}

          {loading ? (
            <p className="muted">{t('common.loading')}</p>
          ) : (
            <div className="stack-sm">
              {items.map((item) => {
                const kb = Math.max(1, Math.round(item.sizeBytes / 1024));
                return (
                  <label
                    key={item.id}
                    className="card row-between"
                    style={{ cursor: 'pointer', padding: 'var(--space-3) var(--space-4)' }}
                  >
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      <input
                        type="checkbox"
                        checked={selected.has(item.id)}
                        onChange={() => toggleItem(item.id)}
                      />
                      <div className="stack-xs">
                        <strong>{t(DIAGNOSTIC_ITEM_KEYS[item.id])}</strong>
                        <span className="field__hint">{item.summary}</span>
                      </div>
                    </div>
                    <span className="field__hint tabular-nums">
                      {formatNumber(lang, kb)} KB
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {!loading && selected.size === 0 && (
            <ErrorBanner tone="warning" message={t('diagnostics.emptySelection')} />
          )}
        </div>

        <div className="drawer-panel__footer">
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            loading={exporting}
            disabled={loading || selected.size === 0}
            onClick={() => void handleExport()}
          >
            {t('diagnostics.exportBtn')}
          </Button>
        </div>
      </div>
    </div>
  );
}

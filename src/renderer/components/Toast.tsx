import { useEffect } from 'react';
import { useT } from '../i18n';
import type { ToastMessage } from '../store/appStore';
import { Button } from './Button';
import { Icon } from './Icon';

interface ToastItemProps {
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}

function ToastItem({ toast, onDismiss }: ToastItemProps) {
  const { t } = useT();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const iconName =
    toast.tone === 'success'
      ? 'check'
      : toast.tone === 'warning'
        ? 'alert'
        : toast.tone === 'error'
          ? 'error'
          : 'info';

  return (
    <div
      className={`toast toast--${toast.tone}`}
      role={toast.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon name={iconName} size={18} />
      <div className="toast__content">
        <div className="toast__title">{toast.title}</div>
        {toast.description && <div className="toast__desc">{toast.description}</div>}
      </div>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t('common.dismiss')}
        onClick={() => onDismiss(toast.id)}
      >
        <Icon name="close" size={16} />
      </Button>
    </div>
  );
}

export interface ToastRegionProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="toast-region" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

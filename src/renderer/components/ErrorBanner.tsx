import type { ReactNode } from 'react';
import type { ErrorCode, ErrorParams } from '@shared/errors';
import { useT } from '../i18n';
import { Icon } from './Icon';

export interface ErrorBannerProps {
  code?: ErrorCode;
  params?: ErrorParams;
  tone?: 'danger' | 'warning' | 'info' | 'success';
  message?: string;
  action?: ReactNode;
}

export function ErrorBanner({
  code,
  params,
  tone = 'danger',
  message,
  action,
}: ErrorBannerProps) {
  const { t, tError } = useT();
  const displayText = message ?? (code ? tError(code, params) : t('error.generic'));
  const iconName =
    tone === 'warning'
      ? 'alert'
      : tone === 'info'
        ? 'info'
        : tone === 'success'
          ? 'check'
          : 'error';

  return (
    <div
      className={`banner banner--${tone}`}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      <div className="banner__body">
        <Icon name={iconName} size={18} />
        <div className="stack-xs">
          <div>{displayText}</div>
          {code && <div className="banner__code">{t('error.code', { code })}</div>}
        </div>
      </div>
      {action && <div className="row">{action}</div>}
    </div>
  );
}

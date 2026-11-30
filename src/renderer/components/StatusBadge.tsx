import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps {
  tone: StatusTone;
  children: ReactNode;
  icon?: IconName;
}

const DEFAULT_ICON: Record<StatusTone, IconName | undefined> = {
  success: 'check',
  warning: 'alert',
  danger: 'error',
  info: 'info',
  neutral: undefined,
};

export function StatusBadge({ tone, children, icon }: StatusBadgeProps) {
  const toneClass = tone === 'neutral' ? '' : `badge--${tone}`;
  const resolvedIcon = icon ?? DEFAULT_ICON[tone];

  return (
    <span className={`badge ${toneClass}`.trim()}>
      {resolvedIcon && <Icon name={resolvedIcon} size={13} />}
      <span>{children}</span>
    </span>
  );
}

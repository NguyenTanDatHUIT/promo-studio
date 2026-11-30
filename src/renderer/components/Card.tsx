import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  interactive?: boolean;
  selected?: boolean;
  children: ReactNode;
}

export function Card({
  title,
  subtitle,
  actions,
  interactive = false,
  selected = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const classes = [
    'card',
    interactive ? 'card--interactive' : '',
    selected ? 'card--selected' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} {...rest}>
      {(title || subtitle || actions) && (
        <div className="card__header">
          <div>
            {title && <h2 className="card__title">{title}</h2>}
            {subtitle && <p className="card__subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

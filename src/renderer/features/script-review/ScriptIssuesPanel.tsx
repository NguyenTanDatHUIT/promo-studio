import type { ReviewReport } from '@shared/schemas/review';
import { Card, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { REVIEW_SEVERITY_KEYS } from '../../i18n/keys';

export interface ScriptIssuesPanelProps {
  review: ReviewReport;
}

export function ScriptIssuesPanel({ review }: ScriptIssuesPanelProps) {
  const { t } = useT();

  return (
    <Card title={t('review.script.issues', { n: review.issues.length })}>
      {review.issues.length === 0 ? (
        <p className="muted">{t('review.script.noIssues')}</p>
      ) : (
        <div className="stack-sm">
          {review.issues.map((issue, idx) => (
            <div key={idx} className="banner">
              <div className="stack-xs">
                <div className="row-wrap">
                  <StatusBadge
                    tone={
                      issue.severity === 'blocker'
                        ? 'danger'
                        : issue.severity === 'major'
                          ? 'warning'
                          : 'info'
                    }
                  >
                    {t(REVIEW_SEVERITY_KEYS[issue.severity])}
                  </StatusBadge>
                  <strong>{issue.message}</strong>
                </div>
                {issue.suggestion && <span className="field__hint">{issue.suggestion}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

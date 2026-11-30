import { Button, Card, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { PROJECT_STATUS_KEYS } from '../../i18n/keys';
import { useAppStore } from '../../store/appStore';

export function LibraryView() {
  const { t } = useT();
  const projects = useAppStore((s) => s.projects);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);

  return (
    <div className="stack-lg">
      <div className="row-between">
        <h1>{t('library.title')}</h1>
        <Button variant="secondary" onClick={() => setOnboardingOpen(true)}>
          {t('library.runOnboarding')}
        </Button>
      </div>

      {projects.length === 0 ? (
        <Card>
          <div className="stack-md">
            <div className="row">
              <Icon name="sparkles" size={24} />
              <h3>{t('library.empty.title')}</h3>
            </div>
            <p className="muted prose-limit">{t('library.phase1Hint')}</p>
            <div className="row-wrap">
              <Button variant="primary" onClick={() => setActiveView('settings')}>
                <Icon name="settings" size={16} />
                <span>{t('nav.settings')}</span>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid-2">
          {projects.map((project) => (
            <Card key={project.id} title={project.name} subtitle={project.folder}>
              <div className="row-between">
                <StatusBadge
                  tone={
                    project.status === 'done'
                      ? 'success'
                      : project.status === 'error'
                        ? 'danger'
                        : project.status === 'waiting'
                          ? 'warning'
                          : project.status === 'running'
                            ? 'info'
                            : 'neutral'
                  }
                >
                  {t(PROJECT_STATUS_KEYS[project.status])}
                </StatusBadge>
                <span className="field__hint tabular-nums">
                  {t('wizard.duration.sec', { n: project.durationSec })}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

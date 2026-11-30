import { useState } from 'react';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { PROJECT_STATUS_KEYS } from '../../i18n/keys';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

export function LibraryView() {
  const { t, tError } = useT();
  const projects = useAppStore((s) => s.projects);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const openFolder = useAppStore((s) => s.openFolder);
  const deleteProject = useAppStore((s) => s.deleteProject);
  const openProjectReview = useAppStore((s) => s.openProjectReview);
  const refreshProjects = useAppStore((s) => s.refreshProjects);
  const addToast = useAppStore((s) => s.addToast);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);

  const handleStartOrResume = async (projectId: string, isResume: boolean) => {
    setStartingId(projectId);
    const res = isResume ? await ipc.resumePipeline(projectId) : await ipc.startPipeline(projectId);
    setStartingId(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    await refreshProjects();
  };

  return (
    <div className="stack-lg">
      <div className="row-between">
        <h1>{t('library.title')}</h1>
        <div className="row-wrap">
          <Button variant="secondary" onClick={() => setOnboardingOpen(true)}>
            {t('library.runOnboarding')}
          </Button>
          <Button variant="primary" onClick={() => setActiveView('wizard')}>
            <Icon name="sparkles" size={16} />
            <span>{t('nav.newProject')}</span>
          </Button>
        </div>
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
              <Button variant="primary" onClick={() => setActiveView('wizard')}>
                <Icon name="sparkles" size={16} />
                <span>{t('library.empty.cta')}</span>
              </Button>
              <Button variant="secondary" onClick={() => setActiveView('settings')}>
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
              <div className="stack-md">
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
                    {project.formats.join(' · ')} ·{' '}
                    {t('wizard.duration.sec', { n: project.durationSec })}
                  </span>
                </div>

                {confirmDeleteId === project.id ? (
                  <ErrorBanner
                    tone="danger"
                    message={t('library.delete.confirm', { name: project.name })}
                    action={
                      <div className="row">
                        <Button
                          size="sm"
                          variant="danger"
                          loading={deletingId === project.id}
                          onClick={() => {
                            void (async () => {
                              setDeletingId(project.id);
                              await deleteProject(project.id);
                              setDeletingId(null);
                              setConfirmDeleteId(null);
                            })();
                          }}
                        >
                          {t('common.delete')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          {t('common.cancel')}
                        </Button>
                      </div>
                    }
                  />
                ) : (
                  <div className="row-wrap">
                    <Button
                      size="sm"
                      variant="primary"
                      loading={startingId === project.id}
                      onClick={() =>
                        void handleStartOrResume(
                          project.id,
                          project.status === 'waiting' ||
                            project.status === 'error' ||
                            project.status === 'cancelled',
                        )
                      }
                    >
                      {project.status === 'waiting' ||
                      project.status === 'error' ||
                      project.status === 'cancelled'
                        ? t('library.action.resumePipeline')
                        : t('library.action.startPipeline')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openProjectReview(project.id, 'script_review')}
                    >
                      {t('library.action.reviewScript')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openProjectReview(project.id, 'storyboard_review')}
                    >
                      {t('library.action.reviewScenes')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void openFolder(project.folder)}
                    >
                      <Icon name="folder" size={15} />
                      <span>{t('library.menu.openFolder')}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(project.id)}
                    >
                      {t('common.delete')}
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

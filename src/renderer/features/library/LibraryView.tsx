import { useMemo, useState } from 'react';
import type { ProjectStatus, ProjectSummary } from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { PROJECT_STATUS_KEYS, WIZARD_THEME_KEYS, type VideoThemeId } from '../../i18n/keys';
import { extractFailure, ipc } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

type StatusFilter = 'all' | 'running' | 'waiting' | 'done' | 'error';
type SortMode = 'recent' | 'name';

export function LibraryView() {
  const { t, tError } = useT();
  const projects = useAppStore((s) => s.projects);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const startEditProject = useAppStore((s) => s.startEditProject);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const openFolder = useAppStore((s) => s.openFolder);
  const deleteProject = useAppStore((s) => s.deleteProject);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const refreshProjects = useAppStore((s) => s.refreshProjects);
  const addToast = useAppStore((s) => s.addToast);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortMode>('recent');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (filter !== 'all' && p.status !== filter) return false;
      return true;
    });
    return [...list].sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt,
    );
  }, [filter, projects, search, sort]);

  const handleStartOrResume = async (project: ProjectSummary) => {
    setStartingId(project.id);
    const isResume =
      project.status === 'waiting' ||
      project.status === 'error' ||
      project.status === 'cancelled';
    const res = isResume
      ? await ipc.resumePipeline(project.id)
      : await ipc.startPipeline(project.id);
    setStartingId(null);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    await openProjectWorkspace(project.id, 'workflow');
    await refreshProjects();
  };

  const handleDuplicate = async (project: ProjectSummary) => {
    setOpenMenuId(null);
    const res = await ipc.duplicateProject(project.id);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    addToast({ tone: 'success', title: t('library.duplicatedToast', { name: res.data.project.name }) });
    await refreshProjects();
  };

  const handleExport = async (project: ProjectSummary) => {
    setOpenMenuId(null);
    const res = await ipc.exportProject(project.id, { includeVideos: true });
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    addToast({ tone: 'success', title: t('library.exportedToast', { path: res.data.zipPath }) });
  };

  const badgeTone = (status: ProjectStatus) =>
    status === 'done'
      ? 'success'
      : status === 'error'
        ? 'danger'
        : status === 'waiting'
          ? 'warning'
          : status === 'running'
            ? 'info'
            : 'neutral';

  return (
    <div className="stack-lg">
      <div className="lib-head">
        <h1>{t('library.title')}</h1>
        <Button variant="secondary" onClick={() => setOnboardingOpen(true)}>
          {t('library.runOnboarding')}
        </Button>
      </div>

      <section className="studio-hero lib-hero" aria-label={t('library.heroTitle')}>
        <div className="studio-hero__copy">
          <div className="studio-hero__badge" aria-hidden="true">
            <Icon name="plus" size={24} />
          </div>
          <div>
            <h2 className="studio-hero__title">{t('library.heroTitle')}</h2>
            <p className="studio-hero__sub">{t('library.heroSubtitle')}</p>
          </div>
        </div>
        <Button variant="primary" onClick={() => setActiveView('wizard')}>
          <Icon name="plus" size={16} />
          <span>{t('library.heroCta')}</span>
        </Button>
      </section>

      {projects.length > 0 && (
        <div className="lib-toolbar">
          <input
            aria-label={t('common.search')}
            className="input"
            placeholder={t('library.searchPlaceholder')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select
            aria-label={t('library.filter.label')}
            className="select"
            value={filter}
            onChange={(event) => setFilter(event.target.value as StatusFilter)}
          >
            <option value="all">{t('library.filter.all')}</option>
            <option value="running">{t('library.filter.working')}</option>
            <option value="waiting">{t('library.filter.waiting')}</option>
            <option value="done">{t('library.filter.done')}</option>
            <option value="error">{t('library.filter.error')}</option>
          </select>
          <select
            aria-label={t('library.sort.label')}
            className="select"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortMode)}
          >
            <option value="recent">{t('library.sort.recent')}</option>
            <option value="name">{t('library.sort.name')}</option>
          </select>
        </div>
      )}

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
      ) : filteredProjects.length === 0 ? (
        <ErrorBanner tone="info" message={t('library.noMatches')} />
      ) : (
        <div className="studio-project-grid">
          {filteredProjects.map((project) => {
            const isResume =
              project.status === 'waiting' ||
              project.status === 'error' ||
              project.status === 'cancelled';
            const themeKey = WIZARD_THEME_KEYS[project.themeId as VideoThemeId];

            return (
              <Card
                key={project.id}
                title={project.name}
                subtitle={themeKey ? t(themeKey) : project.themeId}
                actions={
                  <div className="menu-wrap">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-haspopup="menu"
                      aria-expanded={openMenuId === project.id}
                      aria-label={t('library.menu.more', { name: project.name })}
                      onClick={() =>
                        setOpenMenuId((prev) => (prev === project.id ? null : project.id))
                      }
                    >
                      <span aria-hidden="true">⋯</span>
                    </Button>
                    {openMenuId === project.id && (
                      <div className="menu-popover" role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-popover__item"
                          onClick={() => {
                            setOpenMenuId(null);
                            void openProjectWorkspace(project.id, 'studio');
                          }}
                        >
                          {t('library.menu.openStudio')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-popover__item"
                          onClick={() => {
                            setOpenMenuId(null);
                            void openProjectWorkspace(project.id, 'workflow');
                          }}
                        >
                          {t('library.menu.openWorkflow')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-popover__item"
                          onClick={() => {
                            setOpenMenuId(null);
                            void openProjectWorkspace(project.id, 'render');
                          }}
                        >
                          {t('library.menu.viewResult')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-popover__item"
                          onClick={() => void handleDuplicate(project)}
                        >
                          {t('library.menu.duplicate')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-popover__item"
                          onClick={() => {
                            setOpenMenuId(null);
                            void openFolder(project.folder);
                          }}
                        >
                          {t('library.menu.openFolder')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-popover__item"
                          onClick={() => void handleExport(project)}
                        >
                          {t('library.menu.export')}
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-popover__item menu-popover__item--danger"
                          onClick={() => {
                            setOpenMenuId(null);
                            setConfirmDeleteId(project.id);
                          }}
                        >
                          {t('common.delete')}
                        </button>
                      </div>
                    )}
                  </div>
                }
              >
                <div className="studio-project-card">
                  <div className="studio-thumb">
                    <div className="studio-thumb__top">
                      <StatusBadge tone={badgeTone(project.status)}>
                        {t(PROJECT_STATUS_KEYS[project.status])}
                      </StatusBadge>
                      <span className="badge tabular-nums">
                        {project.formats.join(' · ')}
                      </span>
                    </div>

                    <div className="studio-thumb__center" aria-hidden="true">
                      <Icon name="film" size={26} />
                    </div>

                    <div className="studio-thumb__meta">
                      <span className="tabular-nums">
                        {t('wizard.duration.sec', { n: project.durationSec })}
                      </span>
                      <span>{project.language.toUpperCase()}</span>
                    </div>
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
                    <div className="lib-actions">
                      <div className="lib-actions__main">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void openProjectWorkspace(project.id, 'studio')}
                        >
                          <Icon name="play" size={14} />
                          <span>{t('library.menu.openStudio')}</span>
                        </Button>
                        {project.status === 'done' ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => void openProjectWorkspace(project.id, 'render')}
                          >
                            <Icon name="film" size={14} />
                            <span>{t('library.menu.viewResult')}</span>
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={startingId === project.id}
                            onClick={() => void handleStartOrResume(project)}
                          >
                            <Icon name="refresh" size={14} />
                            <span>
                              {isResume
                                ? t('library.action.resumePipeline')
                                : t('library.action.startPipeline')}
                            </span>
                          </Button>
                        )}
                      </div>
                      <div className="lib-actions__sub">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void openProjectWorkspace(project.id, 'workflow')}
                        >
                          <Icon name="layers" size={14} />
                          <span>{t('library.menu.openWorkflow')}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={project.status === 'running'}
                          onClick={() => startEditProject(project.id)}
                        >
                          <Icon name="sliders" size={14} />
                          <span>{t('library.action.editInfo')}</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useEffect } from 'react';
import type { ThemeMode } from '@shared/ipc-contract';
import { Button, ErrorBanner, Icon, Splash, StatusBadge, ToastRegion, type IconName } from './components';
import { AboutView } from './features/about/AboutView';
import { LibraryView } from './features/library/LibraryView';
import { OnboardingWizard } from './features/onboarding/OnboardingWizard';
import { RenderResultView } from './features/render/RenderResultView';
import { ScriptReviewView } from './features/script-review/ScriptReviewView';
import { SettingsView } from './features/settings/SettingsView';
import { StudioWorkspace } from './features/studio/StudioWorkspace';
import { ProjectWizard } from './features/wizard/ProjectWizard';
import { WorkflowView } from './features/workflow/WorkflowView';
import { useT } from './i18n';
import { PROJECT_STATUS_KEYS, THEME_LABEL_KEYS } from './i18n/keys';
import { extractFailure, ipc } from './lib/ipc';
import { initThemeController } from './lib/theme';
import { useAppStore, type AppView } from './store/appStore';

const THEME_CYCLE: readonly ThemeMode[] = ['light', 'dark', 'system'] as const;

function projectBadgeTone(status: string): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  return status === 'done'
    ? 'success'
    : status === 'error'
      ? 'danger'
      : status === 'waiting'
        ? 'warning'
        : status === 'running'
          ? 'info'
          : 'neutral';
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function App() {
  const { t, tError, lang } = useT();
  const bootstrapping = useAppStore((s) => s.bootstrapping);
  const bootstrapError = useAppStore((s) => s.bootstrapError);
  const settings = useAppStore((s) => s.settings);
  const projects = useAppStore((s) => s.projects);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const activeProjectSnapshot = useAppStore((s) => s.activeProjectSnapshot);
  const activeView = useAppStore((s) => s.activeView);
  const onboardingOpen = useAppStore((s) => s.onboardingOpen);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toasts = useAppStore((s) => s.toasts);

  const bootstrap = useAppStore((s) => s.bootstrap);
  const pushWorkflowEvent = useAppStore((s) => s.pushWorkflowEvent);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const wizardEditProjectId = useAppStore((s) => s.wizardEditProjectId);
  const openProjectWorkspace = useAppStore((s) => s.openProjectWorkspace);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const startEditProject = useAppStore((s) => s.startEditProject);
  const setActiveProjectId = useAppStore((s) => s.setActiveProjectId);
  const addToast = useAppStore((s) => s.addToast);
  const dismissToast = useAppStore((s) => s.dismissToast);

  useEffect(() => {
    const cleanupTheme = initThemeController();
    const unsubscribeWorkflow =
      window.promoStudio?.onWorkflowEvent((ev) => {
        pushWorkflowEvent(ev);
      }) ?? (() => {});
    void bootstrap();
    return () => {
      cleanupTheme();
      unsubscribeWorkflow();
    };
  }, [bootstrap, pushWorkflowEvent]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) {
        return;
      }
      if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setActiveView('wizard');
      } else if (event.ctrlKey && !event.shiftKey && event.key === ',') {
        event.preventDefault();
        setActiveView('settings');
      } else if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        if (settings) {
          const nextIdx = (THEME_CYCLE.indexOf(settings.theme) + 1) % THEME_CYCLE.length;
          const nextTheme = THEME_CYCLE[nextIdx] ?? 'system';
          void updateSettings({ theme: nextTheme });
        }
      } else if (event.key === 'F1') {
        event.preventDefault();
        setActiveView('about');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settings, setActiveView, updateSettings]);

  if (bootstrapping) {
    return (
      <Splash />
    );
  }

  if (bootstrapError) {
    return (
      <div className="onboarding-shell">
        <div className="onboarding-card">
          <ErrorBanner
            code={bootstrapError.code}
            params={bootstrapError.params}
            action={
              <Button variant="primary" onClick={() => void bootstrap()}>
                {t('common.retry')}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const activeProject =
    projects.find((p) => p.id === activeProjectId) ?? activeProjectSnapshot?.project ?? null;

  const handleTopbarExport = async () => {
    if (!activeProject) {
      setActiveView('wizard');
      return;
    }
    const openRes = await ipc.openProject(activeProject.id);
    if (!openRes.ok) {
      const err = extractFailure(openRes);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    const snap = openRes.data;
    if (snap.project.status === 'done' || snap.renders.length > 0) {
      await openProjectWorkspace(activeProject.id, 'render');
      return;
    }
    const scriptApproved = snap.approvals.some(
      (a) => a.gate === 'script_approval' && a.decision === 'approved',
    );
    if (!scriptApproved) {
      addToast({ tone: 'warning', title: t('studio.exportNeedScript') });
      await openProjectWorkspace(activeProject.id, 'script_review');
      return;
    }
    const needStoryboard = settings?.reviewStoryboard ?? true;
    const storyboardApproved = snap.approvals.some(
      (a) => a.gate === 'storyboard_approval' && a.decision === 'approved',
    );
    if (needStoryboard && !storyboardApproved) {
      addToast({ tone: 'warning', title: t('studio.exportNeedScenes') });
      await openProjectWorkspace(activeProject.id, 'storyboard_review');
      return;
    }
    const resumeRes =
      snap.project.status === 'draft'
        ? await ipc.startPipeline(activeProject.id)
        : await ipc.resumePipeline(activeProject.id);
    if (!resumeRes.ok) {
      const err = extractFailure(resumeRes);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    await openProjectWorkspace(activeProject.id, 'render');
  };

  type NavItem = { id: AppView; icon: IconName; label: string; active?: boolean; onClick?: () => void };

  const generalItems: NavItem[] = [
    { id: 'library', icon: 'library', label: t('nav.library') },
    { id: 'wizard', icon: 'plus', label: t('nav.newProject'), active: activeView === 'wizard' && !wizardEditProjectId },
  ];

  // Các bước của dự án đang mở, theo thứ tự làm việc: thông tin → lời thoại → cảnh → tiến trình → kết quả.
  const projectItems: NavItem[] = activeProject
    ? [
        {
          id: 'wizard',
          icon: 'sliders',
          label: t('nav.project.info'),
          active: activeView === 'wizard' && wizardEditProjectId === activeProject.id,
          onClick: () => startEditProject(activeProject.id),
        },
        { id: 'script_review', icon: 'volume', label: t('nav.project.script') },
        {
          id: 'studio',
          icon: 'film',
          label: t('nav.project.scenes'),
          active: activeView === 'studio' || activeView === 'storyboard_review',
        },
        { id: 'workflow', icon: 'refresh', label: t('nav.workflow') },
        { id: 'render', icon: 'sparkles', label: t('nav.result') },
      ]
    : [];

  const footerItems: NavItem[] = [
    { id: 'settings', icon: 'settings', label: t('nav.settings') },
    { id: 'about', icon: 'info', label: t('nav.about') },
  ];

  const renderNavItem = (item: NavItem, key: string) => (
    <button
      key={key}
      type="button"
      className="sidebar__item"
      aria-current={(item.active ?? activeView === item.id) ? 'page' : undefined}
      title={item.label}
      onClick={item.onClick ?? (() => setActiveView(item.id))}
    >
      <Icon name={item.icon} size={18} />
      <span className="sidebar__label">{item.label}</span>
    </button>
  );

  const handleCloseProject = () => {
    setActiveProjectId(null);
    const projectViews: AppView[] = ['studio', 'workflow', 'script_review', 'storyboard_review', 'render'];
    if (projectViews.includes(activeView) || (activeView === 'wizard' && wizardEditProjectId)) {
      setActiveView('library');
    }
  };

  const isStudioMode = activeView === 'studio' || activeView === 'storyboard_review';

  return (
    <>
      {onboardingOpen ? (
        <OnboardingWizard />
      ) : (
        <div className="app-shell">
          <header className="topbar">
            <div className="topbar__brand">
              <Button
                variant="icon"
                aria-label={t('nav.toggleSidebar')}
                onClick={toggleSidebar}
              >
                <Icon name="sidebar" size={18} />
              </Button>
              <span className="topbar__logo" aria-hidden="true">
                PS
              </span>
              <span className="topbar__title">{t('app.name')}</span>
              {activeProject && (
                <span className="topbar__project-pill" title={activeProject.name}>
                  <span>{activeProject.name}</span>
                  <span className="topbar__project-pill-meta">
                    {activeProject.formats.join(' / ')} ·{' '}
                    {t('wizard.duration.sec', { n: activeProject.durationSec })}
                  </span>
                </span>
              )}
            </div>

            <div className="topbar__actions">
              {settings && (
                <div className="segmented" role="group" aria-label={t('theme.label')}>
                  {THEME_CYCLE.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className="segmented__btn"
                      aria-pressed={settings.theme === mode}
                      aria-label={t(THEME_LABEL_KEYS[mode])}
                      title={t(THEME_LABEL_KEYS[mode])}
                      onClick={() => {
                        void updateSettings({ theme: mode });
                      }}
                    >
                      <Icon
                        name={mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'monitor'}
                        size={15}
                      />
                    </button>
                  ))}
                </div>
              )}

              <div className="segmented" role="group" aria-label={t('lang.label')}>
                <button
                  type="button"
                  className="segmented__btn"
                  aria-pressed={lang === 'vi'}
                  onClick={() => {
                    void updateSettings({ uiLanguage: 'vi' });
                  }}
                >
                  {t('lang.vi')}
                </button>
                <button
                  type="button"
                  className="segmented__btn"
                  aria-pressed={lang === 'en'}
                  onClick={() => {
                    void updateSettings({ uiLanguage: 'en' });
                  }}
                >
                  {t('lang.en')}
                </button>
              </div>

              {activeProject && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void handleTopbarExport()}
                >
                  <Icon name="film" size={14} />
                  <span>{t('studio.exportCta')}</span>
                </Button>
              )}
            </div>
          </header>

          <div className="app-body">
            <aside
              className={`sidebar ${sidebarCollapsed ? 'sidebar--collapsed' : ''}`.trim()}
              aria-label={t('app.name')}
            >
              <div className="sidebar__main">
                <nav className="sidebar__nav" aria-label={t('app.name')}>
                  {generalItems.map((item) => renderNavItem(item, `g-${item.label}`))}
                </nav>

                {activeProject && (
                  <section className="sidebar__project" aria-label={t('nav.section.project')}>
                    <div className="sidebar__section-title">{t('nav.section.project')}</div>
                    <div className="sidebar__project-card">
                      <div className="sidebar__project-name" title={activeProject.name}>
                        {activeProject.name}
                      </div>
                      <div className="sidebar__project-meta">
                        {'status' in activeProject && (
                          <StatusBadge tone={projectBadgeTone(activeProject.status)}>
                            {t(PROJECT_STATUS_KEYS[activeProject.status])}
                          </StatusBadge>
                        )}
                        <button
                          type="button"
                          className="sidebar__project-close"
                          aria-label={t('nav.closeProject')}
                          title={t('nav.closeProject')}
                          onClick={handleCloseProject}
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </div>
                    </div>
                    <nav className="sidebar__nav" aria-label={t('nav.section.project')}>
                      {projectItems.map((item) => renderNavItem(item, `p-${item.label}`))}
                    </nav>
                  </section>
                )}
              </div>

              <nav className="sidebar__nav sidebar__nav--footer">
                {footerItems.map((item) => renderNavItem(item, `f-${item.label}`))}
              </nav>
            </aside>

            <main className={`main-content ${isStudioMode ? 'main-content--studio' : ''}`.trim()}>
              <div className={`content-container ${isStudioMode ? 'content-container--studio' : ''}`.trim()}>
                {activeView === 'library' && <LibraryView />}
                {activeView === 'wizard' && (
                  <ProjectWizard key={wizardEditProjectId ?? 'new'} editProjectId={wizardEditProjectId} />
                )}
                {activeView === 'studio' && <StudioWorkspace />}
                {activeView === 'workflow' && <WorkflowView />}
                {activeView === 'script_review' && <ScriptReviewView />}
                {activeView === 'storyboard_review' && <StudioWorkspace />}
                {activeView === 'render' && <RenderResultView />}
                {activeView === 'settings' && <SettingsView />}
                {activeView === 'about' && <AboutView />}
              </div>
            </main>
          </div>
        </div>
      )}

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

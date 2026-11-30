import { useEffect } from 'react';
import type { ThemeMode } from '@shared/ipc-contract';
import { Button, Card, ErrorBanner, Icon, ToastRegion, type IconName } from './components';
import { AboutView } from './features/about/AboutView';
import { LibraryView } from './features/library/LibraryView';
import { OnboardingWizard } from './features/onboarding/OnboardingWizard';
import { RenderResultView } from './features/render/RenderResultView';
import { ScriptReviewView } from './features/script-review/ScriptReviewView';
import { SettingsView } from './features/settings/SettingsView';
import { StoryboardReviewView } from './features/storyboard-review/StoryboardReviewView';
import { ProjectWizard } from './features/wizard/ProjectWizard';
import { WorkflowView } from './features/workflow/WorkflowView';
import { useT } from './i18n';
import { THEME_LABEL_KEYS } from './i18n/keys';
import { initThemeController } from './lib/theme';
import { useAppStore, type AppView } from './store/appStore';

const THEME_CYCLE: readonly ThemeMode[] = ['light', 'dark', 'system'] as const;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function App() {
  const { t, lang } = useT();
  const bootstrapping = useAppStore((s) => s.bootstrapping);
  const bootstrapError = useAppStore((s) => s.bootstrapError);
  const settings = useAppStore((s) => s.settings);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const activeView = useAppStore((s) => s.activeView);
  const onboardingOpen = useAppStore((s) => s.onboardingOpen);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toasts = useAppStore((s) => s.toasts);

  const bootstrap = useAppStore((s) => s.bootstrap);
  const pushWorkflowEvent = useAppStore((s) => s.pushWorkflowEvent);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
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
      <div className="onboarding-shell">
        <Card>
          <p className="muted">{t('common.loading')}</p>
        </Card>
      </div>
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

  const navItems: ReadonlyArray<{ id: AppView; icon: IconName; label: string }> = [
    { id: 'library', icon: 'library', label: t('nav.library') },
    { id: 'wizard', icon: 'sparkles', label: t('nav.newProject') },
    ...(activeProjectId
      ? [
          {
            id: 'workflow' as const,
            icon: 'refresh' as const,
            label: t('nav.workflow'),
          },
          {
            id: 'script_review' as const,
            icon: 'volume' as const,
            label: t('library.action.reviewScript'),
          },
          {
            id: 'storyboard_review' as const,
            icon: 'monitor' as const,
            label: t('library.action.reviewScenes'),
          },
          {
            id: 'render' as const,
            icon: 'sparkles' as const,
            label: t('nav.result'),
          },
        ]
      : []),
    { id: 'settings', icon: 'settings', label: t('nav.settings') },
    { id: 'about', icon: 'info', label: t('nav.about') },
  ];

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
            </div>
          </header>

          <div className="app-body">
            <aside
              className={`sidebar ${sidebarCollapsed ? 'sidebar--collapsed' : ''}`.trim()}
              aria-label={t('app.name')}
            >
              <nav className="sidebar__nav">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="sidebar__item"
                    aria-current={activeView === item.id ? 'page' : undefined}
                    onClick={() => setActiveView(item.id)}
                  >
                    <Icon name={item.icon} size={18} />
                    <span className="sidebar__label">{item.label}</span>
                  </button>
                ))}
              </nav>
            </aside>

            <main className="main-content">
              <div className="content-container">
                {activeView === 'library' && <LibraryView />}
                {activeView === 'wizard' && <ProjectWizard />}
                {activeView === 'workflow' && <WorkflowView />}
                {activeView === 'script_review' && <ScriptReviewView />}
                {activeView === 'storyboard_review' && <StoryboardReviewView />}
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

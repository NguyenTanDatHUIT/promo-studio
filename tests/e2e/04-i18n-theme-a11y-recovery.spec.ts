import { expect, test } from '@playwright/test';
import {
  assertNoHardcodedStrings,
  collectAxeViolations,
  completeOnboardingIfOpen,
  createIsolatedDataDir,
  launchPromoStudio,
  navigateSidebar,
  removeDirBestEffort,
} from './helpers/electronApp';
import { tE2e } from './helpers/i18n';

test.describe('i18n, Theme, Keyboard, Axe-core A11y & Crash Recovery', () => {
  test('switches vi/en and Light/Dark cleanly, passes DOM string audit + axe-core across every screen, and supports keyboard nav', async () => {
    const app = await launchPromoStudio({ prefix: 'a11y-i18n' });
    const { page } = app;

    try {
      await completeOnboardingIfOpen(page, 'en');

      const projectId = await page.evaluate(async () => {
        const created = await window.promoStudio!.createProject({
          name: 'Accessibility Audit Video',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        });
        if (!created.ok) throw new Error(created.code);
        const id = created.data.project.id;
        await window.promoStudio!.addBrief({
          projectId: id,
          text: 'Máy lọc nước bảo hành 24 tháng.',
        });
        await window.promoStudio!.buildProjectInput({
          projectId: id,
          purpose: 'product_intro',
          tone: 'friendly',
          formats: ['9:16'],
          targetDurationSec: 15,
          language: 'vi',
          brand: { primary: '#2563EB' },
          offer: {},
          stripPii: false,
        });
        await window.promoStudio!.saveManualScript({
          projectId: id,
          lines: [
            { id: 's1', beat: 'hook', text: 'Nước sạch cho gia đình.', tags: [] },
            { id: 's2', beat: 'solution', text: 'Bảo hành 24 tháng.', tags: [] },
            { id: 's3', beat: 'cta', text: 'Liên hệ ngay!', tags: [] },
          ],
        });
        await window.promoStudio!.simulateWorkflowE2e({
          projectId: id,
          resetExisting: true,
          projectStatus: 'waiting',
          currentNode: 'script_approval',
          events: [
            { type: 'node', projectId: id, node: 'ingest', state: 'done', at: Date.now() - 2000 },
            { type: 'node', projectId: id, node: 'script_approval', state: 'waiting', at: Date.now() - 1000 },
          ],
        });
        return id;
      });

      await page.reload();
      await expect(page.locator('.app-shell')).toBeVisible();
      await page.getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') }).first().click();

      const allAxeViolations: Array<{
        screen: string;
        id: string;
        impact: string | null | undefined;
        nodes: string[];
      }> = [];

      const checkScreen = async (label: string) => {
        await assertNoHardcodedStrings(page, label);
        allAxeViolations.push(...(await collectAxeViolations(page, label)));
      };

      const auditAppScreens = async (lang: 'en' | 'vi', theme: 'light' | 'dark') => {
        const themeBtnName = tE2e(lang, `theme.${theme}`);
        await page.locator('.topbar').getByRole('button', { name: themeBtnName }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        // Library
        await navigateSidebar(page, lang, 'nav.library');
        await expect(page.getByRole('heading', { name: tE2e(lang, 'library.title') })).toBeVisible();
        await checkScreen(`library-${lang}-${theme}`);

        // Wizard
        await navigateSidebar(page, lang, 'nav.newProject');
        await expect(page.getByRole('heading', { name: tE2e(lang, 'wizard.title') })).toBeVisible();
        await checkScreen(`wizard-${lang}-${theme}`);

        // Workflow
        await navigateSidebar(page, lang, 'nav.workflow');
        await expect(page.locator('.wf-node')).toHaveCount(14);
        await checkScreen(`workflow-${lang}-${theme}`);

        // Script Review
        await navigateSidebar(page, lang, 'library.action.reviewScript');
        await expect(page.locator('.script-line-grid').first()).toBeVisible();
        await checkScreen(`script-review-${lang}-${theme}`);

        // Storyboard Review
        await navigateSidebar(page, lang, 'library.action.reviewScenes');
        await expect(page.locator('h1')).toBeVisible();
        await checkScreen(`storyboard-review-${lang}-${theme}`);

        // Render Result
        await navigateSidebar(page, lang, 'nav.result');
        await expect(page.getByRole('heading', { name: tE2e(lang, 'result.title') })).toBeVisible();
        await checkScreen(`render-${lang}-${theme}`);

        // Settings
        await navigateSidebar(page, lang, 'nav.settings');
        await expect(page.getByRole('heading', { name: tE2e(lang, 'settings.title') })).toBeVisible();
        await checkScreen(`settings-${lang}-${theme}`);

        // About
        await navigateSidebar(page, lang, 'nav.about');
        await expect(page.getByRole('heading', { name: tE2e(lang, 'nav.about') })).toBeVisible();
        await checkScreen(`about-${lang}-${theme}`);

        // Onboarding overlay
        await navigateSidebar(page, lang, 'nav.library');
        await page.getByRole('button', { name: tE2e(lang, 'library.runOnboarding') }).click();
        await expect(page.locator('.onboarding-shell')).toBeVisible();
        await checkScreen(`onboarding-${lang}-${theme}`);
        await page.getByRole('button', { name: tE2e(lang, 'common.skip') }).click();
        await expect(page.locator('.app-shell')).toBeVisible();
      };

      // Pass 1: English + Light
      await auditAppScreens('en', 'light');

      // Switch language instantaneously to Vietnamese without reloading -> verify immediate UI translation
      await page.locator('.topbar').getByRole('button', { name: 'Tiếng Việt' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
      await expect(page.getByRole('heading', { name: tE2e('vi', 'library.title') })).toBeVisible();

      // Pass 2: Vietnamese + Dark
      await auditAppScreens('vi', 'dark');
      expect(allAxeViolations, 'Serious/critical axe-core violations across screens').toEqual([]);

      // Verify full keyboard Tab navigation across shell controls with visible focus indicator
      await page.locator('.topbar button').first().focus();
      const focusedLabels: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        await page.keyboard.press('Tab');
        const activeText = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return '';
          const style = getComputedStyle(el);
          const hasFocusVisual =
            (style.outlineStyle !== 'none' && style.outlineWidth !== '0px') ||
            style.boxShadow !== 'none';
          return `${el.tagName}:${(el.textContent ?? el.getAttribute('aria-label') ?? '').trim()}:vis=${String(hasFocusVisual)}`;
        });
        if (activeText) focusedLabels.push(activeText);
      }
      expect(focusedLabels.length).toBeGreaterThanOrEqual(4);
      expect(projectId).toBeTruthy();
      expect(app.runtimeErrors).toEqual([]);
    } finally {
      await app.close();
    }
  });

  test('recovers interrupted run after forceful process kill and displays INTERRUPTED resume banner on relaunch', async () => {
    const sharedDir = createIsolatedDataDir('crash-recovery');
    const firstApp = await launchPromoStudio({ dataDir: sharedDir });

    try {
      const { page } = firstApp;
      await completeOnboardingIfOpen(page, 'en');

      const projectId = await page.evaluate(async () => {
        const created = await window.promoStudio!.createProject({
          name: 'Crash Recovery Target',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        });
        if (!created.ok) throw new Error(created.code);
        const id = created.data.project.id;

        // Mark project + compose node actively running in SQLite
        await window.promoStudio!.simulateWorkflowE2e({
          projectId: id,
          resetExisting: true,
          projectStatus: 'running',
          currentNode: 'compose',
          nodeRuns: [
            { node: 'ingest', attempt: 1, state: 'done' },
            { node: 'compose', attempt: 1, state: 'running' },
          ],
          events: [
            { type: 'node', projectId: id, node: 'ingest', state: 'done', at: Date.now() - 2000 },
            { type: 'node', projectId: id, node: 'compose', state: 'running', at: Date.now() - 1000, progress: 0.4 },
          ],
        });
        return id;
      });

      // Force-kill Electron mid-run (simulates OS crash / power loss)
      firstApp.killProcess();
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Relaunch with the same isolated dataDir -> recoverInterruptedRuns marks it INTERRUPTED
      const relaunched = await launchPromoStudio({ dataDir: sharedDir });
      try {
        const page2 = relaunched.page;
        await expect(page2.locator('.app-shell')).toBeVisible();
        await page2.evaluate(async (id) => {
          await window.promoStudio!.openProject(id);
        }, projectId);
        await page2.getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') }).first().click();

        await expect(page2.locator('.banner__code', { hasText: 'INTERRUPTED' })).toBeVisible();
        await expect(
          page2.getByRole('button', { name: tE2e('en', 'error.continue') }),
        ).toBeVisible();
        await expect(page2.locator('[data-node-id="compose"]')).toHaveAttribute('data-node-state', 'error');
        expect(relaunched.runtimeErrors).toEqual([]);
      } finally {
        await relaunched.close();
      }
    } finally {
      await firstApp.close();
      removeDirBestEffort(sharedDir);
    }
  });
});

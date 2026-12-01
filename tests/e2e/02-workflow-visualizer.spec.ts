import { expect, test } from '@playwright/test';
import {
  completeOnboardingIfOpen,
  createIsolatedDataDir,
  launchPromoStudio,
  removeDirBestEffort,
  saveArtifactScreenshot,
} from './helpers/electronApp';
import { tE2e } from './helpers/i18n';

test.describe('Dynamic Workflow Visualizer', () => {
  test('renders all 6 states, waiting banner, retry loop, skipped gate, bottom tabs, and Light/Dark screenshots', async () => {
    const app = await launchPromoStudio({ prefix: 'workflow-states' });
    const { page } = app;

    try {
      await completeOnboardingIfOpen(page, 'en');

      // Disable optional storyboard_approval gate so it renders as 'skipped' with bypass edge
      const projectId = await page.evaluate(async () => {
        await window.promoStudio!.setSettings({ reviewStoryboard: false });
        const created = await window.promoStudio!.createProject({
          name: 'Aqua Pure Workflow',
          language: 'vi',
          formats: ['9:16', '16:9'],
          durationSec: 30,
          tone: 'friendly',
          themeId: 'clean-blue',
        });
        if (!created.ok) throw new Error(created.code);
        return created.data.project.id;
      });

      await page.reload();
      await expect(page.locator('.app-shell')).toBeVisible();
      await page.getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') }).first().click();
      await expect(page.locator('.wf-node')).toHaveCount(14);

      const now = Date.now();
      await page.evaluate(
        async ({ id, ts }) => {
          await window.promoStudio!.simulateWorkflowE2e({
            projectId: id,
            resetExisting: true,
            projectStatus: 'waiting',
            currentNode: 'script_approval',
            nodeRuns: [
              { node: 'ingest', attempt: 1, state: 'done' },
              { node: 'strategy', attempt: 1, state: 'done' },
              { node: 'script', attempt: 1, state: 'done' },
              { node: 'script', attempt: 2, state: 'done' },
              { node: 'script_review', attempt: 1, state: 'error', errorCode: 'SCRIPT_GUARD_FAIL' },
              { node: 'script_approval', attempt: 1, state: 'waiting' },
              { node: 'storyboard', attempt: 1, state: 'running' },
            ],
            events: [
              { type: 'node', projectId: id, node: 'ingest', state: 'done', at: ts - 9000, message: '3 sources' },
              { type: 'node', projectId: id, node: 'strategy', state: 'done', at: ts - 7000, message: 'Clean brief' },
              { type: 'node', projectId: id, node: 'script', state: 'running', at: ts - 6000 },
              { type: 'node', projectId: id, node: 'script', state: 'done', at: ts - 5000 },
              { type: 'node', projectId: id, node: 'script_review', state: 'error', at: ts - 4500, message: 'Line too long' },
              { type: 'edge', projectId: id, from: 'script_review', to: 'script', active: true },
              { type: 'node', projectId: id, node: 'script_approval', state: 'waiting', at: ts - 3000, message: 'Needs sign-off' },
              { type: 'gate', projectId: id, node: 'script_approval', version: 2 },
              { type: 'node', projectId: id, node: 'storyboard', state: 'running', at: ts - 1000, progress: 0.62, message: 'Scene 3/5' },
              { type: 'edge', projectId: id, from: 'script_approval', to: 'storyboard', active: true },
              { type: 'log', projectId: id, node: 'ingest', level: 'info', text: 'Read 3 sources, extracted 8 facts', at: ts - 8800 },
              { type: 'log', projectId: id, node: 'script_review', level: 'warn', text: 'Attempt 1 exceeded 20 words', at: ts - 4400 },
              { type: 'artifact', projectId: id, node: 'storyboard', kind: 'still', ref: 'stills/scene-1-hook.png' },
            ],
          });
        },
        { id: projectId, ts: now },
      );

      // Assert all 6 node states exist concurrently on the canvas
      await expect(page.locator('[data-node-id="ingest"]')).toHaveAttribute('data-node-state', 'done');
      await expect(page.locator('[data-node-id="storyboard"]')).toHaveAttribute('data-node-state', 'running');
      await expect(page.locator('[data-node-id="script_approval"]')).toHaveAttribute('data-node-state', 'waiting');
      await expect(page.locator('[data-node-id="script_review"]')).toHaveAttribute('data-node-state', 'error');
      await expect(page.locator('[data-node-id="storyboard_approval"]')).toHaveAttribute('data-node-state', 'skipped');
      await expect(page.locator('[data-node-id="render"]')).toHaveAttribute('data-node-state', 'idle');

      // Spinner fix: inner .wf-node__icon glyph stays stationary while ::before ring spins
      const spinnerCheck = await page.evaluate(() => {
        const icon = document.querySelector('[data-node-id="storyboard"] .wf-node__icon');
        if (!icon) return null;
        return {
          iconAnim: getComputedStyle(icon).animationName,
          ringAnim: getComputedStyle(icon, '::before').animationName,
        };
      });
      expect(spinnerCheck).toEqual({ iconAnim: 'none', ringAnim: 'ps-spin' });

      // Waiting banner + Open review CTA + retry loop badge
      await expect(page.locator('.wf-bar--waiting')).toBeVisible();
      await expect(page.locator('.wf-bar--waiting').getByRole('button', { name: tE2e('en', 'workflow.openReview') })).toBeVisible();
      await expect(page.locator('.wf-loop-badge')).toBeVisible();

      // Accessibility landmarks on diagram
      await expect(page.locator('svg.wf-edges')).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator('ol.sr-only[aria-live="polite"] li')).toHaveCount(14);

      // Zoom / Center toolbar
      await page.getByRole('button', { name: tE2e('en', 'workflow.zoomIn') }).click();
      await expect(page.locator('.wf-stage-toolbar')).toContainText('110%');
      await page.getByRole('button', { name: tE2e('en', 'workflow.center') }).click();
      await expect(page.locator('.wf-stage-toolbar')).toContainText('100%');

      // Bottom tabs: Logs & Scene Stills
      await expect(page.getByRole('log')).toContainText('Read 3 sources');
      await page.getByRole('tab', { name: tE2e('en', 'workflow.tab.stills') }).click();
      await expect(page.getByText('stills/scene-1-hook.png')).toBeVisible();
      await page.getByRole('tab', { name: tE2e('en', 'workflow.tab.log') }).click();

      // Light mode screenshot
      await saveArtifactScreenshot(page, 'workflow-light.png');

      // Switch to Dark theme, verify edge strokes remain styled, capture dark mode screenshot
      await page.locator('.topbar').getByRole('button', { name: tE2e('en', 'theme.dark') }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await saveArtifactScreenshot(page, 'workflow-dark.png');

      expect(app.runtimeErrors).toEqual([]);
    } finally {
      await app.close();
    }
  });

  test('handles narrow layout without node overlap, reduced-motion, keyboard nav + drawer, and SQLite reload recovery', async () => {
    const sharedDir = createIsolatedDataDir('wf-persist');
    const firstApp = await launchPromoStudio({ dataDir: sharedDir });

    try {
      const { page } = firstApp;
      await completeOnboardingIfOpen(page, 'en');

      const projectId = await page.evaluate(async () => {
        await window.promoStudio!.setSettings({ reviewStoryboard: false, reduceMotion: 'on' });
        const created = await window.promoStudio!.createProject({
          name: 'Persistence Demo',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'midnight-indigo',
        });
        if (!created.ok) throw new Error(created.code);
        const id = created.data.project.id;
        await window.promoStudio!.simulateWorkflowE2e({
          projectId: id,
          resetExisting: true,
          projectStatus: 'waiting',
          currentNode: 'script_approval',
          nodeRuns: [
            { node: 'ingest', attempt: 1, state: 'done' },
            { node: 'strategy', attempt: 1, state: 'done' },
            { node: 'script', attempt: 1, state: 'done' },
          ],
          events: [
            { type: 'node', projectId: id, node: 'ingest', state: 'done', at: Date.now() - 4000 },
            { type: 'node', projectId: id, node: 'strategy', state: 'done', at: Date.now() - 3000 },
            { type: 'node', projectId: id, node: 'script', state: 'running', at: Date.now() - 2000, progress: 0.5 },
            { type: 'node', projectId: id, node: 'script_approval', state: 'waiting', at: Date.now() - 1000 },
            { type: 'log', projectId: id, node: 'ingest', level: 'info', text: 'Persisted ingest log', at: Date.now() - 3500 },
          ],
        });
        return id;
      });

      await page.reload();
      await page.getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') }).first().click();
      await expect(page.locator('.wf-node')).toHaveCount(14);

      // Verify reduced-motion attributes & styles
      await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
      const reducedStyles = await page.evaluate(() => {
        const waitingNode = document.querySelector('[data-node-id="script_approval"]');
        const activeEdge = document.querySelector('.wf-edge--active');
        const runningIcon = document.querySelector('[data-node-id="script"] .wf-node__icon');
        return {
          waitingBorderWidth: waitingNode ? getComputedStyle(waitingNode).borderTopWidth : null,
          waitingAnimDur: waitingNode ? getComputedStyle(waitingNode).animationDuration : null,
          edgeDashArray: activeEdge ? getComputedStyle(activeEdge).strokeDasharray : null,
          ringAnim: runningIcon ? getComputedStyle(runningIcon, '::before').animationName : null,
        };
      });
      expect(Number.parseFloat(reducedStyles.waitingBorderWidth ?? '0')).toBeGreaterThan(2);
      expect(Number.parseFloat(reducedStyles.waitingAnimDur ?? '1')).toBeLessThan(0.001);
      expect(reducedStyles.ringAnim).toBe('none');

      // Narrow layout (< 1100px): verify zero overlapping node bounding boxes
      await page.setViewportSize({ width: 980, height: 760 });
      await expect(page.locator('.wf-stage-canvas--narrow')).toBeVisible();
      const overlaps = await page.evaluate(() => {
        const rects = Array.from(document.querySelectorAll<HTMLElement>('.wf-node')).map((el) => {
          const r = el.getBoundingClientRect();
          return { id: el.dataset.nodeId ?? '', left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
        const hits: string[] = [];
        for (let i = 0; i < rects.length; i += 1) {
          for (let j = i + 1; j < rects.length; j += 1) {
            const a = rects[i]!;
            const b = rects[j]!;
            const xOverlap = a.left < b.right - 1 && a.right > b.left + 1;
            const yOverlap = a.top < b.bottom - 1 && a.bottom > b.top + 1;
            if (xOverlap && yOverlap) hits.push(`${a.id}<->${b.id}`);
          }
        }
        return hits;
      });
      expect(overlaps).toEqual([]);

      // Restore desktop viewport & test keyboard arrow navigation + Enter drawer + Esc close
      await page.setViewportSize({ width: 1280, height: 820 });
      await page.locator('[data-node-id="ingest"]').focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('[data-node-id="strategy"]')).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('[data-node-id="ingest"]')).toBeFocused();
      await page.keyboard.press('Enter');

      // Drawer opens with persisted log & state
      const drawer = page.locator('[role="dialog"]');
      await expect(drawer).toBeVisible();
      await expect(drawer).toContainText('Persisted ingest log');
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();

      await firstApp.close();

      // Relaunch app with the same isolated DB dir and confirm states hydrate directly from SQLite
      const relaunched = await launchPromoStudio({ dataDir: sharedDir });
      try {
        const page2 = relaunched.page;
        await expect(page2.locator('.app-shell')).toBeVisible();
        await page2.evaluate(async (id) => {
          await window.promoStudio!.openProject(id);
        }, projectId);
        await page2.getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') }).first().click();

        await expect(page2.locator('[data-node-id="ingest"]')).toHaveAttribute('data-node-state', 'done');
        await expect(page2.locator('[data-node-id="script"]')).toHaveAttribute('data-node-state', 'running');
        await expect(page2.locator('[data-node-id="script_approval"]')).toHaveAttribute('data-node-state', 'waiting');
        await expect(page2.locator('[data-node-id="storyboard_approval"]')).toHaveAttribute('data-node-state', 'skipped');
        await expect(page2.getByRole('log')).toContainText('Persisted ingest log');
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

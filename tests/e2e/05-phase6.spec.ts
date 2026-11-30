import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  assertAxeClean,
  assertNoHardcodedStrings,
  completeOnboardingIfOpen,
  launchPromoStudio,
  navigateSidebar,
} from './helpers/electronApp';
import { tE2e } from './helpers/i18n';

test.describe('Phase 6 Diagnostics Modal, License Hooks & Script Reason Localization', () => {
  test('renders About license hooks & THIRD_PARTY_LICENSES, previews/exports selective Diagnostics bundle, and localizes unresolved reasons', async () => {
    const app = await launchPromoStudio({ prefix: 'phase6-ui' });
    const { page } = app;

    try {
      await completeOnboardingIfOpen(page, 'en');

      const projectId = await page.evaluate(async () => {
        const created = await window.promoStudio!.createProject({
          name: 'Phase 6 Diagnostics Demo',
          language: 'vi',
          formats: ['9:16', '16:9'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        });
        if (!created.ok) throw new Error(created.code);
        const id = created.data.project.id;

        await window.promoStudio!.addBrief({
          projectId: id,
          text: 'Máy lọc nước XYZQ giá 3.990.000đ, bảo hành 24 tháng.',
        });
        await window.promoStudio!.buildProjectInput({
          projectId: id,
          purpose: 'product_intro',
          tone: 'friendly',
          formats: ['9:16', '16:9'],
          targetDurationSec: 15,
          language: 'vi',
          brand: { primary: '#2563EB' },
          offer: { price: '3.990.000đ' },
          stripPii: false,
        });
        await window.promoStudio!.saveManualScript({
          projectId: id,
          lines: [
            { id: 's1', beat: 'hook', text: 'Nước uống gia đình bạn có sạch không?', tags: [] },
            { id: 's2', beat: 'solution', text: 'Máy lọc XYZQ chỉ 3.990.000đ.', tags: [] },
            { id: 's3', beat: 'cta', text: 'Đặt hàng hôm nay!', tags: [] },
          ],
        });
        await window.promoStudio!.simulateWorkflowE2e({
          projectId: id,
          resetExisting: true,
          projectStatus: 'error',
          currentNode: 'render',
          nodeRuns: [
            { node: 'ingest', attempt: 1, state: 'done' },
            { node: 'render', attempt: 1, state: 'error', errorCode: 'RENDER_FAILED' },
          ],
          events: [
            { type: 'node', projectId: id, node: 'ingest', state: 'done', at: Date.now() - 2000 },
            { type: 'node', projectId: id, node: 'render', state: 'error', at: Date.now() - 1000 },
          ],
        });
        return id;
      });

      await page.reload();
      await expect(page.locator('.app-shell')).toBeVisible();
      await page.getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') }).first().click();

      // 1. Script Review shows localized reason label instead of raw 'guessed_acronym' enum
      await navigateSidebar(page, 'en', 'library.action.reviewScript');
      await expect(page.getByText(tE2e('en', 'review.script.reason.guessed_acronym'))).toBeVisible();
      await expect(page.getByText('guessed_acronym', { exact: true })).toHaveCount(0);
      await assertNoHardcodedStrings(page, 'phase6-script-review');

      // 2. Render Result error banner offers 'Export diagnostic bundle' opening DiagnosticsModal
      await navigateSidebar(page, 'en', 'nav.result');
      const errorDiagBtn = page
        .getByRole('alert')
        .getByRole('button', { name: tE2e('en', 'result.exportDiag') });
      await expect(errorDiagBtn).toBeVisible();
      await errorDiagBtn.click();
      const diagDialog = page.getByRole('dialog');
      await expect(diagDialog).toBeVisible();
      await expect(diagDialog.getByText(tE2e('en', 'diagnostics.item.logs'))).toBeVisible();
      await assertAxeClean(page, 'phase6-diagnostics-modal-from-render');
      await page.keyboard.press('Escape');
      await expect(diagDialog).toBeHidden();

      // 3. About screen shows License Hooks card, THIRD_PARTY_LICENSES, and full selective Diagnostics export
      await navigateSidebar(page, 'en', 'nav.about');
      await expect(page.getByText(tE2e('en', 'about.licenseHookTitle'))).toBeVisible();
      await expect(page.locator('pre.license-pre').first()).not.toBeEmpty();
      await assertNoHardcodedStrings(page, 'phase6-about');
      await assertAxeClean(page, 'phase6-about');

      // Open DiagnosticsModal from About, uncheck 'events', export .zip, and verify exported path exists
      await page.getByRole('button', { name: tE2e('en', 'about.diagnosticsBtn') }).click();
      await expect(diagDialog).toBeVisible();
      await expect(diagDialog.locator('input[type="checkbox"]')).toHaveCount(5);

      const eventsCheckbox = diagDialog
        .locator('label', { hasText: tE2e('en', 'diagnostics.item.events') })
        .locator('input[type="checkbox"]');
      await eventsCheckbox.uncheck();
      await expect(eventsCheckbox).not.toBeChecked();

      await diagDialog.getByRole('button', { name: tE2e('en', 'diagnostics.exportBtn') }).click();
      await expect(diagDialog).toBeHidden();
      const toast = page.locator('.toast--success').last();
      await expect(toast).toBeVisible({ timeout: 10_000 });
      const toastText = (await toast.textContent()) ?? '';
      const zipMatch = toastText.match(/([A-Za-z]:\\[^\s]+\.zip|\/[^\s]+\.zip)/);
      expect(zipMatch?.[1]).toBeTruthy();
      if (zipMatch?.[1]) {
        expect(existsSync(zipMatch[1])).toBe(true);
      }

      expect(projectId).toBeTruthy();
      expect(app.runtimeErrors).toEqual([]);
    } finally {
      await app.close();
    }
  });
});

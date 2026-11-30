import { expect, test } from '@playwright/test';
import { launchPromoStudio } from './helpers/electronApp';
import { tE2e } from './helpers/i18n';

test.describe('Onboarding & New Project Wizard', () => {
  test('walks all 4 onboarding steps, applies vi/en and theme immediately, supports skip, and lands on Library', async () => {
    const app = await launchPromoStudio({ prefix: 'onboarding' });
    const { page } = app;

    try {
      await expect(page.locator('.onboarding-shell')).toBeVisible();

      // Switch to English immediately on Step 1
      await page.getByRole('button', { name: 'English' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { name: tE2e('en', 'onboarding.s1.title') })).toBeVisible();

      // Switch to Vietnamese immediately on Step 1
      await page.getByRole('button', { name: 'Tiếng Việt' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
      await expect(page.getByRole('heading', { name: tE2e('vi', 'onboarding.s1.title') })).toBeVisible();

      // Switch back to English and verify instant theme switching (light -> dark -> system -> light)
      await page.getByRole('button', { name: 'English' }).click();
      for (const mode of ['dark', 'light', 'system', 'light'] as const) {
        const label = tE2e('en', `theme.${mode}`);
        await page.getByRole('button', { name: label }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      }

      // Step 1 -> Step 2 (AI assistant detection)
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.getByRole('heading', { name: tE2e('en', 'onboarding.s2.title') })).toBeVisible();

      // Step 2 -> Step 3 (Voice)
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.getByRole('heading', { name: tE2e('en', 'onboarding.s3.title') })).toBeVisible();

      // Step 3 -> Step 4 (Folder & environment checks)
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.getByRole('heading', { name: tE2e('en', 'onboarding.s4.title') })).toBeVisible();

      // Back -> Step 3, then forward again and Finish
      await page.getByRole('button', { name: tE2e('en', 'common.back') }).click();
      await expect(page.getByRole('heading', { name: tE2e('en', 'onboarding.s3.title') })).toBeVisible();
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await page.getByRole('button', { name: tE2e('en', 'onboarding.finish') }).click();

      // Lands on empty Library view
      await expect(page.locator('.app-shell')).toBeVisible();
      await expect(page.getByRole('heading', { name: tE2e('en', 'library.empty.title') })).toBeVisible();

      // Re-open onboarding from Library and test Skip button
      await page.getByRole('button', { name: tE2e('en', 'library.runOnboarding') }).click();
      await expect(page.locator('.onboarding-shell')).toBeVisible();
      await page.getByRole('button', { name: tE2e('en', 'common.skip') }).click();
      await expect(page.locator('.app-shell')).toBeVisible();
      expect(app.runtimeErrors).toEqual([]);
    } finally {
      await app.close();
    }
  });

  test('validates required wizard fields, creates project, and navigates to Workflow screen', async () => {
    const app = await launchPromoStudio({ prefix: 'wizard' });
    const { page } = app;

    try {
      await page.getByRole('button', { name: /Bỏ qua|Skip/i }).click();
      await expect(page.locator('.app-shell')).toBeVisible();
      await page.locator('.topbar').getByRole('button', { name: 'English' }).click();

      // Open New Project Wizard from Library CTA
      await page.getByRole('button', { name: tE2e('en', 'library.empty.cta') }).click();
      await expect(page.getByRole('heading', { name: tE2e('en', 'wizard.title') })).toBeVisible();

      // Step 1 validation: empty name blocks progression
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.locator('#wizard-project-name-error')).toBeVisible();

      // Fill project name & go to Step 2
      await page.locator('#wizard-project-name').fill('Aqua Pure E2E');
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.locator('#wizard-brief')).toBeVisible();

      // Step 2 validation: empty content blocks progression
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.getByText(tE2e('en', 'wizard.error.needContent'))).toBeVisible();

      // Fill brief and advance through Steps 3 -> 4 -> 5
      await page
        .locator('#wizard-brief')
        .fill('Máy lọc nước Aqua Pure lọc 99,9%, giá 3.990.000đ, bảo hành 24 tháng.');
      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.getByRole('heading', { name: tE2e('en', 'wizard.step3') })).toBeVisible();

      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.getByRole('heading', { name: tE2e('en', 'wizard.step4') })).toBeVisible();

      await page.getByRole('button', { name: tE2e('en', 'common.next') }).click();
      await expect(page.getByRole('button', { name: tE2e('en', 'wizard.start') })).toBeVisible();

      // Start -> transitions to Workflow screen showing 14 nodes
      await page.getByRole('button', { name: tE2e('en', 'wizard.start') }).click();
      await expect(page.getByRole('heading', { name: 'Aqua Pure E2E' })).toBeVisible();
      await expect(page.locator('.wf-node')).toHaveCount(14);
      expect(app.runtimeErrors).toEqual([]);
    } finally {
      await app.close();
    }
  });
});

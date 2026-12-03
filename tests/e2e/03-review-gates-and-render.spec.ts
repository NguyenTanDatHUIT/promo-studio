import { expect, test } from '@playwright/test';
import { SCHEMA_VERSION } from '@shared/schemas';
import {
  assertAxeClean,
  completeOnboardingIfOpen,
  launchPromoStudio,
  navigateSidebar,
  saveArtifactScreenshot,
} from './helpers/electronApp';
import { tE2e } from './helpers/i18n';

test.describe('Review Gates, Library Management & Render Result', () => {
  test('enforces Script Review pronunciation gate, allows audio preview without approval, edits, and approves', async () => {
    const app = await launchPromoStudio({ prefix: 'script-gate' });
    const { page } = app;

    try {
      await completeOnboardingIfOpen(page, 'en');

      const projectId = await page.evaluate(async () => {
        const created = await window.promoStudio!.createProject({
          name: 'Gate Audit Project',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        });
        if (!created.ok) throw new Error(created.code);
        const id = created.data.project.id;

        const brief = await window.promoStudio!.addBrief({
          projectId: id,
          text: 'Máy lọc nước XYZQ giá 3.990.000đ, lọc sạch cặn bẩn, bảo hành hai năm tại nhà.',
        });
        if (!brief.ok) throw new Error(brief.code);

        const built = await window.promoStudio!.buildProjectInput({
          projectId: id,
          purpose: 'product_intro',
          tone: 'friendly',
          formats: ['9:16'],
          targetDurationSec: 15,
          language: 'vi',
          brand: { primary: '#2563EB' },
          offer: { price: '3.990.000đ' },
          stripPii: false,
        });
        if (!built.ok) throw new Error(built.code);

        const saved = await window.promoStudio!.saveManualScript({
          projectId: id,
          lines: [
            { id: 's1', beat: 'hook', text: 'Nước uống gia đình bạn có thật sự sạch?', tags: [] },
            { id: 's2', beat: 'problem', text: 'Nước máy mỗi ngày với quy trình Workflow cũ vẫn còn cặn bẩn.', tags: [] },
            { id: 's3', beat: 'solution', text: 'Máy lọc XYZQ chỉ 3.990.000đ, bảo hành hai năm.', tags: [] },
            { id: 's4', beat: 'cta', text: 'Đặt mua ngay hôm nay!', tags: [] },
          ],
        });
        if (!saved.ok) throw new Error(saved.code);
        return id;
      });

      await page.reload();
      await expect(page.locator('.app-shell')).toBeVisible();
      await page.getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') }).first().click();
      await navigateSidebar(page, 'en', 'nav.project.script');

      await expect(page.getByRole('heading', { name: /Review script/i })).toBeVisible();

      // Verify two-column displayText vs spokenText, Auto-English badge for 'Workflow', & inline unresolved term prompt for 'XYZQ'
      await expect(
        page.getByText(tE2e('en', 'review.script.autoEnglishBadge', { term: 'Workflow' })),
      ).toBeVisible();
      await expect(
        page.getByText(tE2e('en', 'review.script.unresolved', { term: 'XYZQ' })),
      ).toBeVisible();
      await expect(page.locator('.spoken-preview-box').nth(2)).toContainText('ba triệu');

      // Approve button MUST be disabled while unresolved terms exist
      const approveBtn = page.getByRole('button', { name: tE2e('en', 'review.script.approve') });
      await expect(approveBtn).toBeDisabled();
      await expect(page.getByText(tE2e('en', 'review.script.approveBlocked'))).toBeVisible();

      // Capture Script Review screenshot showing two columns + unresolved prompt
      await saveArtifactScreenshot(page, 'script-review.png');

      // Listen preview (voice:preview) works BEFORE script approval using mock engine
      const listenBtns = page.getByRole('button', { name: tE2e('en', 'review.script.listen') });
      await listenBtns.first().click();
      await expect(page.locator('.toast--error')).toHaveCount(0);

      // Resolve 'XYZQ' inline via pronunciation warning input -> enables Approve after saving
      const pronInput = page.getByLabel(tE2e('en', 'review.script.unresolved', { term: 'XYZQ' }));
      await pronInput.fill('ích y zét quy');
      await page.getByRole('button', { name: tE2e('en', 'review.script.pronSave') }).click();
      await expect(
        page.getByText(tE2e('en', 'review.script.unresolved', { term: 'XYZQ' })),
      ).toHaveCount(0);

      // Edit first line & Save edits -> increments version cleanly & enables Approve
      const firstTextarea = page.locator('.script-line-grid textarea').first();
      await firstTextarea.fill('Nước uống ở nhà bạn có thật sự sạch?');
      await page.getByRole('button', { name: tE2e('en', 'review.script.saveEdits') }).click();
      await expect(approveBtn).toBeEnabled({ timeout: 10_000 });

      await approveBtn.click();
      // Approving auto-advances to Progress; switch back to Script to verify Approved badge
      await navigateSidebar(page, 'en', 'nav.project.script');
      await expect(
        page.getByText(tE2e('en', 'review.script.approvedBadge'), { exact: true }),
      ).toBeVisible();
      expect(projectId).toBeTruthy();
      expect(app.runtimeErrors).toEqual([]);
    } finally {
      await app.close();
    }
  });

  test('enforces Storyboard Review grapheme limits (red state), read-only narration, Library controls & Render view', async () => {
    const app = await launchPromoStudio({ prefix: 'storyboard-render' });
    const { page } = app;

    try {
      await completeOnboardingIfOpen(page, 'en');

      const { id1 } = await page.evaluate(
        async ({ schemaVer }) => {
          const p1 = await window.promoStudio!.createProject({
            name: 'Alpha Aqua Promo',
            language: 'vi',
            formats: ['9:16', '16:9'],
            durationSec: 15,
            tone: 'friendly',
            themeId: 'clean-blue',
          });
          if (!p1.ok) throw new Error(p1.code);
          const id1 = p1.data.project.id;

          const p2 = await window.promoStudio!.createProject({
            name: 'Zebra Brand Story',
            language: 'en',
            formats: ['16:9'],
            durationSec: 30,
            tone: 'professional',
            themeId: 'clean-blue',
          });
          if (!p2.ok) throw new Error(p2.code);

          await window.promoStudio!.addBrief({
            projectId: id1,
            text: 'Máy lọc nước Alpha Aqua giá 3.990.000đ, bảo hành 24 tháng.',
          });
          await window.promoStudio!.buildProjectInput({
            projectId: id1,
            purpose: 'product_intro',
            tone: 'friendly',
            formats: ['9:16', '16:9'],
            targetDurationSec: 15,
            language: 'vi',
            brand: { primary: '#2563EB' },
            offer: { price: '3.990.000đ' },
            stripPii: false,
          });
          const savedScript = await window.promoStudio!.saveManualScript({
            projectId: id1,
            lines: [
              { id: 's1', beat: 'hook', text: 'Nước sạch mỗi ngày.', tags: [] },
              { id: 's2', beat: 'solution', text: 'Alpha Aqua giá 3.990.000đ.', tags: [] },
              { id: 's3', beat: 'cta', text: 'Đặt mua ngay hôm nay!', tags: [] },
            ],
          });
          if (!savedScript.ok) throw new Error(savedScript.code);
          await window.promoStudio!.approveScript(id1, savedScript.data.script.version);

          await window.promoStudio!.updateStoryboard({
            projectId: id1,
            storyboard: {
              schemaVersion: schemaVer,
              projectId: id1,
              scriptVersion: savedScript.data.script.version,
              themeId: 'clean-blue',
              formats: ['9:16', '16:9'],
              scenes: [
                {
                  id: 'sc1',
                  sceneType: 'HookTitle',
                  minSec: 5,
                  lineIds: ['s1'],
                  assetIds: [],
                  transitionIn: 'fade',
                  props: { headline: 'Nước sạch tại vòi', kicker: 'ALPHA AQUA' },
                },
                {
                  id: 'sc2',
                  sceneType: 'ProductHero',
                  minSec: 5,
                  lineIds: ['s2'],
                  assetIds: [],
                  transitionIn: 'fade',
                  props: { productName: 'Alpha Aqua', tagline: 'Bảo hành 24 tháng', badge: 'Mới' },
                },
                {
                  id: 'sc3',
                  sceneType: 'CtaEndcard',
                  minSec: 5,
                  lineIds: ['s3'],
                  assetIds: [],
                  transitionIn: 'slide',
                  props: { cta: 'Đặt mua ngay', contact: '0901234567' },
                },
              ],
            },
          });

          return { id1 };
        },
        { schemaVer: SCHEMA_VERSION },
      );

      await page.reload();
      await expect(page.locator('.app-shell')).toBeVisible();

      // Capture Library screenshot with multiple cards, search/filter/sort controls
      await saveArtifactScreenshot(page, 'library.png');

      // Test Library search, sort, and '...' menu (Duplicate & Export)
      await page.getByPlaceholder(tE2e('en', 'library.searchPlaceholder')).fill('Zebra');
      await expect(page.locator('.studio-project-grid').getByText('Zebra Brand Story')).toBeVisible();
      await expect(page.locator('.studio-project-grid').getByText('Alpha Aqua Promo')).toBeHidden();
      await page.getByPlaceholder(tE2e('en', 'library.searchPlaceholder')).fill('');

      await page
        .getByRole('button', { name: tE2e('en', 'library.menu.more', { name: 'Alpha Aqua Promo' }) })
        .click();
      await page.getByRole('menuitem', { name: tE2e('en', 'library.menu.export') }).click();
      await expect(page.locator('.toast--success')).toBeVisible({ timeout: 10_000 });

      // Open Alpha Aqua Promo -> go to Storyboard Review
      await page.evaluate(async (id) => {
        await window.promoStudio!.openProject(id);
      }, id1);
      await page
        .locator('.card', { hasText: 'Alpha Aqua Promo' })
        .getByRole('button', { name: tE2e('en', 'library.menu.openWorkflow') })
        .click();
      await navigateSidebar(page, 'en', 'nav.project.scenes');

      // Verify CapCut 4-panel Studio layout and timeline scene switching (all 4 panels visible above fold)
      await expect(page.locator('.studio-workbench')).toBeVisible();
      await expect(page.locator('.studio-stage-frame')).toBeVisible();
      await expect(page.locator('.studio-timeline')).toBeVisible();
      const layoutBoxes = await page.evaluate(() => {
        const stage = document.querySelector('.studio-stage-frame')?.getBoundingClientRect();
        const timeline = document.querySelector('.studio-timeline')?.getBoundingClientRect();
        return {
          vh: window.innerHeight,
          stageBottom: stage ? stage.bottom : 9999,
          timelineBottom: timeline ? timeline.bottom : 9999,
        };
      });
      expect(layoutBoxes.stageBottom).toBeLessThanOrEqual(layoutBoxes.vh);
      expect(layoutBoxes.timelineBottom).toBeLessThanOrEqual(layoutBoxes.vh);
      await page.locator('.studio-timeline .studio-clip--scene').nth(1).click();
      await expect(page.locator('#scene-sc2-prop-productName')).toBeVisible();
      await page.locator('.studio-timeline .studio-clip--scene').nth(0).click();
      await expect(page.locator('#scene-sc1-prop-headline')).toBeVisible();
      // Narration line text is visible read-only (no editable textarea/input contains spoken narration)
      await expect(page.locator('.spoken-preview-box').getByText('Nước sạch mỗi ngày.')).toBeVisible();
      expect(await page.locator('textarea').count()).toBe(0);

      // Verify axe-core passes on populated CapCut 4-panel Studio in both Light and Dark themes
      await assertAxeClean(page, 'studio-4panel-light');
      await page.locator('.topbar').getByRole('button', { name: tE2e('en', 'theme.dark') }).click();
      await assertAxeClean(page, 'studio-4panel-dark');
      await page.locator('.topbar').getByRole('button', { name: tE2e('en', 'theme.light') }).click();

      // Exceed 48-grapheme HookTitle headline limit -> red overflow border + disabled Approve
      await page.locator('#scene-sc1-prop-headline').fill('Chuỗi tiêu đề rất dài vượt quá bốn mươi tám ký tự quy định để kiểm tra tràn khung');
      await expect(page.locator('#scene-sc1-prop-headline')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('.field__error')).toBeVisible();
      await expect(
        page.getByRole('button', { name: tE2e('en', 'review.scenes.approve') }),
      ).toBeDisabled();

      // Simulate running render -> navigate to Render Result screen -> verify progress & Cancel
      await page.evaluate(async (id) => {
        await window.promoStudio!.simulateWorkflowE2e({
          projectId: id,
          resetExisting: true,
          projectStatus: 'running',
          currentNode: 'render',
          nodeRuns: [{ node: 'render', attempt: 1, state: 'running' }],
          events: [
            { type: 'node', projectId: id, node: 'render', state: 'running', at: Date.now(), progress: 0.45 },
          ],
        });
      }, id1);

      await navigateSidebar(page, 'en', 'nav.result');
      await expect(page.getByRole('heading', { name: tE2e('en', 'result.title') })).toBeVisible();
      await expect(page.getByRole('button', { name: tE2e('en', 'workflow.cancel') })).toBeVisible();
      await page.getByRole('button', { name: tE2e('en', 'workflow.cancel') }).click();
      await expect(page.getByRole('heading', { name: 'Alpha Aqua Promo' })).toBeVisible();

      expect(app.runtimeErrors).toEqual([]);
    } finally {
      await app.close();
    }
  });
});

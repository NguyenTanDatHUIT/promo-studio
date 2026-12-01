import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SCHEMA_VERSION,
  type ProjectInput,
  type Script,
  type Storyboard,
} from '@shared/schemas';
import { evaluateStoryboardGuard } from '../../../src/main/agents/guards';
import { runVisualQa } from '../../../src/main/agents/visualQa';
import { openAppDatabase } from '../../../src/main/db/client';
import { ApprovalsRepo } from '../../../src/main/db/repos/approvalsRepo';
import { ArtifactsRepo } from '../../../src/main/db/repos/artifactsRepo';
import { IngestRepo } from '../../../src/main/db/repos/ingestRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { buildDefaultSettings, SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { createPhase4Handlers } from '../../../src/main/ipc/phase4Handlers';
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';
import type { RenderEngine } from '../../../src/main/render/RenderEngine';
import { createAppLogger } from '../../../src/main/util/log';
import { SecretStore, type SecretBackend } from '../../../src/main/util/safeStorage';
import {
  formatStoryboardOverflowDetails,
  getSceneOverflowFields,
  getStoryboardOverflows,
  hasSceneOverflow,
} from '../../../src/renderer/features/storyboard-review/slotLimits';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'vitest-product-coverage');

const fakeSecretBackend: SecretBackend = {
  isAvailable: () => true,
  encrypt: (v) => Buffer.from(v, 'utf8').toString('base64'),
  decrypt: (v) => Buffer.from(v, 'base64').toString('utf8'),
};

function makeScript(projectId = 'p-prod'): Script {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    language: 'vi',
    version: 1,
    status: 'approved',
    approvedVersion: 1,
    estimatedSec: 15,
    lines: [
      { id: 's1', beat: 'hook', text: 'Bạn muốn pha cà phê ngon tại nhà?', tags: [] },
      { id: 's2', beat: 'problem', text: 'Quán xa và mất thời gian chờ đợi.', tags: [] },
      { id: 's3', beat: 'solution', text: 'AeroBrew Pro pha espresso chỉ trong ba mươi giây.', tags: [] },
      { id: 's4', beat: 'cta', text: 'Đặt hàng hôm nay.', tags: [] },
    ],
  };
}

function makeInput(
  projectId = 'p-prod',
  assets: ProjectInput['assets'] = [
    { id: 'prod-1', kind: 'product_image', path: 'assets/prod-1.png', width: 800, height: 800 },
  ],
): ProjectInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    title: 'AeroBrew Pro',
    language: 'vi',
    formats: ['9:16'],
    targetDurationSec: 15,
    purpose: 'product_intro',
    userBrief: 'Máy pha cà phê cầm tay AeroBrew Pro.',
    facts: [{ text: 'Áp suất 20 bar', source: 'brief' }],
    offer: { cta: 'Đặt hàng hôm nay' },
    tone: 'friendly',
    brand: { primary: '#2563EB' },
    assets,
    warnings: [],
  };
}

describe('P1.6 Product-First Guard (PRODUCT_COVERAGE) & IPC Surfacing', () => {
  afterEach(() => {
    try {
      rmSync(TMP_ROOT, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
    } catch {
      // ignore Windows handle cleanup delay
    }
  });

  it('flags PRODUCT_COVERAGE blocker when a product image asset is never used in any scene', () => {
    const input = makeInput('p-unused', [
      { id: 'prod-1', kind: 'product_image', path: 'assets/p1.jpg' },
      { id: 'prod-2', kind: 'product_image', path: 'assets/p2.jpg' },
    ]);
    const script = makeScript('p-unused');
    const sb: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'p-unused',
      scriptVersion: 1,
      themeId: 'clean-blue',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc1',
          sceneType: 'HookTitle',
          lineIds: ['s1'],
          props: { headline: 'Pha cà phê nhanh', productAssetId: 'prod-1', productPlacement: 'hero' },
          assetIds: ['prod-1'],
          transitionIn: 'cut',
        },
        {
          id: 'sc2',
          sceneType: 'ProblemPain',
          lineIds: ['s2'],
          props: { title: 'Chờ đợi lâu', points: ['Mất thời gian'], productAssetId: 'prod-1', productPlacement: 'backdrop' },
          assetIds: ['prod-1'],
          transitionIn: 'fade',
        },
        {
          id: 'sc3',
          sceneType: 'ProductHero',
          lineIds: ['s3'],
          props: { productName: 'AeroBrew Pro', assetId: 'prod-1' },
          assetIds: ['prod-1'],
          transitionIn: 'slide',
        },
        {
          id: 'sc4',
          sceneType: 'CtaEndcard',
          lineIds: ['s4'],
          props: { cta: 'Đặt hàng hôm nay' },
          assetIds: [],
          transitionIn: 'zoom',
        },
      ],
    };

    const issues = evaluateStoryboardGuard(sb, script, input);
    const cov = issues.filter((i) => i.code === 'PRODUCT_COVERAGE');
    expect(cov.length).toBeGreaterThanOrEqual(1);
    expect(cov.every((i) => i.severity === 'blocker')).toBe(true);
    expect(cov.some((i) => i.message.includes('prod-2'))).toBe(true);
    expect(cov.some((i) => Boolean(i.suggestion))).toBe(true);
  });

  it('flags PRODUCT_COVERAGE blocker when content scene duration coverage is < 60%', () => {
    const input = makeInput('p-low-ratio');
    const script = makeScript('p-low-ratio');
    const sb: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'p-low-ratio',
      scriptVersion: 1,
      themeId: 'clean-blue',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc1',
          sceneType: 'HookTitle',
          lineIds: ['s1'],
          props: { headline: 'Pha cà phê ngon', productAssetId: 'prod-1', productPlacement: 'hero' },
          assetIds: ['prod-1'],
          transitionIn: 'cut',
          minSec: 2,
        },
        {
          id: 'sc2',
          sceneType: 'ProblemPain',
          lineIds: ['s2'],
          props: { title: 'Mất thời gian', points: ['Chờ đợi quán xa'] },
          assetIds: [],
          transitionIn: 'fade',
          minSec: 5,
        },
        {
          id: 'sc3',
          sceneType: 'StepsHowItWorks',
          lineIds: ['s3'],
          props: {
            title: 'Cách pha',
            steps: [
              { label: 'Bước 1', detail: 'Cho cà phê' },
              { label: 'Bước 2', detail: 'Nhấn nút pha' },
            ],
          },
          assetIds: [],
          transitionIn: 'slide',
          minSec: 5,
        },
        {
          id: 'sc4',
          sceneType: 'CtaEndcard',
          lineIds: ['s4'],
          props: { cta: 'Đặt hàng hôm nay' },
          assetIds: [],
          transitionIn: 'zoom',
        },
      ],
    };

    const issues = evaluateStoryboardGuard(sb, script, input);
    const cov = issues.find((i) => i.code === 'PRODUCT_COVERAGE');
    expect(cov).toBeDefined();
    expect(cov?.severity).toBe('blocker');
    expect(cov?.message).toContain('%');
    expect(cov?.suggestion).toBeTruthy();
  });

  it('flags PRODUCT_COVERAGE blocker when scene 1 has no product image (unless explicit opt-out reason is provided)', () => {
    const input = makeInput('p-no-sc1');
    const script = makeScript('p-no-sc1');
    const sbMissingSc1: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'p-no-sc1',
      scriptVersion: 1,
      themeId: 'clean-blue',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc1',
          sceneType: 'HookTitle',
          lineIds: ['s1'],
          props: { headline: 'Pha cà phê ngon' },
          assetIds: [],
          transitionIn: 'cut',
          minSec: 2,
        },
        {
          id: 'sc2',
          sceneType: 'ProblemPain',
          lineIds: ['s2'],
          props: { title: 'Quán xa', points: ['Chờ lâu'], productAssetId: 'prod-1', productPlacement: 'backdrop' },
          assetIds: ['prod-1'],
          transitionIn: 'fade',
          minSec: 4,
        },
        {
          id: 'sc3',
          sceneType: 'ProductHero',
          lineIds: ['s3'],
          props: { productName: 'AeroBrew Pro', assetId: 'prod-1' },
          assetIds: ['prod-1'],
          transitionIn: 'slide',
          minSec: 4,
        },
        {
          id: 'sc4',
          sceneType: 'CtaEndcard',
          lineIds: ['s4'],
          props: { cta: 'Đặt hàng hôm nay' },
          assetIds: [],
          transitionIn: 'zoom',
        },
      ],
    };

    const blocked = evaluateStoryboardGuard(sbMissingSc1, script, input);
    const sc1Issue = blocked.find((i) => i.code === 'PRODUCT_COVERAGE' && i.sceneId === 'sc1');
    expect(sc1Issue).toBeDefined();
    expect(sc1Issue?.severity).toBe('blocker');

    // Explicit opt-out reason on scene 1 allows passing when >= 60% coverage & all products used
    const sbOptOut: Storyboard = {
      ...sbMissingSc1,
      scenes: [
        {
          ...sbMissingSc1.scenes[0]!,
          props: { headline: 'Pha cà phê ngon', noProductReason: 'Suspense reveal before product hero' },
        },
        ...sbMissingSc1.scenes.slice(1),
      ],
    };
    const allowed = evaluateStoryboardGuard(sbOptOut, script, input);
    expect(allowed.some((i) => i.code === 'PRODUCT_COVERAGE')).toBe(false);
  });

  it('passes PRODUCT_COVERAGE for a product-first storyboard covering all product images including scene 1 and >= 60% duration', () => {
    const input = makeInput('p-pass', [
      { id: 'prod-1', kind: 'product_image', path: 'assets/p1.png', hasAlpha: true },
      { id: 'prod-2', kind: 'product_image', path: 'assets/p2.jpg' },
    ]);
    const script = makeScript('p-pass');
    const goodSb: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'p-pass',
      scriptVersion: 1,
      themeId: 'clean-blue',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc1',
          sceneType: 'HookTitle',
          lineIds: ['s1'],
          props: { headline: 'Pha cà phê ngon', productAssetId: 'prod-1', productPlacement: 'hero', productFit: 'auto' },
          assetIds: ['prod-1'],
          transitionIn: 'cut',
        },
        {
          id: 'sc2',
          sceneType: 'ProblemPain',
          lineIds: ['s2'],
          props: { title: 'Quán xa', points: ['Mất thời gian'], productAssetId: 'prod-2', productPlacement: 'backdrop' },
          assetIds: ['prod-2'],
          transitionIn: 'fade',
        },
        {
          id: 'sc3',
          sceneType: 'ProductHero',
          lineIds: ['s3'],
          props: { productName: 'AeroBrew Pro', assetId: 'prod-1', productAssetIds: ['prod-1', 'prod-2'], productPlacement: 'hero' },
          assetIds: ['prod-1', 'prod-2'],
          transitionIn: 'slide',
        },
        {
          id: 'sc4',
          sceneType: 'CtaEndcard',
          lineIds: ['s4'],
          props: { cta: 'Đặt hàng hôm nay', productAssetId: 'prod-1', productPlacement: 'side' },
          assetIds: ['prod-1'],
          transitionIn: 'zoom',
        },
      ],
    };

    const issues = evaluateStoryboardGuard(goodSb, script, input);
    expect(issues.some((i) => i.code === 'PRODUCT_COVERAGE')).toBe(false);
    expect(issues.some((i) => i.severity === 'blocker')).toBe(false);
  });

  it('surfaces PRODUCT_COVERAGE from storyboardApprove and includes asset thumbnails in storyboardGet', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const db = openAppDatabase(path.join(TMP_ROOT, 'app.db'));
    try {
      const settingsRepo = new SettingsRepo(db, 'vi');
      settingsRepo.set({ projectsDir: path.join(TMP_ROOT, 'Projects'), reviewStoryboard: true });
      const project = new ProjectsRepo(db).create(
        {
          name: 'Surface Product Coverage',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settingsRepo.get().projectsDir,
      );

      const assetsDir = path.join(project.folder, 'assets');
      mkdirSync(assetsDir, { recursive: true });
      await sharp({
        create: { width: 120, height: 120, channels: 4, background: { r: 40, g: 120, b: 210, alpha: 1 } },
      })
        .png()
        .toFile(path.join(assetsDir, 'prod-1.png'));

      const input = makeInput(project.id, [
        { id: 'prod-1', kind: 'product_image', path: 'assets/prod-1.png', width: 120, height: 120, hasAlpha: true },
      ]);
      new IngestRepo(db).saveProjectInputArtifact({
        artifactId: 'pi-1',
        projectId: project.id,
        projectInput: input,
        inputHash: 'ih-1',
      });

      const script = makeScript(project.id);
      const artifacts = new ArtifactsRepo(db);
      artifacts.saveNext({
        projectId: project.id,
        kind: 'script',
        data: script,
        status: 'approved',
        inputHash: 'sh-1',
      });
      new ApprovalsRepo(db).record({
        projectId: project.id,
        gate: 'script_approval',
        version: 1,
        decision: 'approved',
      });

      const badSb: Storyboard = {
        schemaVersion: SCHEMA_VERSION,
        projectId: project.id,
        scriptVersion: 1,
        themeId: 'clean-blue',
        formats: ['9:16'],
        scenes: [
          { id: 'sc1', sceneType: 'HookTitle', lineIds: ['s1'], props: { headline: 'Cà phê tại nhà' }, assetIds: [], transitionIn: 'cut' },
          { id: 'sc2', sceneType: 'ProblemPain', lineIds: ['s2'], props: { title: 'Quán xa', points: ['Chờ lâu'] }, assetIds: [], transitionIn: 'fade' },
          { id: 'sc3', sceneType: 'ProductHero', lineIds: ['s3'], props: { productName: 'AeroBrew', assetId: 'prod-1' }, assetIds: ['prod-1'], transitionIn: 'slide' },
          { id: 'sc4', sceneType: 'CtaEndcard', lineIds: ['s4'], props: { cta: 'Đặt hàng hôm nay' }, assetIds: [], transitionIn: 'zoom' },
        ],
      };
      artifacts.saveNext({
        projectId: project.id,
        kind: 'storyboard',
        data: badSb,
        status: 'draft',
        inputHash: 'sbh-1',
      });

      const { logger } = createAppLogger(path.join(TMP_ROOT, 'logs'), 'info');
      const orchestrator = new PipelineOrchestrator({ db, skipLlmReview: true, skipRenderExecution: true });
      const handlers = createPhase4Handlers({
        db,
        orchestrator,
        secretStore: new SecretStore(TMP_ROOT, fakeSecretBackend),
        logger,
        getWindow: () => null,
      });

      const getRes = await handlers.storyboardGet({ projectId: project.id });
      expect(getRes.ok).toBe(true);
      if (getRes.ok) {
        expect(getRes.data.assets).toHaveLength(1);
        expect(getRes.data.assets?.[0]?.id).toBe('prod-1');
        expect(getRes.data.assets?.[0]?.dataUrl).toMatch(/^data:image\/png;base64,/);
      }

      const appRes = await handlers.storyboardApprove({ projectId: project.id, version: 1 });
      expect(appRes.ok).toBe(false);
      if (!appRes.ok) {
        expect(appRes.code).toBe('PRODUCT_COVERAGE');
        expect(String(appRes.params?.reason ?? '')).toContain('sc1');
      }
    } finally {
      db.close();
    }
  });

  it('passes productAreaRatio and productImages DOM telemetry from stills into runVisualQa prompt', async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    let capturedPrompt = '';
    const fakeEngine: RenderEngine = {
      id: 'playwright-ffmpeg',
      async prepare() {
        return { ready: true, engineId: 'playwright-ffmpeg', ffmpegPath: 'f', ffprobePath: 'fp', chromiumPath: 'c', fontsReady: true };
      },
      async compose(req) {
        return {
          id: 'c1',
          hash: 'h1',
          format: req.format ?? '9:16',
          dir: req.workDir,
          indexHtmlPath: path.join(req.workDir, 'index.html'),
          audioPath: req.voice.mixedAudioPath,
          durationSec: 12,
          width: 1080,
          height: 1920,
          fps: 30,
        };
      },
      async still(_c, at) {
        return {
          productAreaRatio: at.sceneId === 'sc1' ? 0.32 : 0.45,
          productImages: [
            {
              sceneId: at.sceneId,
              assetId: 'prod-1',
              width: 600,
              height: 800,
              area: 480000,
              areaRatio: at.sceneId === 'sc1' ? 0.32 : 0.45,
              naturalWidth: 1000,
              naturalHeight: 1000,
            },
          ],
        };
      },
      async render(_c, opts) {
        return { path: opts.out, durationMs: 12000, sizeBytes: 100, elapsedMs: 10 };
      },
    };

    const qaRes = await runVisualQa({
      composedProjects: [
        {
          id: 'c1',
          hash: 'h1',
          format: '9:16',
          dir: TMP_ROOT,
          indexHtmlPath: path.join(TMP_ROOT, 'index.html'),
          audioPath: path.join(TMP_ROOT, 'mix.wav'),
          durationSec: 12,
          width: 1080,
          height: 1920,
          fps: 30,
        },
      ],
      storyboard: {
        schemaVersion: SCHEMA_VERSION,
        projectId: 'p-qa',
        scriptVersion: 1,
        themeId: 'clean-blue',
        formats: ['9:16'],
        scenes: [
          { id: 'sc1', sceneType: 'HookTitle', lineIds: ['s1'], props: { headline: 'Test', productAssetId: 'prod-1' }, assetIds: ['prod-1'], transitionIn: 'cut' },
          { id: 'sc2', sceneType: 'ProductHero', lineIds: ['s2'], props: { productName: 'AeroBrew', assetId: 'prod-1' }, assetIds: ['prod-1'], transitionIn: 'fade' },
          { id: 'sc3', sceneType: 'CtaEndcard', lineIds: ['s3'], props: { cta: 'Đặt ngay' }, assetIds: [], transitionIn: 'zoom' },
        ],
      },
      storyboardVersion: 1,
      projectDir: TMP_ROOT,
      engine: fakeEngine,
      forceSupportCheck: true,
      ctx: {
        settings: buildDefaultSettings('vi'),
        signal: new AbortController().signal,
        generateJsonImpl: (async ({ prompt }: { prompt: string }) => {
          capturedPrompt = prompt;
          return {
            schemaVersion: SCHEMA_VERSION,
            target: 'visual',
            targetVersion: 1,
            passed: true,
            scores: {},
            issues: [],
            unresolvedTerms: [],
          };
        }) as never,
      },
    });

    expect(qaRes.skipped).toBe(false);
    expect(qaRes.promptVersion).toBeGreaterThanOrEqual(2);
    expect(qaRes.stillInspections).toHaveLength(3);
    expect(qaRes.stillInspections?.[0]?.productAreaRatio).toBe(0.32);
    expect(capturedPrompt).toContain('productAreaRatio=0.3200');
    expect(capturedPrompt).toContain('PRODUCT_NOT_VISIBLE');
    expect(capturedPrompt).toContain('PRODUCT_LOW_QUALITY');
    expect(capturedPrompt).toContain('<dom_inspection>');
  });

  it('reports exact overflowing scenes and slot fields without false positives on valid boards', () => {
    const cleanBoard: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'p-slot',
      scriptVersion: 1,
      themeId: 'clean-blue',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc1',
          sceneType: 'HookTitle',
          lineIds: ['s1'],
          props: { headline: '2 giờ chiều vẫn uể oải?', kicker: 'Giờ chiều công sở' },
          assetIds: [],
          transitionIn: 'cut',
        },
        {
          id: 'sc2',
          sceneType: 'ProductHero',
          lineIds: ['s2'],
          props: { productName: 'AeroBrew Pro', tagline: 'Máy pha cà phê cầm tay nhỏ gọn' },
          assetIds: [],
          transitionIn: 'fade',
        },
        {
          id: 'sc3',
          sceneType: 'CtaEndcard',
          lineIds: ['s3'],
          props: { cta: 'Đặt ngay hôm nay' },
          assetIds: [],
          transitionIn: 'zoom',
        },
      ],
    };

    expect(getStoryboardOverflows(cleanBoard)).toEqual([]);
    expect(cleanBoard.scenes.some((s) => hasSceneOverflow(s))).toBe(false);

    const overflowBoard: Storyboard = {
      ...cleanBoard,
      scenes: [
        cleanBoard.scenes[0]!,
        {
          id: 'sc2',
          sceneType: 'FeatureTriplet',
          lineIds: ['s2'],
          props: {
            title: 'Điểm nổi bật',
            items: [
              { label: 'Cà phê nóng', detail: 'Pha nhanh tại bàn' },
              {
                label: 'Tên quá dài vượt mức cho phép của label',
                detail: 'Mô tả này cũng quá dài vượt giới hạn bốn mươi ký tự của slot detail',
              },
            ],
          },
          assetIds: [],
          transitionIn: 'fade',
        },
        cleanBoard.scenes[2]!,
      ],
    };

    const scene2Fields = getSceneOverflowFields(overflowBoard.scenes[1]!);
    expect(scene2Fields).toEqual([
      { field: 'label #2', used: 39, max: 24 },
      { field: 'detail #2', used: 67, max: 40 },
    ]);
    const overflows = getStoryboardOverflows(overflowBoard);
    expect(overflows).toHaveLength(1);
    expect(overflows[0]?.sceneIndex).toBe(1);
    expect(formatStoryboardOverflowDetails(overflows)).toBe(
      '#2 (FeatureTriplet): label #2 (39/24), detail #2 (67/40)',
    );
  });
});

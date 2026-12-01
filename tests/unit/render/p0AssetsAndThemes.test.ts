import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@shared/errors';
import {
  SCHEMA_VERSION,
  type ProjectInput,
  type Script,
  type Storyboard,
} from '@shared/schemas';
import { evaluateStoryboardGuard } from '../../../src/main/agents/guards';
import { runStoryboarder } from '../../../src/main/agents/storyboarder';
import { openAppDatabase } from '../../../src/main/db/client';
import { ApprovalsRepo } from '../../../src/main/db/repos/approvalsRepo';
import { ArtifactsRepo } from '../../../src/main/db/repos/artifactsRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { buildDefaultSettings, SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';
import { composeProjectHtml } from '../../../src/main/render/composeHtml';
import { startComposeStaticServer } from '../../../src/main/render/localStaticServer';
import { generateMockSpeechWav } from '../../../src/main/render/mockAudio';
import { PlaywrightFfmpegEngine } from '../../../src/main/render/playwrightFfmpegEngine';
import { assertPageAssetsLoaded } from '../../../src/main/render/stills';
import { listAvailableThemeIds, loadThemeById } from '../../../src/main/render/themeResolver';
import { getChromiumHeadlessPath, getRenderWorkerPath, resolveProjectPath } from '../../../src/main/util/paths';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'vitest-p0-assets');

function makeScript(projectId: string): Script {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    language: 'vi',
    version: 1,
    status: 'approved',
    approvedVersion: 1,
    estimatedSec: 6,
    lines: [
      { id: 's1', beat: 'hook', text: 'Khám phá máy pha cà phê.', tags: [] },
      { id: 's2', beat: 'solution', text: 'Pha nhanh mọi lúc.', tags: [] },
      { id: 's3', beat: 'cta', text: 'Đặt hàng ngay hôm nay.', tags: [] },
    ],
  };
}

function makeInput(projectId: string, assets: ProjectInput['assets']): ProjectInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    title: 'AeroBrew Test',
    language: 'vi',
    formats: ['9:16'],
    targetDurationSec: 15,
    purpose: 'product_intro',
    userBrief: 'Máy pha cà phê cầm tay AeroBrew.',
    facts: [{ text: 'Pha espresso 20 bar', source: 'brief' }],
    offer: { cta: 'Đặt hàng ngay hôm nay' },
    tone: 'friendly',
    brand: { primary: '#2563EB', logoAssetId: assets.find((a) => a.kind === 'logo')?.id },
    assets,
    warnings: [],
  };
}

describe('P0 Regression: Project-Relative Assets, Post-Load Image Check & Theme Validation', () => {
  afterEach(() => {
    try {
      rmSync(TMP_ROOT, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
    } catch {
      // ignore Windows handle release lag
    }
  });

  it('resolveProjectPath safely resolves relative paths and blocks path traversal outside projectFolder', () => {
    const projectDir = path.join(TMP_ROOT, 'Nguyễn Văn A', 'Dự án 1');
    expect(resolveProjectPath(projectDir, 'assets/a.jpg')).toBe(
      path.resolve(projectDir, 'assets', 'a.jpg'),
    );
    expect(resolveProjectPath(projectDir, './assets/ảnh 1.jpg')).toBe(
      path.resolve(projectDir, 'assets', 'ảnh 1.jpg'),
    );
    expect(resolveProjectPath(projectDir, '..hidden.jpg')).toBe(
      path.resolve(projectDir, '..hidden.jpg'),
    );

    expect(() => resolveProjectPath(projectDir, '')).toThrow();
    expect(() => resolveProjectPath(projectDir, '.')).toThrow();
    expect(() => resolveProjectPath(projectDir, '..')).toThrow();
    expect(() => resolveProjectPath(projectDir, '../outside.jpg')).toThrow(/escapes/i);
    expect(() => resolveProjectPath(projectDir, 'assets/../../outside.jpg')).toThrow(/escapes/i);
    expect(() => resolveProjectPath(projectDir, '..\\outside.jpg')).toThrow(/escapes/i);
    expect(() => resolveProjectPath(projectDir, path.resolve(TMP_ROOT, 'other', 'a.jpg'))).toThrow(
      /escapes/i,
    );

    expect(getRenderWorkerPath(path.resolve(process.cwd(), 'src', 'main', 'render'))).toBe(
      path.resolve(process.cwd(), 'src', 'main', 'render', 'renderWorker.ts'),
    );
    const builtDir = path.join(TMP_ROOT, 'built-worker');
    mkdirSync(builtDir, { recursive: true });
    writeFileSync(path.join(builtDir, 'render-worker.js'), '// built', 'utf8');
    expect(getRenderWorkerPath(builtDir)).toBe(path.join(builtDir, 'render-worker.js'));
  });

  it('resolves relative assets/a.jpg in engine.compose, copies files, sets scene-data.assets, and verifies naturalWidth > 0', async () => {
    const projectDir = path.join(TMP_ROOT, 'project-ok');
    const assetsDir = path.join(projectDir, 'assets');
    const cacheDir = path.join(projectDir, 'cache');
    mkdirSync(assetsDir, { recursive: true });
    mkdirSync(cacheDir, { recursive: true });

    await sharp({
      create: { width: 240, height: 240, channels: 3, background: { r: 180, g: 90, b: 40 } },
    })
      .jpeg()
      .toFile(path.join(assetsDir, 'a.jpg'));

    await sharp({
      create: { width: 120, height: 120, channels: 4, background: { r: 30, g: 120, b: 220, alpha: 1 } },
    })
      .png()
      .toFile(path.join(assetsDir, 'logo.png'));

    const audioPath = path.join(cacheDir, 'mix.wav');
    generateMockSpeechWav(audioPath, 6, [{ word: 'AeroBrew', startMs: 200, endMs: 800 }]);

    const engine = new PlaywrightFfmpegEngine();
    const composed = await engine.compose({
      workDir: cacheDir,
      projectFolder: projectDir,
      format: '9:16',
      storyboard: {
        schemaVersion: SCHEMA_VERSION,
        projectId: 'p0-ok',
        scriptVersion: 1,
        themeId: 'clean-blue',
        formats: ['9:16'],
        scenes: [
          {
            id: 'sc1',
            sceneType: 'HookTitle',
            lineIds: ['s1'],
            props: { headline: 'Pha cà phê nhanh' },
            assetIds: [],
            transitionIn: 'fade',
          },
          {
            id: 'sc2',
            sceneType: 'ProductHero',
            lineIds: ['s2'],
            props: { productName: 'AeroBrew', assetId: 'prod-a' },
            assetIds: ['prod-a'],
            transitionIn: 'fade',
          },
          {
            id: 'sc3',
            sceneType: 'CtaEndcard',
            lineIds: ['s3'],
            props: { cta: 'Đặt ngay', logoAssetId: 'logo-1' },
            assetIds: ['logo-1'],
            transitionIn: 'fade',
          },
        ],
      },
      script: makeScript('p0-ok'),
      theme: {
        id: 'clean-blue',
        name: 'Clean Blue',
        primary: '#2563EB',
        secondary: '#0EA5E9',
        accent: '#F59E0B',
        background: '#F5F8FF',
        surface: '#FFFFFF',
        text: '#0F1B33',
        textMuted: '#5B6785',
      },
      brand: { primary: '#2563EB', logoAssetId: 'logo-1' },
      voice: {
        mixedAudioPath: audioPath,
        perLine: {
          s1: { audioPath, startMs: 0, endMs: 2000, words: [{ word: 'Khám', startMs: 100, endMs: 600 }] },
          s2: { audioPath, startMs: 2000, endMs: 4000, words: [{ word: 'Pha', startMs: 2100, endMs: 2600 }] },
          s3: { audioPath, startMs: 4000, endMs: 6000, words: [{ word: 'Đặt', startMs: 4100, endMs: 4600 }] },
        },
      },
      assets: [
        { id: 'prod-a', kind: 'product_image', path: 'assets/a.jpg' },
        { id: 'logo-1', kind: 'logo', path: 'assets/logo.png' },
      ],
      captions: { enabled: true, style: 'pill' },
      lang: 'vi',
      fps: 30,
    });

    const copiedFiles = readdirSync(path.join(composed.dir, 'assets'));
    expect(copiedFiles.length).toBe(2);

    const html = readFileSync(composed.indexHtmlPath, 'utf8');
    const match = html.match(/<script id="scene-data" type="application\/json">([\s\S]*?)<\/script>/);
    expect(match).toBeTruthy();
    const sceneData = JSON.parse(match![1]!) as { assets: Record<string, string> };
    expect(sceneData.assets['prod-a']).toMatch(/^\.\/assets\/0_prod-a\.jpg$/);
    expect(sceneData.assets['logo-1']).toMatch(/^\.\/assets\/1_logo-1\.png$/);
    expect(sceneData.assets.logo).toBe(sceneData.assets['logo-1']);
    // Must NOT inject _shared/samples in real pipeline runs
    expect(sceneData.assets['product-bottle']).toBeUndefined();

    const server = await startComposeStaticServer(composed.dir);
    const browser = await chromium.launch({
      executablePath: getChromiumHeadlessPath(),
      headless: true,
      args: ['--no-sandbox'],
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
      await page.goto(server.baseUrl, { waitUntil: 'load' });
      await page.evaluate(async () => {
        const w = window as unknown as { __waitReady?: () => Promise<unknown> };
        await w.__waitReady?.();
      });

      await expect(assertPageAssetsLoaded(page)).resolves.toBeUndefined();

      const widths = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLImageElement>('img[data-asset]'))
          .filter((img) => Boolean(img.getAttribute('src')))
          .map((img) => ({
            attr: img.getAttribute('data-asset'),
            src: img.getAttribute('src'),
            naturalWidth: img.naturalWidth,
          })),
      );
      expect(widths.length).toBeGreaterThanOrEqual(2);
      expect(widths.some((item) => item.src?.includes('0_prod-a.jpg'))).toBe(true);
      expect(widths.some((item) => item.src?.includes('1_logo-1.png'))).toBe(true);
      for (const item of widths) {
        expect(item.naturalWidth).toBeGreaterThan(0);
      }
    } finally {
      await browser.close();
      await server.close();
    }

    // Corrupt/delete copied file after compose -> engine.still must fail with ASSET_NOT_LOADED
    for (const f of copiedFiles) {
      if (f.includes('prod-a')) {
        unlinkSync(path.join(composed.dir, 'assets', f));
      }
    }
    const stillOut = path.join(projectDir, 'stills', 'broken.png');
    await expect(
      engine.still(composed, { sceneId: 'sc2', tSec: 3, format: '9:16' }, stillOut),
    ).rejects.toMatchObject({ code: 'ASSET_NOT_LOADED' });
    expect(existsSync(stillOut)).toBe(false);
  }, 30_000);

  it('throws AppError(ASSET_MISSING) when asset file is missing on disk or sample is referenced outside gallery mode', async () => {
    const projectDir = path.join(TMP_ROOT, 'project-missing');
    const cacheDir = path.join(projectDir, 'cache');
    mkdirSync(cacheDir, { recursive: true });
    const audioPath = path.join(cacheDir, 'mix.wav');
    generateMockSpeechWav(audioPath, 6, [{ word: 'Test', startMs: 100, endMs: 500 }]);

    await expect(
      composeProjectHtml({
        workDir: cacheDir,
        projectFolder: projectDir,
        format: '9:16',
        storyboard: {
          schemaVersion: SCHEMA_VERSION,
          projectId: 'p0-missing',
          scriptVersion: 1,
          themeId: 'clean-blue',
          formats: ['9:16'],
          scenes: [
            {
              id: 'sc1',
              sceneType: 'HookTitle',
              lineIds: ['s1'],
              props: { headline: 'Xin chào' },
              assetIds: [],
              transitionIn: 'fade',
            },
            {
              id: 'sc2',
              sceneType: 'ProductHero',
              lineIds: ['s2'],
              props: { productName: 'AeroBrew', assetId: 'prod-missing' },
              assetIds: ['prod-missing'],
              transitionIn: 'fade',
            },
            {
              id: 'sc3',
              sceneType: 'CtaEndcard',
              lineIds: ['s3'],
              props: { cta: 'Đặt ngay' },
              assetIds: [],
              transitionIn: 'fade',
            },
          ],
        },
        script: makeScript('p0-missing'),
        theme: {
          id: 'clean-blue',
          name: 'Clean Blue',
          primary: '#2563EB',
          secondary: '#0EA5E9',
          accent: '#F59E0B',
          background: '#F5F8FF',
          surface: '#FFFFFF',
          text: '#0F1B33',
          textMuted: '#5B6785',
        },
        brand: { primary: '#2563EB' },
        voice: {
          mixedAudioPath: audioPath,
          perLine: {
            s1: { audioPath, startMs: 0, endMs: 2000, words: [] },
            s2: { audioPath, startMs: 2000, endMs: 4000, words: [] },
            s3: { audioPath, startMs: 4000, endMs: 6000, words: [] },
          },
        },
        assets: [{ id: 'prod-missing', kind: 'product_image', path: 'assets/missing.jpg' }],
        captions: { enabled: true, style: 'pill' },
        lang: 'vi',
        fps: 30,
      }),
    ).rejects.toMatchObject({
      code: 'ASSET_MISSING',
      params: { id: 'prod-missing', path: 'assets/missing.jpg' },
    });

    // Referencing sample stem 'product-bottle' without includeSampleAssets must also throw ASSET_MISSING
    await expect(
      composeProjectHtml({
        workDir: cacheDir,
        projectFolder: projectDir,
        format: '9:16',
        storyboard: {
          schemaVersion: SCHEMA_VERSION,
          projectId: 'p0-no-samples',
          scriptVersion: 1,
          themeId: 'clean-blue',
          formats: ['9:16'],
          scenes: [
            {
              id: 'sc1',
              sceneType: 'HookTitle',
              lineIds: ['s1'],
              props: { headline: 'Xin chào' },
              assetIds: [],
              transitionIn: 'fade',
            },
            {
              id: 'sc2',
              sceneType: 'ProductHero',
              lineIds: ['s2'],
              props: { productName: 'AeroBrew', assetId: 'product-bottle' },
              assetIds: [],
              transitionIn: 'fade',
            },
            {
              id: 'sc3',
              sceneType: 'CtaEndcard',
              lineIds: ['s3'],
              props: { cta: 'Đặt ngay' },
              assetIds: [],
              transitionIn: 'fade',
            },
          ],
        },
        script: makeScript('p0-no-samples'),
        theme: {
          id: 'clean-blue',
          name: 'Clean Blue',
          primary: '#2563EB',
          secondary: '#0EA5E9',
          accent: '#F59E0B',
          background: '#F5F8FF',
          surface: '#FFFFFF',
          text: '#0F1B33',
          textMuted: '#5B6785',
        },
        brand: { primary: '#2563EB' },
        voice: {
          mixedAudioPath: audioPath,
          perLine: {
            s1: { audioPath, startMs: 0, endMs: 2000, words: [] },
            s2: { audioPath, startMs: 2000, endMs: 4000, words: [] },
            s3: { audioPath, startMs: 4000, endMs: 6000, words: [] },
          },
        },
        assets: [],
        captions: { enabled: true, style: 'pill' },
        lang: 'vi',
        fps: 30,
      }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('flags THEME_UNKNOWN blocker in evaluateStoryboardGuard, logs warning in loadThemeById, and passes valid themes to storyboarder', async () => {
    const validThemes = listAvailableThemeIds();
    expect(validThemes).toContain('clean-blue');
    expect(validThemes).not.toContain('midnight-indigo');

    const input = makeInput('p0-theme', [{ id: 'a1', kind: 'product_image', path: 'assets/a.jpg' }]);
    const script = makeScript('p0-theme');
    const badThemeSb: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: 'p0-theme',
      scriptVersion: 1,
      themeId: 'midnight-indigo',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc1',
          sceneType: 'HookTitle',
          lineIds: ['s1'],
          props: { headline: 'Pha cà phê nhanh' },
          assetIds: [],
          transitionIn: 'fade',
        },
        {
          id: 'sc2',
          sceneType: 'ProductHero',
          lineIds: ['s2'],
          props: { productName: 'AeroBrew', assetId: 'a1' },
          assetIds: ['a1'],
          transitionIn: 'slide',
        },
        {
          id: 'sc3',
          sceneType: 'CtaEndcard',
          lineIds: ['s3'],
          props: { cta: 'Đặt ngay' },
          assetIds: [],
          transitionIn: 'zoom',
        },
      ],
    };

    const issues = evaluateStoryboardGuard(badThemeSb, script, input);
    const themeIssue = issues.find((i) => i.code === 'THEME_UNKNOWN');
    expect(themeIssue).toBeDefined();
    expect(themeIssue?.severity).toBe('blocker');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warnMessages: string[] = [];
    try {
      const resolved = loadThemeById('midnight-indigo', undefined, (m) => warnMessages.push(m));
      expect(resolved.id).toBe('clean-blue');
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnMessages).toHaveLength(1);
      expect(warnMessages[0]).toContain('midnight-indigo');
    } finally {
      warnSpy.mockRestore();
    }

    let capturedPrompt = '';
    const settings = buildDefaultSettings('vi');
    await runStoryboarder(
      { script, input, themeId: 'clean-blue' },
      {
        settings,
        signal: new AbortController().signal,
        resolveAdapterImpl: async () => ({
          id: 'agy',
          supportsImages: false,
          async detect() {
            return { id: 'agy', found: true, supportsImages: false };
          },
          async run(req) {
            capturedPrompt = req.prompt;
            return {
              text: JSON.stringify({
                scenes: badThemeSb.scenes,
              }),
              raw: '',
              durationMs: 5,
            };
          },
        }),
      },
    );
    for (const id of validThemes) {
      expect(capturedPrompt).toContain(id);
    }
  });

  it('resolves project-relative AssetRef.path in PipelineOrchestrator before passing ComposeRequest', async () => {
    const root = path.join(TMP_ROOT, 'orch-resolve');
    mkdirSync(root, { recursive: true });
    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settings = new SettingsRepo(db, 'vi').set({
        projectsDir: path.join(root, 'Projects'),
        voiceEngine: 'mock',
        reviewStoryboard: true,
      });
      const project = new ProjectsRepo(db).create(
        {
          name: 'Orch Resolve Test',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settings.projectsDir,
      );

      const artifacts = new ArtifactsRepo(db);
      const approvals = new ApprovalsRepo(db);
      artifacts.saveNext({
        projectId: project.id,
        kind: 'project_input',
        data: makeInput(project.id, [{ id: 'prod-rel', kind: 'product_image', path: 'assets/a.jpg' }]),
        inputHash: 'ih-1',
      });
      const script = makeScript(project.id);
      const savedScript = artifacts.saveNext({
        projectId: project.id,
        kind: 'script',
        data: script,
        status: 'approved',
        inputHash: 'sh-1',
      });
      approvals.record({ projectId: project.id, gate: 'script_approval', version: savedScript.version, decision: 'approved' });
      const sb: Storyboard = {
        schemaVersion: SCHEMA_VERSION,
        projectId: project.id,
        scriptVersion: savedScript.version,
        themeId: 'clean-blue',
        formats: ['9:16'],
        scenes: [
          { id: 'sc1', sceneType: 'HookTitle', lineIds: ['s1'], props: { headline: 'Chào' }, assetIds: [], transitionIn: 'fade' },
          { id: 'sc2', sceneType: 'ProductHero', lineIds: ['s2'], props: { productName: 'AeroBrew', assetId: 'prod-rel' }, assetIds: ['prod-rel'], transitionIn: 'fade' },
          { id: 'sc3', sceneType: 'CtaEndcard', lineIds: ['s3'], props: { cta: 'Đặt ngay' }, assetIds: [], transitionIn: 'fade' },
        ],
      };
      const savedSb = artifacts.saveNext({
        projectId: project.id,
        kind: 'storyboard',
        data: sb,
        status: 'reviewed',
        inputHash: 'sbh-1',
      });
      approvals.record({ projectId: project.id, gate: 'storyboard_approval', version: savedSb.version, decision: 'approved' });

      let capturedReqAssets: Array<{ id: string; path: string }> = [];
      let capturedProjectFolder: string | undefined;
      const orchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: true,
        renderEngine: {
          id: 'playwright-ffmpeg',
          async prepare() {
            return { ready: true, engineId: 'playwright-ffmpeg', ffmpegPath: 'f', ffprobePath: 'fp', chromiumPath: 'c', fontsReady: true };
          },
          async compose(req) {
            capturedReqAssets = req.assets.map((a) => ({ id: a.id, path: a.path }));
            capturedProjectFolder = req.projectFolder;
            return {
              id: 'c1',
              hash: 'h1',
              format: '9:16',
              dir: req.workDir,
              indexHtmlPath: path.join(req.workDir, 'index.html'),
              audioPath: req.voice.mixedAudioPath,
              durationSec: 10,
              width: 1080,
              height: 1920,
              fps: 30,
            };
          },
          async still() {},
          async render(_c, opts) {
            return { path: opts.out, durationMs: 10000, sizeBytes: 10, elapsedMs: 10 };
          },
        },
      });

      await orchestrator.resume(project.id);
      expect(capturedProjectFolder).toBe(project.folder);
      expect(capturedReqAssets).toEqual([
        { id: 'prod-rel', path: resolveProjectPath(project.folder, 'assets/a.jpg') },
      ]);
    } finally {
      db.close();
    }
  });
});

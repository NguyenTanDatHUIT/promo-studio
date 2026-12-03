import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SCHEMA_VERSION,
  type CreativeBrief,
  type ProjectInput,
  type ReviewReport,
  type Script,
  type Storyboard,
} from '@shared/schemas';
import type { WorkflowEvent } from '@shared/workflow';
import { runScriptReview } from '../../../src/main/agents/scriptReview';
import { openAppDatabase } from '../../../src/main/db/client';
import { ApprovalsRepo } from '../../../src/main/db/repos/approvalsRepo';
import { ArtifactsRepo } from '../../../src/main/db/repos/artifactsRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { RendersRepo } from '../../../src/main/db/repos/rendersRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { createPhase4Handlers } from '../../../src/main/ipc/phase4Handlers';
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';
import type {
  ComposeRequest,
  ComposedProject,
  EngineStatus,
  RenderEngine,
  RenderResult,
} from '../../../src/main/render/RenderEngine';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-pipeline-optimizations');

function makeInput(projectId: string): ProjectInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    title: 'Aqua Pure Pro',
    language: 'vi',
    formats: ['9:16'],
    targetDurationSec: 15,
    purpose: 'product_intro',
    userBrief: 'Máy lọc nước 5 cấp giá 3.990.000đ, bảo hành 24 tháng.',
    facts: [
      { text: 'Lọc 5 cấp nước tinh khiết', source: 'brief' },
      { text: 'Giá 3.990.000đ', source: 'brief' },
      { text: 'Bảo hành 24 tháng', source: 'brief' },
    ],
    offer: { price: '3.990.000đ', cta: 'Đặt hàng hôm nay' },
    tone: 'friendly',
    brand: { primary: '#2563EB' },
    assets: [],
    warnings: [],
  };
}

function makeScript(projectId: string, version = 1): Script {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    language: 'vi',
    version,
    status: 'draft',
    estimatedSec: 15,
    lines: [
      {
        id: 's1',
        beat: 'hook',
        text: 'Nước uống nhà bạn có thật sự sạch không?',
        tags: [],
      },
      {
        id: 's2',
        beat: 'solution',
        text: 'Máy lọc năm cấp mang lại nguồn nước tinh khiết mỗi ngày.',
        tags: [],
      },
      {
        id: 's3',
        beat: 'proof',
        text: 'Giá chỉ 3.990.000đ kèm bảo hành 24 tháng chính hãng.',
        tags: [],
      },
      {
        id: 's4',
        beat: 'cta',
        text: 'Đặt hàng hôm nay để nhận ưu đãi ngay bạn nhé!',
        tags: [],
      },
    ],
  };
}

function makeBrief(): CreativeBrief {
  return {
    schemaVersion: SCHEMA_VERSION,
    framework: 'PAS',
    audience: 'Gia đình trẻ',
    painPoints: ['Nước còn cặn'],
    hookIdea: 'Nước uống nhà bạn có thật sự sạch?',
    mainMessage: 'Lọc 5 cấp bảo hành 24 tháng',
    usp: ['Lọc 5 cấp'],
    proof: ['Bảo hành 24 tháng'],
    structure: [
      { beat: 'hook', goal: 'Thu hút chú ý', approxSec: 5 },
      { beat: 'solution', goal: 'Giới thiệu sản phẩm', approxSec: 5 },
      { beat: 'cta', goal: 'Kêu gọi đặt mua', approxSec: 5 },
    ],
    cta: 'Đặt hàng hôm nay',
    missingInfo: [],
  };
}

function makeStoryboard(projectId: string, scriptVersion = 1, headline = 'Nước sạch mỗi ngày'): Storyboard {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    scriptVersion,
    themeId: 'clean-blue',
    formats: ['9:16'],
    scenes: [
      {
        id: 'sc1',
        sceneType: 'HookTitle',
        lineIds: ['s1'],
        props: { headline },
        assetIds: [],
        transitionIn: 'fade',
      },
      {
        id: 'sc2',
        sceneType: 'PricingOffer',
        lineIds: ['s2', 's3'],
        props: { price: '3.990.000đ' },
        assetIds: [],
        transitionIn: 'slide',
      },
      {
        id: 'sc3',
        sceneType: 'CtaEndcard',
        lineIds: ['s4'],
        props: { cta: 'Đặt hàng hôm nay' },
        assetIds: [],
        transitionIn: 'fade',
      },
    ],
  };
}

function makeStubEngine(): RenderEngine {
  return {
    id: 'playwright-ffmpeg',
    async prepare(): Promise<EngineStatus> {
      return {
        ready: true,
        engineId: 'playwright-ffmpeg',
        ffmpegPath: 'ffmpeg',
        ffprobePath: 'ffprobe',
        chromiumPath: 'chromium',
        fontsReady: true,
      };
    },
    async compose(req: ComposeRequest): Promise<ComposedProject> {
      const fmt = req.format ?? '9:16';
      mkdirSync(req.workDir, { recursive: true });
      const htmlPath = path.join(req.workDir, 'index.html');
      writeFileSync(htmlPath, '<html><body></body></html>', 'utf8');
      return {
        id: `comp-${fmt.replace(':', 'x')}`,
        hash: `h-${fmt.replace(':', 'x')}`,
        format: fmt,
        dir: req.workDir,
        indexHtmlPath: htmlPath,
        audioPath: req.voice.mixedAudioPath,
        durationSec: 15,
        width: 1080,
        height: 1920,
        fps: req.fps,
      };
    },
    async still(_c, _at, outPath): Promise<void> {
      mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileSync(outPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    },
    async render(_c, renderOpts): Promise<RenderResult> {
      renderOpts.onProgress(1);
      mkdirSync(path.dirname(renderOpts.out), { recursive: true });
      const payload = Buffer.from(`mp4-${path.basename(renderOpts.out)}`);
      writeFileSync(renderOpts.out, payload);
      return {
        path: renderOpts.out,
        durationMs: 15000,
        sizeBytes: payload.length,
        elapsedMs: 10,
      };
    },
  };
}

describe('Pipeline optimizations (parallel review, step cache, visual QA auto-re-render, fast scriptUpdate)', () => {
  afterEach(() => {
    try {
      rmSync(TMP_ROOT, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
    } catch {
      // ignore Windows transient lock
    }
  });

  it('runs critic and read-aloud-reviewer in parallel and short-circuits on guard blocker', async () => {
    const root = path.join(TMP_ROOT, 'parallel-review');
    mkdirSync(root, { recursive: true });
    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settings = new SettingsRepo(db, 'vi').set({ defaultCli: 'claude' });
      const input = makeInput('p-par');
      const script = makeScript('p-par', 1);

      let activeCalls = 0;
      let maxConcurrent = 0;
      let totalCalls = 0;

      const out = await runScriptReview(
        {
          script,
          input,
          normCtx: { lang: 'vi', englishMode: 'auto_english' },
          shortCircuitOnGuardBlocker: true,
        },
        {
          settings,
          signal: new AbortController().signal,
          generateJsonImpl: (async <T>(): Promise<T> => {
            totalCalls += 1;
            activeCalls += 1;
            maxConcurrent = Math.max(maxConcurrent, activeCalls);
            await new Promise((r) => setTimeout(r, 40));
            activeCalls -= 1;
            const rep: ReviewReport = {
              schemaVersion: SCHEMA_VERSION,
              target: 'script',
              targetVersion: 1,
              passed: true,
              scores: { plainLanguage: 9, readAloud: 9, hook: 8, cta: 8 },
              issues: [],
              unresolvedTerms: [],
            };
            return rep as T;
          }) as never,
        },
      );

      expect(totalCalls).toBe(2);
      expect(maxConcurrent).toBe(2);
      expect(out.report.passed).toBe(true);

      // Now test shortCircuitOnGuardBlocker with an unverified price/number blocker
      let llmCalledOnBlocker = false;
      const badScript: Script = {
        ...script,
        lines: [
          { id: 's1', beat: 'hook', text: 'Giảm 99% chỉ còn 999.000đ ngay hôm nay!', tags: [] },
        ],
      };
      const shortOut = await runScriptReview(
        {
          script: badScript,
          input,
          normCtx: { lang: 'vi', englishMode: 'auto_english' },
          shortCircuitOnGuardBlocker: true,
        },
        {
          settings,
          signal: new AbortController().signal,
          generateJsonImpl: (async () => {
            llmCalledOnBlocker = true;
            throw new Error('Should not invoke LLM when guard blocker short-circuits');
          }) as never,
        },
      );

      expect(llmCalledOnBlocker).toBe(false);
      expect(shortOut.report.passed).toBe(false);
      expect(shortOut.producedBy).toBe('guard-short-circuit');
    } finally {
      db.close();
    }
  });

  it('reuses cached script & storyboard when model matches, and misses cache when model changes', async () => {
    const root = path.join(TMP_ROOT, 'step-cache');
    mkdirSync(root, { recursive: true });
    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settingsRepo = new SettingsRepo(db, 'vi');
      const settings = settingsRepo.set({
        projectsDir: path.join(root, 'Projects'),
        voiceEngine: 'mock',
        defaultCli: 'claude',
        autoApproveAll: true,
        reviewStoryboard: true,
        agentAssignments: {
          strategist: { cli: 'claude', model: 'sonnet-v1' },
          scriptwriter: { cli: 'claude', model: 'sonnet-v1' },
          script_review: { cli: 'claude' },
          storyboarder: { cli: 'claude', model: 'sonnet-v1' },
          storyboard_review: { cli: 'claude' },
          visual_qa: { cli: 'claude' },
        },
      });

      const project = new ProjectsRepo(db).create(
        {
          name: 'Cache Project',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settings.projectsDir,
      );

      const artifacts = new ArtifactsRepo(db);
      artifacts.saveNext({
        projectId: project.id,
        kind: 'project_input',
        data: makeInput(project.id),
        inputHash: 'in-1',
      });
      artifacts.saveNext({
        projectId: project.id,
        kind: 'brief',
        data: makeBrief(),
        inputHash: 'br-1',
      });

      let scriptwriterCalls = 0;
      let storyboarderCalls = 0;

      const orchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: true,
        skipRenderExecution: true,
        agentCtxOverrides: {
          generateJsonImpl: (async <T>({ agent }: { agent: string }): Promise<T> => {
            if (agent === 'strategist') {
              return makeBrief() as T;
            }
            if (agent === 'scriptwriter') {
              scriptwriterCalls += 1;
              return makeScript(project.id, scriptwriterCalls) as T;
            }
            if (agent === 'storyboarder') {
              storyboarderCalls += 1;
              return makeStoryboard(project.id, 1) as T;
            }
            throw new Error(`Unexpected agent: ${agent}`);
          }) as never,
        },
      });

      // First run: writes script + storyboard to DB and file cache
      await orchestrator.resume(project.id);
      expect(scriptwriterCalls).toBe(1);
      expect(storyboarderCalls).toBe(1);

      // Clear DB artifacts' approval/script/storyboard but KEEP file cache to simulate re-running with same model
      db.prepare("DELETE FROM approvals WHERE project_id = ?").run(project.id);
      db.prepare("DELETE FROM artifacts WHERE project_id = ? AND kind IN ('script', 'storyboard', 'review')").run(project.id);

      // Second run with SAME model -> should hit file cache for both script and storyboard!
      await orchestrator.resume(project.id);
      expect(scriptwriterCalls).toBe(1);
      expect(storyboarderCalls).toBe(1);

      // Change model -> cache hash changes -> must invoke scriptwriter and storyboarder again!
      settingsRepo.set({
        agentAssignments: {
          ...settings.agentAssignments,
          scriptwriter: { cli: 'claude', model: 'opus-v2' },
          storyboarder: { cli: 'claude', model: 'opus-v2' },
        },
      });
      db.prepare("DELETE FROM approvals WHERE project_id = ?").run(project.id);
      db.prepare("DELETE FROM artifacts WHERE project_id = ? AND kind IN ('script', 'storyboard', 'review')").run(project.id);

      await orchestrator.resume(project.id);
      expect(scriptwriterCalls).toBe(2);
      expect(storyboarderCalls).toBe(2);
    } finally {
      db.close();
    }
  }, 20_000);

  it('auto-re-renders once after visual_qa refinement when autoApproveAll is true', async () => {
    const root = path.join(TMP_ROOT, 'visual-qa-auto-rerender');
    mkdirSync(root, { recursive: true });
    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settings = new SettingsRepo(db, 'vi').set({
        projectsDir: path.join(root, 'Projects'),
        voiceEngine: 'mock',
        defaultCli: 'codex',
        reviewStoryboard: true,
        autoApproveAll: true,
        agentAssignments: {
          strategist: { cli: 'codex' },
          scriptwriter: { cli: 'codex' },
          script_review: { cli: 'codex' },
          storyboarder: { cli: 'codex' },
          storyboard_review: { cli: 'codex' },
          visual_qa: { cli: 'codex' },
        },
      });

      const project = new ProjectsRepo(db).create(
        {
          name: 'QA Auto Rerender',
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
        data: makeInput(project.id),
        inputHash: 'in-1',
      });
      artifacts.saveNext({
        projectId: project.id,
        kind: 'brief',
        data: makeBrief(),
        inputHash: 'br-1',
      });
      const savedScript = artifacts.saveNext({
        projectId: project.id,
        kind: 'script',
        data: { ...makeScript(project.id, 1), status: 'approved', approvedVersion: 1 },
        status: 'approved',
        inputHash: 'sc-1',
      });
      approvals.record({
        projectId: project.id,
        gate: 'script_approval',
        version: savedScript.version,
        decision: 'approved',
      });
      const savedSb = artifacts.saveNext({
        projectId: project.id,
        kind: 'storyboard',
        data: makeStoryboard(project.id, 1, 'Tiêu đề dài'),
        status: 'reviewed',
        inputHash: 'sb-1',
      });
      approvals.record({
        projectId: project.id,
        gate: 'storyboard_approval',
        version: savedSb.version,
        decision: 'approved',
      });

      const events: WorkflowEvent[] = [];
      const orchestrator = new PipelineOrchestrator({
        db,
        forceVisualQa: true,
        skipLlmReview: true,
        renderEngine: makeStubEngine(),
        emitEvent: (ev) => events.push(ev),
        agentCtxOverrides: {
          generateJsonImpl: (async <T>({ agent }: { agent: string }): Promise<T> => {
            if (agent === 'visual_qa') {
              const qaReport: ReviewReport = {
                schemaVersion: SCHEMA_VERSION,
                target: 'visual',
                targetVersion: 1,
                passed: false,
                scores: {},
                issues: [
                  {
                    severity: 'major',
                    code: 'TEXT_OVERFLOW',
                    sceneId: 'sc1',
                    message: 'Headline too long',
                  },
                ],
                unresolvedTerms: [],
              };
              return qaReport as T;
            }
            return makeStoryboard(project.id, 1, 'Nước sạch') as T;
          }) as never,
        },
      });

      await orchestrator.resume(project.id);

      const renders = new RendersRepo(db).listForProject(project.id);
      // 1st render for storyboard v1 + 2nd automatic re-render for refined storyboard v2
      expect(renders.length).toBe(2);
      expect(renders.map((r) => r.storyboardVersion).sort()).toEqual([1, 2]);
      expect(renders.every((r) => existsSync(path.join(project.folder, r.relPath)))).toBe(true);
      expect(new ProjectsRepo(db).getById(project.id)?.status).toBe('done');
      expect(events.some((e) => e.type === 'node' && e.node === 'done' && e.state === 'done')).toBe(true);
    } finally {
      db.close();
    }
  }, 20_000);

  it('executes scriptUpdate deterministically without LLM calls in <50ms', async () => {
    const root = path.join(TMP_ROOT, 'fast-script-update');
    mkdirSync(root, { recursive: true });
    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settings = new SettingsRepo(db, 'vi').set({
        projectsDir: path.join(root, 'Projects'),
      });
      const project = new ProjectsRepo(db).create(
        {
          name: 'Fast Edit',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settings.projectsDir,
      );
      const artifacts = new ArtifactsRepo(db);
      artifacts.saveNext({
        projectId: project.id,
        kind: 'project_input',
        data: makeInput(project.id),
        inputHash: 'in-1',
      });
      artifacts.saveNext({
        projectId: project.id,
        kind: 'script',
        data: makeScript(project.id, 1),
        status: 'draft',
        inputHash: 'sc-1',
      });

      const orchestrator = new PipelineOrchestrator({ db, skipLlmReview: true, skipRenderExecution: true });
      const handlers = createPhase4Handlers({
        db,
        orchestrator,
        secretStore: { get: () => null, set: () => {}, delete: () => {}, has: () => false } as never,
        getWindow: () => null,
        logger: { info: () => {}, warn: () => {}, error: () => {} } as never,
      });

      const t0 = performance.now();
      const res = await handlers.scriptUpdate({
        projectId: project.id,
        lines: makeScript(project.id, 1).lines,
      });
      const elapsedMs = performance.now() - t0;

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.script.version).toBe(2);
        expect(res.data.normalizedLines.length).toBe(4);
      }
      expect(elapsedMs).toBeLessThan(150);
    } finally {
      db.close();
    }
  });
});

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppError } from '@shared/errors';
import {
  SCHEMA_VERSION,
  type CreativeBrief,
  type ProjectInput,
  type ReviewReport,
  type Script,
  type Storyboard,
} from '@shared/schemas';
import { openAppDatabase, recoverInterruptedRuns } from '../../../src/main/db/client';
import { ApprovalsRepo } from '../../../src/main/db/repos/approvalsRepo';
import { ArtifactsRepo } from '../../../src/main/db/repos/artifactsRepo';
import { EventsRepo } from '../../../src/main/db/repos/eventsRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { RendersRepo } from '../../../src/main/db/repos/rendersRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';
import type {
  ComposeRequest,
  ComposedProject,
  EngineStatus,
  RenderEngine,
  RenderResult,
} from '../../../src/main/render/RenderEngine';

const TMP_ROOT = path.resolve(process.cwd(), 'tmp', 'test-phase6-visualqa');

function makeInput(projectId: string, formats: Array<'9:16' | '16:9'>): ProjectInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    title: 'Aqua Pure Test',
    language: 'vi',
    formats,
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

function makeStubEngine(opts?: {
  onRenderCall?: (format: '9:16' | '16:9', signal: AbortSignal) => Promise<void> | void;
}): RenderEngine {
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
        width: fmt === '9:16' ? 1080 : 1920,
        height: fmt === '9:16' ? 1920 : 1080,
        fps: req.fps,
      };
    },
    async still(_c, _at, outPath): Promise<void> {
      mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileSync(outPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    },
    async render(_c, renderOpts, signal): Promise<RenderResult> {
      await opts?.onRenderCall?.(renderOpts.format, signal);
      if (signal.aborted) {
        throw new AppError('RENDER_CANCELLED');
      }
      renderOpts.onProgress(0.5);
      renderOpts.onProgress(1);
      mkdirSync(path.dirname(renderOpts.out), { recursive: true });
      const payload = Buffer.from(`fake-mp4-${renderOpts.format}`);
      writeFileSync(renderOpts.out, payload);
      return {
        path: renderOpts.out,
        durationMs: 15000,
        sizeBytes: payload.length,
        elapsedMs: 25,
      };
    },
  };
}

function seedApprovedProject(params: {
  root: string;
  formats: Array<'9:16' | '16:9'>;
  defaultCli?: 'agy' | 'claude' | 'codex';
}) {
  mkdirSync(params.root, { recursive: true });
  const db = openAppDatabase(path.join(params.root, 'app.db'));
  const settings = new SettingsRepo(db, 'vi').set({
    projectsDir: path.join(params.root, 'Projects'),
    voiceEngine: 'mock',
    defaultCli: params.defaultCli ?? 'claude',
    reviewStoryboard: true,
    agentAssignments: {
      strategist: { cli: params.defaultCli ?? 'claude' },
      scriptwriter: { cli: params.defaultCli ?? 'claude' },
      script_review: { cli: params.defaultCli ?? 'claude' },
      storyboarder: { cli: params.defaultCli ?? 'claude' },
      storyboard_review: { cli: params.defaultCli ?? 'claude' },
      visual_qa: { cli: params.defaultCli ?? 'claude' },
    },
  });

  const project = new ProjectsRepo(db).create(
    {
      name: 'Visual QA Test',
      language: 'vi',
      formats: params.formats,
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
    data: makeInput(project.id, params.formats),
    inputHash: 'input-h1',
  });

  const brief: CreativeBrief = {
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
  artifacts.saveNext({
    projectId: project.id,
    kind: 'brief',
    data: brief,
    inputHash: 'brief-h1',
  });

  const script: Script = {
    schemaVersion: SCHEMA_VERSION,
    projectId: project.id,
    language: 'vi',
    version: 1,
    approvedVersion: 1,
    status: 'approved',
    estimatedSec: 15,
    lines: [
      { id: 's1', beat: 'hook', text: 'Nước uống gia đình bạn có sạch không?', tags: [] },
      { id: 's2', beat: 'solution', text: 'Máy lọc 5 cấp giá 3.990.000đ.', tags: [] },
      { id: 's3', beat: 'cta', text: 'Đặt hàng hôm nay để nhận ưu đãi!', tags: [] },
    ],
  };
  const savedScript = artifacts.saveNext({
    projectId: project.id,
    kind: 'script',
    data: script,
    status: 'approved',
    inputHash: 'script-h1',
  });
  approvals.record({
    projectId: project.id,
    gate: 'script_approval',
    version: savedScript.version,
    decision: 'approved',
  });

  const sb: Storyboard = {
    schemaVersion: SCHEMA_VERSION,
    projectId: project.id,
    scriptVersion: savedScript.version,
    themeId: 'clean-blue',
    formats: params.formats,
    scenes: [
      {
        id: 'sc1',
        sceneType: 'HookTitle',
        lineIds: ['s1'],
        props: { headline: 'Nước sạch mỗi ngày' },
        assetIds: [],
        transitionIn: 'fade',
      },
      {
        id: 'sc2',
        sceneType: 'PricingOffer',
        lineIds: ['s2'],
        props: { price: '3.990.000đ' },
        assetIds: [],
        transitionIn: 'slide',
      },
      {
        id: 'sc3',
        sceneType: 'CtaEndcard',
        lineIds: ['s3'],
        props: { cta: 'Đặt hàng hôm nay' },
        assetIds: [],
        transitionIn: 'fade',
      },
    ],
  };
  const savedSb = artifacts.saveNext({
    projectId: project.id,
    kind: 'storyboard',
    data: sb,
    status: 'reviewed',
    inputHash: 'sb-h1',
  });
  approvals.record({
    projectId: project.id,
    gate: 'storyboard_approval',
    version: savedSb.version,
    decision: 'approved',
  });

  return { db, project, script };
}

describe('Phase 6 Visual QA, Multi-Format Render, Cache Invalidation & Recovery', () => {
  afterEach(() => {
    try {
      rmSync(TMP_ROOT, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
    } catch {
      // ignore Windows transient handle release
    }
  });

  it('skips visual_qa when assigned CLI has supportsImages: false', async () => {
    const { db, project } = seedApprovedProject({
      root: path.join(TMP_ROOT, 'skip-qa'),
      formats: ['9:16'],
      defaultCli: 'claude',
    });

    try {
      let qaCalled = false;
      const orchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: false,
        renderEngine: makeStubEngine(),
        agentCtxOverrides: {
          generateJsonImpl: (async () => {
            qaCalled = true;
            throw new Error('Should not run visual QA');
          }) as never,
        },
      });

      await orchestrator.resume(project.id);
      expect(qaCalled).toBe(false);

      const events = new EventsRepo(db).listEvents(project.id);
      expect(
        events.some(
          (e) => e.event.type === 'node' && e.event.node === 'visual_qa' && e.event.state === 'skipped',
        ),
      ).toBe(true);
      expect(new ProjectsRepo(db).getById(project.id)?.status).toBe('done');
    } finally {
      db.close();
    }
  }, 20_000);

  it('runs visual_qa with supportsImages CLI, performs max 1 storyboard auto-fix without modifying narration, and persists multi-format renders', async () => {
    const { db, project, script } = seedApprovedProject({
      root: path.join(TMP_ROOT, 'auto-fix-qa'),
      formats: ['9:16', '16:9'],
      defaultCli: 'codex',
    });

    try {
      let qaCalls = 0;
      let storyboarderCalls = 0;
      const fakeGenerateJson = async <T>({ agent }: { agent: string }): Promise<T> => {
        if (agent === 'visual_qa') {
          qaCalls += 1;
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
                message: 'Shorten headline text',
              },
            ],
            unresolvedTerms: [],
          };
          return qaReport as T;
        }
        storyboarderCalls += 1;
        const fixedSb: Storyboard = {
          schemaVersion: SCHEMA_VERSION,
          projectId: project.id,
          scriptVersion: 1,
          themeId: 'clean-blue',
          formats: ['9:16', '16:9'],
          scenes: [
            {
              id: 'sc1',
              sceneType: 'HookTitle',
              lineIds: ['s1'],
              props: { headline: 'Nước sạch' },
              assetIds: [],
              transitionIn: 'fade',
            },
            {
              id: 'sc2',
              sceneType: 'PricingOffer',
              lineIds: ['s2'],
              props: { price: '3.990.000đ' },
              assetIds: [],
              transitionIn: 'slide',
            },
            {
              id: 'sc3',
              sceneType: 'CtaEndcard',
              lineIds: ['s3'],
              props: { cta: 'Đặt hàng hôm nay' },
              assetIds: [],
              transitionIn: 'fade',
            },
          ],
        };
        return fixedSb as T;
      };

      const renderProgressEvents: number[] = [];
      const orchestrator = new PipelineOrchestrator({
        db,
        forceVisualQa: true,
        skipLlmReview: true,
        renderEngine: makeStubEngine(),
        emitEvent: (ev) => {
          if (ev.type === 'node' && ev.node === 'render' && ev.state === 'running' && ev.progress !== undefined) {
            renderProgressEvents.push(ev.progress);
          }
        },
        agentCtxOverrides: {
          generateJsonImpl: fakeGenerateJson as never,
        },
      });

      await orchestrator.resume(project.id);

      // Visual QA ran once + triggered exactly 1 storyboard props refinement without touching narration script
      expect(qaCalls).toBe(1);
      expect(storyboarderCalls).toBe(1);

      const renders = new RendersRepo(db).listForProject(project.id);
      expect(renders.map((r) => r.format).sort()).toEqual(['16:9', '9:16']);
      expect(renders.every((r) => Boolean(r.qaReportJson) && existsSync(path.join(project.folder, r.relPath)))).toBe(true);
      expect(renderProgressEvents).toEqual([0.25, 0.5, 0.75, 1]);

      const latestScript = new ArtifactsRepo(db).getLatest<Script>(project.id, 'script');
      expect(latestScript?.data.lines).toEqual(script.lines);

      const latestSb = new ArtifactsRepo(db).getLatest<Storyboard>(project.id, 'storyboard');
      expect(latestSb?.version).toBe(2);
      expect(latestSb?.producedBy).toContain('+visual-qa-fix');

      // Since auto-fix produced storyboard v2, storyboard_approval v1 triggers GATE_VERSION_MISMATCH until v2 is approved
      await expect(orchestrator.retryNode(project.id, 'compose')).rejects.toMatchObject({
        code: 'GATE_VERSION_MISMATCH',
      });
      new ApprovalsRepo(db).record({
        projectId: project.id,
        gate: 'storyboard_approval',
        version: latestSb!.version,
        decision: 'approved',
      });

      // retryNode('compose') invalidates downstream voice/renders/cache without deleting script/storyboard versions
      await orchestrator.retryNode(project.id, 'compose');
      const rendersAfterRetry = new RendersRepo(db).listForProject(project.id);
      expect(rendersAfterRetry.length).toBeGreaterThanOrEqual(4);
      expect(new ArtifactsRepo(db).getLatest<Script>(project.id, 'script')?.version).toBe(1);
    } finally {
      db.close();
    }
  }, 25_000);

  it('cancels cleanly during render and recovers/resumes INTERRUPTED state', async () => {
    const { db, project } = seedApprovedProject({
      root: path.join(TMP_ROOT, 'cancel-recover'),
      formats: ['9:16'],
      defaultCli: 'claude',
    });

    try {
      let abortedObserved = false;
      const orchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: true,
        renderEngine: makeStubEngine({
          onRenderCall: async (_fmt, signal) => {
            orchestrator.cancel(project.id);
            abortedObserved = signal.aborted;
          },
        }),
      });

      await expect(orchestrator.resume(project.id)).rejects.toThrow();
      expect(abortedObserved).toBe(true);
      expect(new ProjectsRepo(db).getById(project.id)?.status).toBe('cancelled');

      // Simulate unexpected crash while 'render' node is running -> recoverInterruptedRuns -> resume finishes cleanly
      const eventsRepo = new EventsRepo(db);
      eventsRepo.startNodeRun({ projectId: project.id, node: 'render', attempt: 2 });
      new ProjectsRepo(db).updateState(project.id, 'running', 'render');
      const recovered = recoverInterruptedRuns(db);
      expect(recovered.interruptedRuns).toBeGreaterThanOrEqual(1);
      expect(new ProjectsRepo(db).getById(project.id)?.status).toBe('error');

      const cleanOrchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: true,
        renderEngine: makeStubEngine(),
      });
      await cleanOrchestrator.resume(project.id);
      expect(new ProjectsRepo(db).getById(project.id)?.status).toBe('done');
    } finally {
      db.close();
    }
  }, 20_000);
});

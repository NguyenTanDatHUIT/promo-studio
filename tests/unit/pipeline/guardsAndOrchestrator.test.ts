import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { AppError } from '@shared/errors';
import {
  SCHEMA_VERSION,
  type CreativeBrief,
  type ProjectInput,
  type Script,
  type Storyboard,
} from '@shared/schemas';
import { evaluateScriptGuard, evaluateStoryboardGuard } from '../../../src/main/agents/guards';
import { runStoryboarder, StoryboarderResponseSchema } from '../../../src/main/agents/storyboarder';
import { buildDefaultSettings } from '../../../src/main/db/repos/settingsRepo';
import { openAppDatabase } from '../../../src/main/db/client';
import { EventsRepo } from '../../../src/main/db/repos/eventsRepo';
import { IngestRepo } from '../../../src/main/db/repos/ingestRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { createPhase4Handlers } from '../../../src/main/ipc/phase4Handlers';
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';
import { createAppLogger } from '../../../src/main/util/log';
import { SecretStore, type SecretBackend } from '../../../src/main/util/safeStorage';

const fakeSecretBackend: SecretBackend = {
  isAvailable: () => true,
  encrypt: (v) => Buffer.from(v, 'utf8').toString('base64'),
  decrypt: (v) => Buffer.from(v, 'base64').toString('utf8'),
};

function makeInput(projectId = 'p-guard'): ProjectInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId,
    title: 'Máy lọc nước gia đình',
    language: 'vi',
    formats: ['9:16'],
    targetDurationSec: 15,
    purpose: 'product_intro',
    userBrief: 'Máy lọc nước 5 cấp lắp tại vòi, giá 3.990.000đ, bảo hành 24 tháng.',
    facts: [
      { text: 'Lọc 5 cấp nước trong sạch', source: 'brief' },
      { text: 'Giá 3.990.000đ', source: 'brief' },
      { text: 'Bảo hành 24 tháng', source: 'brief' },
    ],
    offer: { price: '3.990.000đ', cta: 'Đặt hàng hôm nay' },
    tone: 'friendly',
    brand: { primary: '#2563EB' },
    assets: [{ id: 'img-1', kind: 'product_image', path: 'a.png' }],
    warnings: [],
  };
}

describe('Phase 4 Guards & Pipeline Orchestrator', () => {
  it('catches all script guard rules per 18-TESTING.md §5', () => {
    const input = makeInput();
    const badScript: Script = {
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      language: 'vi',
      version: 1,
      status: 'draft',
      estimatedSec: 15,
      lines: [
        {
          id: 's1',
          beat: 'problem',
          text: 'Một hai ba bốn năm sáu bảy tám chín mười mười một mười hai mười ba chữ mở đầu quá dài rồi bạn ơi',
          tags: [
            { t: 'rate', value: 'slow' },
            { t: 'pause', ms: 1600 as never },
          ],
        },
        {
          id: 's2',
          beat: 'solution',
          text: 'Giải pháp toàn diện số 1 Việt Nam giá chỉ 999.000đ cho mọi nhà hôm nay luôn nè.',
          tags: [
            { t: 'emphasis', word: 'nhà', level: 'moderate' },
            { t: 'emphasis', word: 'hôm', level: 'moderate' },
            { t: 'emphasis', word: 'nay', level: 'strong' },
          ],
        },
        {
          id: 's3',
          beat: 'features',
          text: 'Hãy xem thử tính năng lọc nước.',
          tags: [],
        },
      ],
    };

    const res = evaluateScriptGuard(badScript, input, {});
    const codes = new Set(res.issues.map((i) => i.code));

    expect(codes.has('LINE_TOO_LONG')).toBe(true);
    expect(codes.has('HOOK_BEAT_REQUIRED')).toBe(true);
    expect(codes.has('HOOK_TOO_LONG')).toBe(true);
    expect(codes.has('HOOK_RATE_SLOW')).toBe(true);
    expect(codes.has('INVALID_PAUSE_TAG')).toBe(true);
    expect(codes.has('BANNED_PHRASE')).toBe(true);
    expect(codes.has('FACT_NOT_IN_INPUT')).toBe(true);
    expect(codes.has('TOO_MANY_EMPHASIS')).toBe(true);
    expect(codes.has('CTA_MISSING')).toBe(true);
  });

  it('flags hyphenated Vietnamese phonetic brand spelling while allowing original English and input hyphenated terms', () => {
    const input = makeInput();
    input.title = 'AeroBrew Pro';
    input.userBrief = 'Máy pha cà phê cầm tay AeroBrew Pro hỗ trợ USB-C và Wi-Fi.';
    input.facts = [
      { text: 'AeroBrew Pro pha espresso nhanh', source: 'brief' },
      { text: 'Sạc USB-C và kết nối Wi-Fi tiện lợi', source: 'brief' },
    ];
    input.offer = { price: '1.490.000đ', cta: 'Đặt hàng hôm nay' };

    const phoneticScript: Script = {
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      language: 'vi',
      version: 1,
      status: 'draft',
      estimatedSec: 15,
      lines: [
        { id: 's1', beat: 'hook', text: 'Buồn ngủ lúc 2 giờ chiều?', tags: [] },
        { id: 's2', beat: 'solution', text: 'Đây là máy pha cà phê cầm tay E-rô-bờ-ru Pờ-rô.', tags: [] },
        { id: 's3', beat: 'features', text: 'Sạc USB-C tiện lợi.', tags: [] },
        { id: 's4', beat: 'cta', text: 'Đặt hàng hôm nay.', tags: [] },
      ],
    };

    const flagged = evaluateScriptGuard(phoneticScript, input, {});
    const phoneticIssue = flagged.issues.find((i) => i.code === 'PHONETIC_SPELLING_IN_SCRIPT');
    expect(phoneticIssue).toBeDefined();
    expect(phoneticIssue?.severity).toBe('major');
    expect(phoneticIssue?.lineId).toBe('s2');

    const cleanScript: Script = {
      ...phoneticScript,
      lines: [
        { id: 's1', beat: 'hook', text: 'Buồn ngủ lúc 2 giờ chiều?', tags: [] },
        { id: 's2', beat: 'solution', text: 'Đây là máy pha cà phê cầm tay AeroBrew Pro.', tags: [] },
        { id: 's3', beat: 'features', text: 'Sạc USB-C và Wi-Fi tiện lợi.', tags: [] },
        { id: 's4', beat: 'cta', text: 'Đặt hàng hôm nay.', tags: [] },
      ],
    };

    const clean = evaluateScriptGuard(cleanScript, input, {});
    expect(clean.issues.some((i) => i.code === 'PHONETIC_SPELLING_IN_SCRIPT')).toBe(false);
  });

  it('catches storyboard guard rules (props overflow, missing asset, hook/cta, repetition)', () => {
    const input = makeInput();
    const script: Script = {
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      language: 'vi',
      version: 1,
      status: 'approved',
      approvedVersion: 1,
      estimatedSec: 15,
      lines: [
        { id: 's1', beat: 'hook', text: 'Nước bạn uống sạch chưa?', tags: [] },
        { id: 's2', beat: 'solution', text: 'Máy lọc nước sạch tại vòi.', tags: [] },
        { id: 's3', beat: 'features', text: 'Bảo hành 24 tháng.', tags: [] },
        { id: 's4', beat: 'cta', text: 'Đặt hàng hôm nay.', tags: [] },
      ],
    };

    const badSb: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      scriptVersion: 2,
      themeId: 'clean-blue',
      formats: ['9:16'],
      scenes: [
        {
          id: 'sc1',
          sceneType: 'ProductHero',
          lineIds: ['s1'],
          props: { productName: 'A'.repeat(40), assetId: 'missing-id' },
          assetIds: [],
          transitionIn: 'fade',
        },
        {
          id: 'sc2',
          sceneType: 'ProductHero',
          lineIds: ['s2'],
          props: { productName: 'Ok' },
          assetIds: [],
          transitionIn: 'fade',
        },
        {
          id: 'sc3',
          sceneType: 'ProductHero',
          lineIds: ['s3'],
          props: { productName: 'Ok' },
          assetIds: [],
          transitionIn: 'fade',
        },
      ],
    };

    const issues = evaluateStoryboardGuard(badSb, script, input);
    const codes = new Set(issues.map((i) => i.code));
    expect(codes.has('GATE_VERSION_MISMATCH')).toBe(true);
    expect(codes.has('HOOK_SCENE_REQUIRED')).toBe(true);
    expect(codes.has('CTA_SCENE_REQUIRED')).toBe(true);
    expect(codes.has('SLOT_OVERFLOW')).toBe(true);
    expect(codes.has('MISSING_ASSET')).toBe(true);
    expect(codes.has('SCENE_REPETITION')).toBe(true);
    expect(codes.has('TRANSITION_REPETITION')).toBe(true);
    expect(codes.has('LINE_COVERAGE_MISMATCH')).toBe(true);
  });

  it('runs strategy -> auto-retry loop -> gate pause -> cache hit -> resume -> done cleanly', async () => {
    const root = path.resolve(process.cwd(), 'tmp', 'vitest-orchestrator-1');
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });

    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settingsRepo = new SettingsRepo(db, 'vi');
      settingsRepo.set({
        projectsDir: path.join(root, 'Projects'),
        defaultCli: 'agy',
        voiceEngine: 'mock',
      });
      const project = new ProjectsRepo(db).create(
        {
          name: 'Orch Flow Test',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settingsRepo.get().projectsDir,
      );

      const input = makeInput(project.id);
      new IngestRepo(db).saveProjectInputArtifact({
        artifactId: 'pi-orch',
        projectId: project.id,
        projectInput: input,
        inputHash: 'pi-h',
      });

      let strategistCalls = 0;
      let scriptwriterCalls = 0;
      const fakeGenerateJson = async <T>({ prompt }: { prompt: string }): Promise<T> => {
        if (prompt.includes('Strategist')) {
          strategistCalls += 1;
          const brief: CreativeBrief = {
            schemaVersion: SCHEMA_VERSION,
            audience: 'Gia đình trẻ',
            painPoints: ['Nước có mùi'],
            mainMessage: 'Nước sạch tại vòi',
            usp: ['Lọc năm cấp'],
            proof: ['Bảo hành 24 tháng'],
            framework: 'PAS',
            hookIdea: 'Nước bạn uống sạch chưa?',
            structure: [
              { beat: 'hook', goal: 'Mở đầu', approxSec: 3 },
              { beat: 'solution', goal: 'Giải pháp', approxSec: 6 },
              { beat: 'offer', goal: 'Ưu đãi', approxSec: 4 },
              { beat: 'cta', goal: 'Kêu gọi', approxSec: 2 },
            ],
            cta: 'Đặt hàng hôm nay',
            missingInfo: [],
          };
          return brief as T;
        }
        if (prompt.includes('Scriptwriter')) {
          scriptwriterCalls += 1;
          // Attempt 1 fails guard (hook > 12 words & banned phrase), attempt 2 passes cleanly!
          const hookText =
            scriptwriterCalls === 1
              ? 'Xin chào quý khách giải pháp toàn diện hôm nay thật là tuyệt vời luôn'
              : 'Nước bạn uống mỗi ngày có sạch không?';
          const script: Script = {
            schemaVersion: SCHEMA_VERSION,
            projectId: project.id,
            language: 'vi',
            version: scriptwriterCalls,
            status: 'draft',
            estimatedSec: 15,
            lines: [
              { id: 's1', beat: 'hook', text: hookText, tags: [] },
              {
                id: 's2',
                beat: 'solution',
                text: 'Máy lọc nước gia đình giúp nước trong lành ngay tại vòi.',
                tags: [],
              },
              {
                id: 's3',
                beat: 'offer',
                text: 'Giá 3.990.000đ, bảo hành 24 tháng.',
                tags: [],
              },
              {
                id: 's4',
                beat: 'cta',
                text: 'Đặt hàng hôm nay để gia đình có nước sạch mỗi ngày.',
                tags: [],
              },
            ],
          };
          return script as T;
        }
        // Storyboarder
        const sb: Storyboard = {
          schemaVersion: SCHEMA_VERSION,
          projectId: project.id,
          scriptVersion: 2,
          themeId: 'clean-blue',
          formats: ['9:16'],
          scenes: [
            {
              id: 'sc1',
              sceneType: 'HookTitle',
              lineIds: ['s1'],
              props: { headline: 'Nước sạch mỗi ngày', productAssetId: 'img-1', productPlacement: 'hero' },
              assetIds: ['img-1'],
              transitionIn: 'fade',
            },
            {
              id: 'sc2',
              sceneType: 'ProductHero',
              lineIds: ['s2'],
              props: { productName: 'Máy lọc nước sạch', assetId: 'img-1' },
              assetIds: ['img-1'],
              transitionIn: 'slide',
            },
            {
              id: 'sc3',
              sceneType: 'PricingOffer',
              lineIds: ['s3'],
              props: { price: '3.990.000đ', productAssetId: 'img-1', productPlacement: 'side' },
              assetIds: ['img-1'],
              transitionIn: 'zoom',
            },
            {
              id: 'sc4',
              sceneType: 'CtaEndcard',
              lineIds: ['s4'],
              props: { cta: 'Đặt hàng hôm nay' },
              assetIds: [],
              transitionIn: 'fade',
            },
          ],
        };
        return sb as T;
      };

      const orchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: true,
        skipRenderExecution: true,
        agentCtxOverrides: {
          generateJsonImpl: fakeGenerateJson as never,
        },
      });
      const { logger } = createAppLogger(path.join(root, 'logs'), 'info');
      const handlers = createPhase4Handlers({
        db,
        orchestrator,
        secretStore: new SecretStore(root, fakeSecretBackend),
        logger,
        getWindow: () => null,
        autoResumeOnApprove: false,
      });

      await orchestrator.start(project.id);
      expect(strategistCalls).toBe(1);
      expect(scriptwriterCalls).toBe(2); // Auto-retried after guard caught attempt 1!

      // Backward edge emitted for auto-retry
      const events = new EventsRepo(db).listEvents(project.id);
      expect(
        events.some(
          (e) =>
            e.event.type === 'edge' &&
            e.event.from === 'script_review' &&
            e.event.to === 'script',
        ),
      ).toBe(true);

      // Re-running strategy uses cached brief without extra strategist call
      await orchestrator.start(project.id);
      expect(strategistCalls).toBe(1);

      // Approve script v2 -> resume to storyboard -> approve storyboard -> finish production!
      const sGet = await handlers.scriptGet({ projectId: project.id });
      expect(sGet.ok).toBe(true);
      if (sGet.ok) {
        expect(sGet.data.script?.version).toBeGreaterThanOrEqual(2);
        const appScript = await handlers.scriptApprove({
          projectId: project.id,
          version: sGet.data.script!.version,
        });
        expect(appScript.ok).toBe(true);
      }

      await orchestrator.resume(project.id);
      const sbGet = await handlers.storyboardGet({ projectId: project.id });
      expect(sbGet.ok).toBe(true);
      if (sbGet.ok) {
        const appSb = await handlers.storyboardApprove({
          projectId: project.id,
          version: sbGet.data.version!,
        });
        expect(appSb.ok).toBe(true);
      }

      await orchestrator.resume(project.id);
      const finalProj = new ProjectsRepo(db).getById(project.id);
      expect(finalProj?.status).toBe('done');
    } finally {
      db.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('handles LLM_UNAVAILABLE cleanly without fabricating fake script and supports manual script fallback', async () => {
    const root = path.resolve(process.cwd(), 'tmp', 'vitest-orchestrator-fallback');
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });

    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settingsRepo = new SettingsRepo(db, 'vi');
      settingsRepo.set({ projectsDir: path.join(root, 'Projects'), defaultCli: 'agy' });
      const project = new ProjectsRepo(db).create(
        {
          name: 'Manual Fallback Test',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settingsRepo.get().projectsDir,
      );
      const input = makeInput(project.id);
      new IngestRepo(db).saveProjectInputArtifact({
        artifactId: 'pi-fb',
        projectId: project.id,
        projectInput: input,
        inputHash: 'pi-fb-h',
      });

      const orchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: true,
        agentCtxOverrides: {
          generateJsonImpl: async () => {
            throw new AppError('LLM_UNAVAILABLE', { role: 'strategist' });
          },
        },
      });
      await expect(orchestrator.start(project.id)).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE' });

      const { logger } = createAppLogger(path.join(root, 'logs'), 'info');
      const handlers = createPhase4Handlers({
        db,
        orchestrator,
        secretStore: new SecretStore(root, fakeSecretBackend),
        logger,
        getWindow: () => null,
        autoResumeOnApprove: false,
      });

      const manualRes = await handlers.scriptSaveManual({
        projectId: project.id,
        lines: [
          { id: 's1', beat: 'hook', text: 'Nước bạn uống mỗi ngày có sạch không?', tags: [] },
          {
            id: 's2',
            beat: 'solution',
            text: 'Máy lọc nước gia đình lọc 5 cấp giúp nước trong lành.',
            tags: [],
          },
          {
            id: 's3',
            beat: 'offer',
            text: 'Giá 3.990.000đ, bảo hành 24 tháng.',
            tags: [],
          },
          {
            id: 's4',
            beat: 'cta',
            text: 'Đặt hàng hôm nay để gia đình có nước sạch mỗi ngày.',
            tags: [],
          },
        ],
      });
      expect(manualRes.ok).toBe(true);
      if (manualRes.ok) {
        expect(manualRes.data.script.status).toBe('reviewed');
        const approved = await handlers.scriptApprove({
          projectId: project.id,
          version: manualRes.data.script.version,
        });
        expect(approved.ok).toBe(true);
      }
    } finally {
      db.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('exposes top-level object JSON schema for storyboarder and hydrates omitted/nullable fields', async () => {
    const jsonSchema = zodToJsonSchema(StoryboarderResponseSchema) as Record<string, unknown>;
    expect(jsonSchema.type).toBe('object');

    const input = makeInput('p-sb-hydrate');
    const script: Script = {
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      language: 'vi',
      version: 7,
      status: 'approved',
      approvedVersion: 7,
      estimatedSec: 15,
      lines: [
        { id: 's1', beat: 'hook', text: 'Nước bạn uống sạch chưa?', tags: [] },
        { id: 's2', beat: 'solution', text: 'Máy lọc nước lắp tại vòi.', tags: [] },
        { id: 's3', beat: 'cta', text: 'Đặt hàng hôm nay.', tags: [] },
      ],
    };

    const settings = buildDefaultSettings('vi');
    let capturedJsonSchema: Record<string, unknown> | undefined;
    const sbOut = await runStoryboarder(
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
            capturedJsonSchema = req.jsonSchema;
            // LLM omits top-level metadata and uses null on optional fields
            return {
              text: JSON.stringify({
                needsScriptChange: null,
                scenes: [
                  {
                    id: 'sc1',
                    sceneType: 'HookTitle',
                    lineIds: ['s1'],
                    props: { headline: 'Nước sạch chưa?' },
                    assetIds: null,
                    transitionIn: null,
                    minSec: null,
                  },
                  {
                    id: 'sc2',
                    sceneType: 'ProductHero',
                    lineIds: ['s2'],
                    props: { productName: 'Máy lọc' },
                    assetIds: ['img-1'],
                    transitionIn: 'fade',
                  },
                  {
                    id: 'sc3',
                    sceneType: 'CtaEndcard',
                    lineIds: ['s3'],
                    props: { headline: 'Đặt hàng hôm nay' },
                    assetIds: [],
                    transitionIn: 'zoom',
                  },
                ],
              }),
              raw: '',
              durationMs: 10,
            };
          },
        }),
      },
    );

    expect(capturedJsonSchema?.type).toBe('object');
    expect('storyboard' in sbOut).toBe(true);
    if ('storyboard' in sbOut) {
      expect(sbOut.storyboard.projectId).toBe('p-sb-hydrate');
      expect(sbOut.storyboard.scriptVersion).toBe(7);
      expect(sbOut.storyboard.formats).toEqual(['9:16']);
      expect(sbOut.storyboard.scenes[0]?.assetIds).toEqual([]);
      expect(sbOut.storyboard.scenes[0]?.transitionIn).toBe('fade');
      expect('minSec' in (sbOut.storyboard.scenes[0] ?? {})).toBe(false);
    }

    const changeOut = await runStoryboarder(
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
          async run() {
            return {
              text: JSON.stringify({ needsScriptChange: 'Thiếu dữ liệu giá', scenes: null }),
              raw: '',
              durationMs: 10,
            };
          },
        }),
      },
    );
    expect('needsScriptChange' in changeOut).toBe(true);
    if ('needsScriptChange' in changeOut) {
      expect(changeOut.needsScriptChange).toBe('Thiếu dữ liệu giá');
    }
  });
});

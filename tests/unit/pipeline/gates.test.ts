import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, type ProjectInput, type Script, type Storyboard } from '@shared/schemas';
import { openAppDatabase } from '../../../src/main/db/client';
import { ApprovalsRepo } from '../../../src/main/db/repos/approvalsRepo';
import { ArtifactsRepo } from '../../../src/main/db/repos/artifactsRepo';
import { IngestRepo } from '../../../src/main/db/repos/ingestRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { createPhase4Handlers } from '../../../src/main/ipc/phase4Handlers';
import { TtsService } from '../../../src/main/media';
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';
import { createAppLogger } from '../../../src/main/util/log';
import { SecretStore, type SecretBackend } from '../../../src/main/util/safeStorage';

const fakeSecretBackend: SecretBackend = {
  isAvailable: () => true,
  encrypt: (v) => Buffer.from(v, 'utf8').toString('base64'),
  decrypt: (v) => Buffer.from(v, 'base64').toString('utf8'),
};

function setupTestHarness(dirName: string) {
  const root = path.resolve(process.cwd(), 'tmp', dirName);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });

  const db = openAppDatabase(path.join(root, 'app.db'));
  const settingsRepo = new SettingsRepo(db, 'vi');
  settingsRepo.set({ projectsDir: path.join(root, 'Projects'), voiceEngine: 'mock' });
  const projectsRepo = new ProjectsRepo(db);
  const project = projectsRepo.create(
    {
      name: 'Gate Audit Project',
      language: 'vi',
      formats: ['9:16'],
      durationSec: 15,
      tone: 'friendly',
      themeId: 'clean-blue',
    },
    settingsRepo.get().projectsDir,
  );

  const projectInput: ProjectInput = {
    schemaVersion: SCHEMA_VERSION,
    projectId: project.id,
    title: 'Máy lọc nước sạch',
    language: 'vi',
    formats: ['9:16'],
    targetDurationSec: 15,
    purpose: 'product_intro',
    userBrief: 'Máy lọc nước sạch gia đình giá 3.990.000đ bảo hành 24 tháng.',
    facts: [
      { text: 'Giá 3.990.000đ', source: 'brief' },
      { text: 'Bảo hành 24 tháng', source: 'brief' },
    ],
    offer: { price: '3.990.000đ', cta: 'Đặt hàng hôm nay' },
    tone: 'friendly',
    brand: { primary: '#2563EB' },
    assets: [],
    warnings: [],
  };
  new IngestRepo(db).saveProjectInputArtifact({
    artifactId: 'pi-1',
    projectId: project.id,
    projectInput,
    inputHash: 'hash-pi',
  });

  const { logger } = createAppLogger(path.join(root, 'logs'), 'info');
  const secretStore = new SecretStore(root, fakeSecretBackend);
  const orchestrator = new PipelineOrchestrator({
    db,
    skipLlmReview: true,
    skipRenderExecution: true,
  });
  const handlers = createPhase4Handlers({
    db,
    orchestrator,
    secretStore,
    logger,
    getWindow: () => null,
        autoResumeOnApprove: false,
    ttsService: new TtsService(),
  });

  const makeValidScript = (version: number, status: Script['status'], approvedVersion?: number): Script => ({
    schemaVersion: SCHEMA_VERSION,
    projectId: project.id,
    language: 'vi',
    version,
    status,
    ...(approvedVersion !== undefined ? { approvedVersion } : {}),
    estimatedSec: 15,
    lines: [
      { id: 's1', beat: 'hook', text: 'Nước bạn uống mỗi ngày có thật sự sạch?', tags: [] },
      {
        id: 's2',
        beat: 'solution',
        text: 'Máy lọc nước gia đình cho nước trong sạch ngay tại vòi mỗi ngày.',
        tags: [],
      },
      {
        id: 's3',
        beat: 'offer',
        text: 'Giá chỉ 3.990.000đ cùng gói bảo hành 24 tháng tại nhà.',
        tags: [],
      },
      {
        id: 's4',
        beat: 'cta',
        text: 'Đặt hàng hôm nay để gia đình dùng nước sạch mỗi ngày.',
        tags: [],
      },
    ],
  });

  const makeValidStoryboard = (scriptVersion: number): Storyboard => ({
    schemaVersion: SCHEMA_VERSION,
    projectId: project.id,
    scriptVersion,
    themeId: 'clean-blue',
    formats: ['9:16'],
    scenes: [
      {
        id: 'sc1',
        sceneType: 'HookTitle',
        lineIds: ['s1'],
        props: { headline: 'Nước uống sạch mỗi ngày', kicker: 'Mới' },
        assetIds: [],
        transitionIn: 'fade',
      },
      {
        id: 'sc2',
        sceneType: 'ProductHero',
        lineIds: ['s2'],
        props: { productName: 'Máy lọc nước sạch', tagline: 'Trong lành tại vòi' },
        assetIds: [],
        transitionIn: 'slide',
      },
      {
        id: 'sc3',
        sceneType: 'PricingOffer',
        lineIds: ['s3'],
        props: { price: '3.990.000đ', note: 'Bảo hành 24 tháng' },
        assetIds: [],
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
  });

  return {
    root,
    db,
    project,
    settingsRepo,
    artifactsRepo: new ArtifactsRepo(db),
    approvalsRepo: new ApprovalsRepo(db),
    orchestrator,
    handlers,
    makeValidScript,
    makeValidStoryboard,
  };
}

describe('Phase 4 Approval Gates (18-TESTING.md §4 — all 9 checks)', () => {
  it('1 & 2: rejects voice/production when script is draft or reviewed (unapproved)', async () => {
    const h = setupTestHarness('vitest-gates-1');
    try {
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: h.makeValidScript(1, 'draft'),
        status: 'draft',
        inputHash: 's1',
      });
      const rDraft = await h.handlers.pipelineRetryNode({ projectId: h.project.id, node: 'voice' });
      expect(rDraft.ok).toBe(false);
      if (!rDraft.ok) expect(rDraft.code).toBe('GATE_SCRIPT_NOT_APPROVED');

      h.artifactsRepo.updateStatus({
        projectId: h.project.id,
        kind: 'script',
        version: 1,
        status: 'reviewed',
        data: h.makeValidScript(1, 'reviewed'),
      });
      const rRev = await h.handlers.pipelineRetryNode({ projectId: h.project.id, node: 'voice' });
      expect(rRev.ok).toBe(false);
      if (!rRev.ok) expect(rRev.code).toBe('GATE_SCRIPT_NOT_APPROVED');
    } finally {
      h.db.close();
      rmSync(h.root, { recursive: true, force: true });
    }
  });

  it('3 & 4: rejects GATE_VERSION_MISMATCH after editing v1->v2 and rejects spoofed approvals', async () => {
    const h = setupTestHarness('vitest-gates-2');
    try {
      // Save v1 and properly approve v1
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: h.makeValidScript(1, 'reviewed'),
        status: 'reviewed',
        inputHash: 's1',
      });
      const appRes = await h.handlers.scriptApprove({ projectId: h.project.id, version: 1 });
      expect(appRes.ok).toBe(true);

      // User directly edits script -> creates v2 (status=reviewed after guard, unapproved)
      const edited = await h.handlers.scriptUpdate({
        projectId: h.project.id,
        lines: h.makeValidScript(2, 'draft').lines,
      });
      expect(edited.ok).toBe(true);

      const rEdited = await h.handlers.pipelineRetryNode({ projectId: h.project.id, node: 'voice' });
      expect(rEdited.ok).toBe(false);
      if (!rEdited.ok) expect(rEdited.code).toBe('GATE_VERSION_MISMATCH');

      // Spoof approval directly in DB with wrong version (v99)
      h.approvalsRepo.record({
        projectId: h.project.id,
        gate: 'script_approval',
        version: 99,
        decision: 'approved',
      });
      const rSpoof = await h.handlers.pipelineRetryNode({ projectId: h.project.id, node: 'voice' });
      expect(rSpoof.ok).toBe(false);
      if (!rSpoof.ok) expect(rSpoof.code).toBe('GATE_VERSION_MISMATCH');
    } finally {
      h.db.close();
      rmSync(h.root, { recursive: true, force: true });
    }
  });

  it('5 & 6: rejects retryNode("render") when unapproved and rejects storyboard.scriptVersion mismatch', async () => {
    const h = setupTestHarness('vitest-gates-3');
    try {
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: h.makeValidScript(1, 'reviewed'),
        status: 'reviewed',
        inputHash: 's1',
      });
      const rRenderUnapproved = await h.handlers.pipelineRetryNode({
        projectId: h.project.id,
        node: 'render',
      });
      expect(rRenderUnapproved.ok).toBe(false);

      // Approve script v1 and v2, create storyboard still pointing to scriptVersion 1
      await h.handlers.scriptApprove({ projectId: h.project.id, version: 1 });
      await h.handlers.scriptUpdate({
        projectId: h.project.id,
        lines: h.makeValidScript(2, 'draft').lines,
      });
      await h.handlers.scriptApprove({ projectId: h.project.id, version: 2 });

      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'storyboard',
        data: h.makeValidStoryboard(1),
        status: 'draft',
        inputHash: 'sb1',
      });

      const rMismatch = await h.handlers.storyboardApprove({ projectId: h.project.id, version: 1 });
      expect(rMismatch.ok).toBe(false);
      if (!rMismatch.ok) expect(rMismatch.code).toBe('GATE_VERSION_MISMATCH');

      const rRetryMismatch = await h.handlers.pipelineRetryNode({
        projectId: h.project.id,
        node: 'render',
      });
      expect(rRetryMismatch.ok).toBe(false);
      if (!rRetryMismatch.ok) expect(rRetryMismatch.code).toBe('GATE_VERSION_MISMATCH');
    } finally {
      h.db.close();
      rmSync(h.root, { recursive: true, force: true });
    }
  });

  it('7 & 8: succeeds when properly approved, and reviewStoryboard=false skips storyboard gate but never script_approval', async () => {
    const h = setupTestHarness('vitest-gates-4');
    try {
      h.settingsRepo.set({ reviewStoryboard: false });

      // Script still unapproved -> must STILL reject even with reviewStoryboard=false
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: h.makeValidScript(1, 'reviewed'),
        status: 'reviewed',
        inputHash: 's1',
      });
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'storyboard',
        data: h.makeValidStoryboard(1),
        status: 'draft',
        inputHash: 'sb1',
      });

      const stillBlocked = await h.handlers.pipelineRetryNode({
        projectId: h.project.id,
        node: 'voice',
      });
      expect(stillBlocked.ok).toBe(false);
      if (!stillBlocked.ok) expect(stillBlocked.code).toBe('GATE_SCRIPT_NOT_APPROVED');

      // Now approve script v1; storyboard_approval is disabled so production runs directly!
      const approved = await h.handlers.scriptApprove({ projectId: h.project.id, version: 1 });
      expect(approved.ok).toBe(true);

      await h.orchestrator.retryNode(h.project.id, 'voice');
      const updatedProj = new ProjectsRepo(h.db).getById(h.project.id);
      expect(updatedProj?.status).toBe('done');
    } finally {
      h.db.close();
      rmSync(h.root, { recursive: true, force: true });
    }
  });

  it('9: auto_english lets unknown English words into autoEnglishTerms while blocking guessed acronyms & vietnamese_phonetic mode; previewVoice remains allowed', async () => {
    const h = setupTestHarness('vitest-gates-5');
    try {
      // Default auto_english: "Aquafreshpro" populates autoEnglishTerms and passes script:approve
      const scriptAutoEn = h.makeValidScript(1, 'reviewed');
      scriptAutoEn.lines[1]!.text = 'Máy lọc Aquafreshpro giúp gia đình bạn có nước sạch.';
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: scriptAutoEn,
        status: 'reviewed',
        inputHash: 's-auto-en',
      });

      const getAutoEn = await h.handlers.scriptGet({ projectId: h.project.id, version: 1 });
      expect(getAutoEn.ok).toBe(true);
      if (getAutoEn.ok) {
        expect(getAutoEn.data.normalizedLines[1]?.autoEnglishTerms).toEqual(['Aquafreshpro']);
        expect(getAutoEn.data.normalizedLines[1]?.unresolved).toEqual([]);
      }

      const resApproveAutoEn = await h.handlers.scriptApprove({
        projectId: h.project.id,
        version: 1,
      });
      expect(resApproveAutoEn.ok).toBe(true);

      // Default auto_english: unknown ALL-CAPS acronym "ZXQP" STILL blocks PRON_UNRESOLVED
      const scriptWithAcronym = h.makeValidScript(2, 'reviewed');
      scriptWithAcronym.lines[1]!.text = 'Máy lọc ZXQP giúp gia đình bạn có nước sạch.';
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: scriptWithAcronym,
        status: 'reviewed',
        inputHash: 's-acronym',
      });

      const resApproveAcronym = await h.handlers.scriptApprove({
        projectId: h.project.id,
        version: 2,
      });
      expect(resApproveAcronym.ok).toBe(false);
      if (!resApproveAcronym.ok) {
        expect(resApproveAcronym.code).toBe('PRON_UNRESOLVED');
        expect(String(resApproveAcronym.params?.terms)).toContain('ZXQP');
      }

      // Voice preview is STILL allowed on unapproved draft and reflects auto_english!
      const preview = await h.handlers.voicePreview({
        projectId: h.project.id,
        lineId: 's2',
        text: scriptAutoEn.lines[1]!.text,
        provider: 'mock',
      });
      expect(preview.ok).toBe(true);
      if (preview.ok) {
        expect(preview.data.unresolved).toEqual([]);
      }

      // Switch to vietnamese_phonetic mode: "Aquafreshpro" MUST block PRON_UNRESOLVED
      h.settingsRepo.set({ voiceEnglishMode: 'vietnamese_phonetic' });
      const scriptPhonetic = h.makeValidScript(3, 'reviewed');
      scriptPhonetic.lines[1]!.text = 'Máy lọc Aquafreshpro giúp gia đình bạn có nước sạch.';
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: scriptPhonetic,
        status: 'reviewed',
        inputHash: 's-phonetic',
      });

      const resApprovePhonetic = await h.handlers.scriptApprove({
        projectId: h.project.id,
        version: 3,
      });
      expect(resApprovePhonetic.ok).toBe(false);
      if (!resApprovePhonetic.ok) {
        expect(resApprovePhonetic.code).toBe('PRON_UNRESOLVED');
        expect(String(resApprovePhonetic.params?.terms)).toContain('Aquafreshpro');
      }

      h.settingsRepo.set({ voiceEnglishMode: 'auto_english' });

      // Unverified number -> blocker FACT_NOT_IN_INPUT
      const scriptWithBlocker = h.makeValidScript(4, 'reviewed');
      scriptWithBlocker.lines[2]!.text = 'Giá chỉ 999.000đ duy nhất hôm nay.';
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: scriptWithBlocker,
        status: 'reviewed',
        inputHash: 's-blk',
      });
      const resBlocker = await h.handlers.scriptApprove({ projectId: h.project.id, version: 4 });
      expect(resBlocker.ok).toBe(false);
      if (!resBlocker.ok) {
        expect(resBlocker.code).toBe('FACT_NOT_IN_INPUT');
      }

      // Storyboard approve with blocker supplies params.scene cleanly for SLOT_OVERFLOW i18n
      const validScript = h.makeValidScript(5, 'reviewed');
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'script',
        data: validScript,
        status: 'reviewed',
        inputHash: 's-ok5',
      });
      const okApp = await h.handlers.scriptApprove({ projectId: h.project.id, version: 5 });
      expect(okApp.ok).toBe(true);

      const badSb = h.makeValidStoryboard(5);
      // Force FACT_NOT_IN_INPUT blocker on StatCounter when facts empty -> let's use scene sc3 without offer
      badSb.scenes[2] = {
        id: 'sc3',
        sceneType: 'PricingOffer',
        lineIds: ['s3'],
        props: { price: '3.990.000đ' },
        assetIds: [],
        transitionIn: 'zoom',
      };
      // Clear offer on project_input so PricingOffer triggers blocker on sceneId 'sc3'
      new IngestRepo(h.db).saveProjectInputArtifact({
        artifactId: 'pi-no-offer',
        projectId: h.project.id,
        projectInput: {
          schemaVersion: SCHEMA_VERSION,
          projectId: h.project.id,
          title: 'Test',
          language: 'vi',
          formats: ['9:16'],
          targetDurationSec: 15,
          purpose: 'product_intro',
          userBrief: 'Test',
          facts: [],
          offer: {},
          tone: 'friendly',
          brand: { primary: '#2563EB' },
          assets: [],
          warnings: [],
        },
        inputHash: 'pi-no',
      });
      h.artifactsRepo.saveNext({
        projectId: h.project.id,
        kind: 'storyboard',
        data: badSb,
        status: 'draft',
        inputHash: 'sb-blk',
      });
      const sbBlockerRes = await h.handlers.storyboardApprove({
        projectId: h.project.id,
        version: 1,
      });
      expect(sbBlockerRes.ok).toBe(false);
      if (!sbBlockerRes.ok) {
        expect(sbBlockerRes.code).toBe('SLOT_OVERFLOW');
        expect(sbBlockerRes.params?.scene).toBe('sc3');
      }
    } finally {
      h.db.close();
      rmSync(h.root, { recursive: true, force: true });
    }
  });
});

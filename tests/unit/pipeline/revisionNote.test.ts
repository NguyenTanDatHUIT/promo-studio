import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SCHEMA_VERSION,
  type CreativeBrief,
  type ProjectInput,
  type Script,
  type Storyboard,
} from '@shared/schemas';
import { openAppDatabase } from '../../../src/main/db/client';
import { ApprovalsRepo } from '../../../src/main/db/repos/approvalsRepo';
import { ArtifactsRepo } from '../../../src/main/db/repos/artifactsRepo';
import { IngestRepo } from '../../../src/main/db/repos/ingestRepo';
import { ProjectsRepo } from '../../../src/main/db/repos/projectsRepo';
import { SettingsRepo } from '../../../src/main/db/repos/settingsRepo';
import { withUserRevisionNotes } from '../../../src/main/pipeline/gates';
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';

const SCRIPT_NOTE = 'Đổi "lọc 5 cấp" thành "lọc 6 cấp"';
const SCENE_NOTE = 'Đổi tên công dụng "Nước sạch mỗi ngày" thành "Nước sạch cả nhà"';

function makeInput(projectId: string): ProjectInput {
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

describe('Ghi chú "Yêu cầu sửa" được gửi tới AI', () => {
  it('đưa ghi chú + bản trước vào lời nhắc viết lời thoại và dựng cảnh', async () => {
    const root = path.resolve(process.cwd(), 'tmp', 'vitest-revision-note');
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settingsRepo = new SettingsRepo(db, 'vi');
      settingsRepo.set({ projectsDir: path.join(root, 'Projects'), defaultCli: 'agy', voiceEngine: 'mock' });
      const project = new ProjectsRepo(db).create(
        { name: 'Note', language: 'vi', formats: ['9:16'], durationSec: 15, tone: 'friendly', themeId: 'clean-blue' },
        settingsRepo.get().projectsDir,
      );
      new IngestRepo(db).saveProjectInputArtifact({
        artifactId: 'pi-note',
        projectId: project.id,
        projectInput: makeInput(project.id),
        inputHash: 'pi-note-h',
      });

      const scriptPrompts: string[] = [];
      const storyboardPrompts: string[] = [];
      const fakeGenerateJson = async <T>({ prompt }: { prompt: string }): Promise<T> => {
        if (prompt.includes('Strategist')) {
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
          scriptPrompts.push(prompt);
          const script: Script = {
            schemaVersion: SCHEMA_VERSION,
            projectId: project.id,
            language: 'vi',
            version: 1,
            status: 'draft',
            estimatedSec: 15,
            lines: [
              { id: 's1', beat: 'hook', text: 'Nước bạn uống mỗi ngày có sạch không?', tags: [] },
              { id: 's2', beat: 'solution', text: 'Máy lọc nước gia đình giúp nước trong lành ngay tại vòi.', tags: [] },
              { id: 's3', beat: 'offer', text: 'Giá 3.990.000đ, bảo hành 24 tháng.', tags: [] },
              { id: 's4', beat: 'cta', text: 'Đặt hàng hôm nay để gia đình có nước sạch mỗi ngày.', tags: [] },
            ],
          };
          return script as T;
        }
        storyboardPrompts.push(prompt);
        const scriptVersion = new ArtifactsRepo(db).getLatest<Script>(project.id, 'script')?.version ?? 1;
        const sb: Storyboard = {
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
        agentCtxOverrides: { generateJsonImpl: fakeGenerateJson as never },
      });
      const artifacts = new ArtifactsRepo(db);
      const approvals = new ApprovalsRepo(db);

      await orchestrator.start(project.id);
      expect(scriptPrompts).toHaveLength(1);
      expect(scriptPrompts[0]).not.toContain('"userRevisionComment"');

      // Yêu cầu sửa lời thoại.
      const v1 = artifacts.getLatest<Script>(project.id, 'script')!;
      approvals.record({
        projectId: project.id,
        gate: 'script_approval',
        version: v1.version,
        decision: 'changes_requested',
        comment: SCRIPT_NOTE,
      });
      await orchestrator.retryNode(project.id, 'script');
      expect(scriptPrompts).toHaveLength(2);
      expect(scriptPrompts[1]).toContain('"userRevisionComment"');
      expect(scriptPrompts[1]).toContain('lọc 6 cấp');
      expect(scriptPrompts[1]).toContain('"previousScriptLines"');

      // Duyệt lời thoại rồi chạy tới bước cảnh.
      const v2 = artifacts.getLatest<Script>(project.id, 'script')!;
      artifacts.updateStatus({
        projectId: project.id,
        kind: 'script',
        version: v2.version,
        status: 'approved',
        data: { ...v2.data, status: 'approved', approvedVersion: v2.version },
      });
      approvals.record({ projectId: project.id, gate: 'script_approval', version: v2.version, decision: 'approved' });
      await orchestrator.resume(project.id);
      expect(storyboardPrompts).toHaveLength(1);
      expect(storyboardPrompts[0]).not.toContain('Yêu cầu sửa của người dùng');

      // Yêu cầu sửa cảnh.
      const sb1 = artifacts.getLatest<Storyboard>(project.id, 'storyboard')!;
      approvals.record({
        projectId: project.id,
        gate: 'storyboard_approval',
        version: sb1.version,
        decision: 'changes_requested',
        comment: SCENE_NOTE,
      });
      await orchestrator.retryNode(project.id, 'storyboard');
      expect(storyboardPrompts).toHaveLength(2);
      expect(storyboardPrompts[1]).toContain('Yêu cầu sửa của người dùng');
      expect(storyboardPrompts[1]).toContain('Nước sạch cả nhà');
      expect(storyboardPrompts[1]).toContain('<previous_storyboard>');

      // Ghi chú của người dùng được coi là dữ kiện hợp lệ cho bước kiểm tra.
      const withNotes = withUserRevisionNotes(db, project.id, makeInput(project.id));
      expect(withNotes.facts.map((f) => f.text)).toEqual(
        expect.arrayContaining([`Người dùng yêu cầu: ${SCRIPT_NOTE}`, `Người dùng yêu cầu: ${SCENE_NOTE}`]),
      );
    } finally {
      db.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

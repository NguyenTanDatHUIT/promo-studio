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
import { PipelineOrchestrator } from '../../../src/main/pipeline/orchestrator';

const GOOD_HOOK_TOO_LONG = 'Bạn có biết nước máy mỗi ngày nhà mình còn cặn và có mùi lạ không?';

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

describe('Tự duyệt (autoApproveAll)', () => {
  it('giữ bản lời thoại ít lỗi nhất khi lần viết lại tệ hơn, và tự duyệt khi chỉ còn lỗi không chặn', async () => {
    const root = path.resolve(process.cwd(), 'tmp', 'vitest-auto-approve');
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    const db = openAppDatabase(path.join(root, 'app.db'));
    try {
      const settingsRepo = new SettingsRepo(db, 'vi');
      settingsRepo.set({
        projectsDir: path.join(root, 'Projects'),
        defaultCli: 'agy',
        voiceEngine: 'mock',
        autoApproveAll: true,
      });
      const project = new ProjectsRepo(db).create(
        {
          name: 'Auto approve',
          language: 'vi',
          formats: ['9:16'],
          durationSec: 15,
          tone: 'friendly',
          themeId: 'clean-blue',
        },
        settingsRepo.get().projectsDir,
      );
      new IngestRepo(db).saveProjectInputArtifact({
        artifactId: 'pi-auto',
        projectId: project.id,
        projectInput: makeInput(project.id),
        inputHash: 'pi-auto-h',
      });

      let scriptwriterCalls = 0;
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
          scriptwriterCalls += 1;
          // Lần 1: chỉ lỗi major (câu mở đầu quá dài). Lần 2, 3: bịa giá → blocker.
          const first = scriptwriterCalls === 1;
          const script: Script = {
            schemaVersion: SCHEMA_VERSION,
            projectId: project.id,
            language: 'vi',
            version: scriptwriterCalls,
            status: 'draft',
            estimatedSec: 15,
            lines: [
              {
                id: 's1',
                beat: 'hook',
                text: first ? GOOD_HOOK_TOO_LONG : 'Nước bạn uống có sạch không?',
                tags: [],
              },
              { id: 's2', beat: 'solution', text: 'Máy lọc nước gia đình giúp nước trong lành ngay tại vòi.', tags: [] },
              {
                id: 's3',
                beat: 'offer',
                text: first ? 'Giá 3.990.000đ, bảo hành 24 tháng.' : 'Giá chỉ 1.990.000đ, bảo hành 24 tháng.',
                tags: [],
              },
              { id: 's4', beat: 'cta', text: 'Đặt hàng hôm nay để gia đình có nước sạch mỗi ngày.', tags: [] },
            ],
          };
          return script as T;
        }
        const sb: Storyboard = {
          schemaVersion: SCHEMA_VERSION,
          projectId: project.id,
          scriptVersion: 4,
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

      await orchestrator.start(project.id);
      expect(scriptwriterCalls).toBe(3);

      // Bản v1 (ít lỗi nhất) được giữ lại thành v4 và tự duyệt.
      const latest = new ArtifactsRepo(db).getLatest<Script>(project.id, 'script');
      expect(latest?.version).toBe(4);
      expect(latest?.data.lines[0]?.text).toBe(GOOD_HOOK_TOO_LONG);
      expect(latest?.data.status).toBe('approved');
      const approval = new ApprovalsRepo(db).getLatest(project.id, 'script_approval');
      expect(approval?.version).toBe(4);
      expect(approval?.decision).toBe('approved');

      // Không dừng chờ duyệt: chạy thẳng qua cảnh đến hết quy trình.
      expect(new ApprovalsRepo(db).getLatest(project.id, 'storyboard_approval')?.decision).toBe('approved');
      expect(new ProjectsRepo(db).getById(project.id)?.status).toBe('done');
    } finally {
      db.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

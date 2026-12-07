import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ProjectCreateInputSchema } from '@shared/ipc-contract';
import {
  CreativeBrief,
  ProjectInput,
  SCHEMA_VERSION,
  SceneTypeId,
  Script,
  type Storyboard,
  type StoryboardScene,
} from '@shared/schemas';
import {
  algoTraceVerifier,
  inferPrimaryBigOClass,
  verifyAlgoSceneTrace,
} from '../src/main/agents/algoTraceVerifier';
import { evaluateScriptGuard, evaluateStoryboardGuard } from '../src/main/agents/guards';
import { openAppDatabase } from '../src/main/db/client';
import { IngestRepo } from '../src/main/db/repos/ingestRepo';
import { ProjectsRepo } from '../src/main/db/repos/projectsRepo';
import { SettingsRepo } from '../src/main/db/repos/settingsRepo';
import { buildProjectInputFromRepo } from '../src/main/ingest/buildInput';
import { segmentViWithEnglish } from '../src/main/media/englishSegments';
import { normalizeVi } from '../src/main/media/normalizeVi';
import { PipelineOrchestrator } from '../src/main/pipeline/orchestrator';
import { composeProjectHtml } from '../src/main/render/composeHtml';
import { generateMockSpeechWav } from '../src/main/render/mockAudio';
// @ts-expect-error -- runtime JS helper shared with composed browser scenes
import { formatTraceStepPresentation, resolveActiveStepIndex } from '../scenes/_shared/code-highlight.js';

function makeAlgorithmInput(
  overrides: Partial<ProjectInput> = {},
): ProjectInput {
  return ProjectInput.parse({
    schemaVersion: SCHEMA_VERSION,
    projectId: 'algo-proj-1',
    title: 'Giải thích Binary Search',
    language: 'vi',
    formats: ['16:9'],
    targetDurationSec: 60,
    purpose: 'algorithm',
    userBrief:
      'Giải thích thuật toán Binary Search trên mảng đã sắp xếp kèm ví dụ chạy từng bước và độ phức tạp Big-O.',
    facts: [],
    offer: {},
    audience: 'Sinh viên CNTT',
    tone: 'professional',
    brand: { primary: '#2563EB' },
    assets: [],
    warnings: [],
    ...overrides,
  });
}

describe('IT Algorithm Mode (purpose="algorithm")', () => {
  it('supports purpose="algorithm", extended durations (120s/180s), ALGO brief framework, and pedagogical beats', () => {
    const input120 = makeAlgorithmInput({ targetDurationSec: 120 });
    const input180 = makeAlgorithmInput({ targetDurationSec: 180 });
    expect(input120.purpose).toBe('algorithm');
    expect(input120.targetDurationSec).toBe(120);
    expect(input180.targetDurationSec).toBe(180);

    const parsedCreate180 = ProjectCreateInputSchema.parse({
      name: 'Dijkstra Shortest Path',
      language: 'vi',
      formats: ['16:9', '9:16'],
      durationSec: 180,
      tone: 'professional',
      themeId: 'clean-blue',
    });
    expect(parsedCreate180.durationSec).toBe(180);

    for (const sceneType of [
      'AlgoConceptIntro',
      'AlgoArrayTrace',
      'AlgoCodeTrace',
      'AlgoGraphTrace',
      'AlgoDpTable',
      'AlgoComplexitySummary',
    ] as const) {
      expect(SceneTypeId.options).toContain(sceneType);
    }

    const brief = CreativeBrief.parse({
      schemaVersion: SCHEMA_VERSION,
      audience: 'Sinh viên CNTT và kỹ sư phần mềm',
      painPoints: ['Tìm kiếm tuần tự duyệt hết mảng rất chậm khi dữ liệu lớn'],
      mainMessage: 'Binary Search giảm không gian tìm kiếm đi một nửa sau mỗi bước so sánh',
      usp: ['Ví dụ mảng [2, 5, 8, 12, 16, 23] tìm target = 16 chỉ mất 2 bước'],
      proof: ['Bước 1: L=0, R=5, mid=2 (arr[2]=8 < 16) -> L=3; Bước 2: mid=4 (arr[4]=16)'],
      framework: 'ALGO',
      hookIdea: 'Làm sao tìm một số trong một triệu phần tử chỉ với hai mươi phép so sánh?',
      structure: [
        { beat: 'hook', goal: 'Đặt câu hỏi mở đầu', approxSec: 6 },
        { beat: 'concept', goal: 'Ý tưởng chia đôi mảng đã sắp xếp', approxSec: 10 },
        { beat: 'trace', goal: 'Chạy từng bước L, R, mid', approxSec: 22 },
        { beat: 'code', goal: 'Giải thích mã Python', approxSec: 12 },
        { beat: 'complexity', goal: 'Phân tích thời gian O(log n) và bộ nhớ O(1)', approxSec: 6 },
        { beat: 'summary', goal: 'Tổng kết điều kiện áp dụng', approxSec: 4 },
      ],
      cta: 'Áp dụng ngay trên mảng đã sắp xếp',
      missingInfo: [],
    });
    expect(brief.framework).toBe('ALGO');

    // Verify SQLite ingest pipeline persists 120s and 180s algorithm inputs cleanly
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-algo-ingest');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });
    const db = openAppDatabase(':memory:');
    try {
      const projectsRepo = new ProjectsRepo(db);
      const ingestRepo = new IngestRepo(db);
      const proj = projectsRepo.create(
        {
          name: 'Quy hoạch động cơ bản',
          language: 'vi',
          formats: ['16:9'],
          durationSec: 120,
          tone: 'professional',
          themeId: 'clean-blue',
        },
        tmpRoot,
      );
      ingestRepo.upsertBriefInput({
        id: 'in-algo-1',
        projectId: proj.id,
        extractedText: 'Giải thích quy hoạch động bài toán leo cầu thang',
        meta: {},
      });
      const built = buildProjectInputFromRepo({
        project: proj,
        ingestRepo,
        input: {
          projectId: proj.id,
          purpose: 'algorithm',
          targetDurationSec: 180,
        },
      });
      expect(built.projectInput.purpose).toBe('algorithm');
      expect(built.projectInput.targetDurationSec).toBe(180);
    } finally {
      db.close();
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  }, 15_000);

  it('evaluates script guard in algorithm mode: allows CS acronyms, concrete trace numbers, longer lines, and flags raw code syntax', () => {
    const input = makeAlgorithmInput({ targetDurationSec: 30 });

    const validAlgoScript = Script.parse({
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      language: 'vi',
      version: 1,
      status: 'draft',
      estimatedSec: 30,
      lines: [
        {
          id: 'l1',
          beat: 'concept',
          text: 'Trong cấu trúc dữ liệu DSA, các thuật toán BFS, DFS, DP, BST, AVL và DAG rất phổ biến.',
          tags: [],
        },
        {
          id: 'l2',
          beat: 'trace',
          text: 'Giả sử mảng có 6 phần tử gồm 2, 5, 8, 12, 16, 23 và ta cần tìm số 16 ở chỉ số 4.',
          tags: [],
          onScreenHint: 'arr = [2, 5, 8, 12, 16, 23], target = 16',
        },
        {
          id: 'l3',
          beat: 'trace',
          text: 'Bước đầu tiên, con trỏ trái ở vị trí 0, con trỏ phải ở vị trí 5 nên phần tử giữa tại vị trí 2 có giá trị bằng 8.',
          tags: [],
          onScreenHint: 'L = 0, R = 5 -> mid = 2',
        },
        {
          id: 'l4',
          beat: 'code',
          text: 'Vì 8 nhỏ hơn 16 nên nửa bên trái bị loại bỏ, ta cập nhật con trỏ trái sang vị trí 3 để tìm tiếp trên RAM và CPU.',
          tags: [],
        },
        {
          id: 'l5',
          beat: 'summary',
          text: 'Nhờ cấu trúc FIFO, LIFO hoặc chia đôi như vậy, độ phức tạp giảm còn lô ga rít cơ số 2 của n.',
          tags: [],
        },
      ],
    });

    const cleanGuard = evaluateScriptGuard(validAlgoScript, input, {});
    expect(cleanGuard.unresolvedTerms).toEqual([]);
    expect(cleanGuard.issues.filter((i) => i.code === 'FACT_NOT_IN_INPUT')).toEqual([]);
    expect(cleanGuard.issues.filter((i) => i.code === 'LINE_TOO_LONG')).toEqual([]);
    expect(cleanGuard.issues.filter((i) => i.code === 'HOOK_BEAT_REQUIRED')).toEqual([]);
    expect(cleanGuard.issues.filter((i) => i.code === 'CTA_MISSING')).toEqual([]);

    // Raw code operators / indexing inside spoken text should trigger RAW_CODE_IN_SPEECH
    const rawCodeScript: Script = {
      ...validAlgoScript,
      lines: [
        validAlgoScript.lines[0]!,
        {
          id: 'l2',
          beat: 'code',
          text: 'Nếu arr[mid] <= target && left != right thì dịch con trỏ.',
          tags: [],
        },
        validAlgoScript.lines[4]!,
      ],
    };
    const rawGuard = evaluateScriptGuard(rawCodeScript, input, {});
    expect(rawGuard.issues.some((i) => i.code === 'RAW_CODE_IN_SPEECH' && i.lineId === 'l2')).toBe(
      true,
    );
  });

  it('deterministically validates Algo* trace invariants (pointers, code lines, graph nodes/edges, DP matrix, step alignment)', () => {
    const brokenArrayScene: StoryboardScene = {
      id: 'sc-arr',
      sceneType: 'AlgoArrayTrace',
      lineIds: ['l1', 'l2', 'l3', 'l4'],
      props: {
        title: 'Binary Search',
        items: [{ label: '2' }, { label: '5' }, { label: '8' }, { label: '12' }],
        steps: [
          {
            caption: 'Bước 1',
            values: ['2', '5'], // wrong length (2 !== 4)
            pointers: [
              { index: 0, name: 'L' },
              { index: 7, name: 'R' }, // out of bounds (7 >= 4)
            ],
          },
        ],
      },
      assetIds: [],
      transitionIn: 'fade',
    };
    const arrIssues = verifyAlgoSceneTrace(brokenArrayScene);
    const arrCodes = new Set(arrIssues.map((i) => i.code));
    expect(arrCodes.has('ALGO_ARRAY_VALUES_MISMATCH')).toBe(true);
    expect(arrCodes.has('ALGO_POINTER_OUT_OF_BOUNDS')).toBe(true);
    expect(arrCodes.has('ALGO_STEP_LINE_MISMATCH')).toBe(true);

    const brokenCodeScene: StoryboardScene = {
      id: 'sc-code',
      sceneType: 'AlgoCodeTrace',
      lineIds: ['l1'],
      props: {
        title: 'Python Code',
        language: 'python',
        codeLines: ['def bs(a, x):', '  l, r = 0, len(a) - 1', '  return -1'],
        steps: [{ activeLines: [0, 5], note: 'Line numbers out of 1..3' }],
      },
      assetIds: [],
      transitionIn: 'slide',
    };
    const codeIssues = verifyAlgoSceneTrace(brokenCodeScene);
    expect(codeIssues.some((i) => i.code === 'ALGO_CODE_LINE_OUT_OF_BOUNDS')).toBe(true);

    const brokenGraphScene: StoryboardScene = {
      id: 'sc-graph',
      sceneType: 'AlgoGraphTrace',
      lineIds: ['l1'],
      props: {
        title: 'BFS Graph',
        directed: true,
        nodes: [
          { id: 'A', label: 'A', x: 20, y: 30 },
          { id: 'B', label: 'B', x: 60, y: 30 },
        ],
        edges: [
          { from: 'A', to: 'B' },
          { from: 'B', to: 'Z' }, // missing node Z
        ],
        steps: [
          {
            caption: 'Visit A',
            nodeStates: { A: 'current', GHOST: 'visited' },
            activeEdges: [{ from: 'B', to: 'A', state: 'active' }], // reverse edge missing in directed graph
          },
        ],
      },
      assetIds: [],
      transitionIn: 'fade',
    };
    const graphIssues = algoTraceVerifier(brokenGraphScene);
    const graphCodes = new Set(graphIssues.map((i) => i.code));
    expect(graphCodes.has('ALGO_GRAPH_UNKNOWN_NODE')).toBe(true);
    expect(graphCodes.has('ALGO_GRAPH_UNKNOWN_EDGE')).toBe(true);

    const brokenDpScene: StoryboardScene = {
      id: 'sc-dp',
      sceneType: 'AlgoDpTable',
      lineIds: ['l1'],
      props: {
        title: 'DP Table',
        colHeaders: ['0', '1', '2'],
        rowHeaders: ['i=0', 'i=1'],
        steps: [
          {
            caption: 'Fill cell',
            cells: [['1', '1']], // only 1 row instead of 2, and 2 cols instead of 3
            highlights: [{ r: 4, c: 1, role: 'target' }],
          },
        ],
      },
      assetIds: [],
      transitionIn: 'fade',
    };
    const dpIssues = algoTraceVerifier(brokenDpScene);
    const dpCodes = new Set(dpIssues.map((i) => i.code));
    expect(dpCodes.has('ALGO_DP_DIMENSIONS_MISMATCH')).toBe(true);
    expect(dpCodes.has('ALGO_DP_CELL_OUT_OF_BOUNDS')).toBe(true);
  });

  it('allows AlgoConceptIntro -> multi-step Algo* -> AlgoComplexitySummary in evaluateStoryboardGuard', () => {
    const input = makeAlgorithmInput({ targetDurationSec: 60 });
    const script: Script = {
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      language: 'vi',
      version: 1,
      status: 'approved',
      approvedVersion: 1,
      estimatedSec: 60,
      lines: [
        { id: 'l1', beat: 'concept', text: 'Tìm kiếm nhị phân chia đôi mảng đã sắp xếp.', tags: [] },
        { id: 'l2', beat: 'trace', text: 'Bước một, kiểm tra phần tử giữa tại chỉ số hai bằng tám.', tags: [] },
        { id: 'l3', beat: 'trace', text: 'Bước hai, dịch biên trái sang ba và tìm thấy mười hai.', tags: [] },
        { id: 'l4', beat: 'code', text: 'Vòng lặp dừng ngay khi biên trái vượt biên phải.', tags: [] },
        { id: 'l5', beat: 'complexity', text: 'Thuật toán đạt thời gian lô ga rít và bộ nhớ hằng số.', tags: [] },
      ],
    };

    const validStoryboard: Storyboard = {
      schemaVersion: SCHEMA_VERSION,
      projectId: input.projectId,
      scriptVersion: 1,
      themeId: 'clean-blue',
      formats: ['16:9'],
      scenes: [
        {
          id: 's1',
          sceneType: 'AlgoConceptIntro',
          lineIds: ['l1'],
          props: {
            title: 'Binary Search (Tìm kiếm nhị phân)',
            subtitle: 'Chia đôi mảng đã sắp xếp ở mỗi bước so sánh',
            categoryBadge: 'DSA • Search',
            inputExample: 'arr = [2, 5, 8, 12, 16], x = 12',
            outputExample: 'index = 3',
            goalNote: 'Giảm từ O(n) xuống O(log n)',
          },
          assetIds: [],
          transitionIn: 'fade',
        },
        {
          id: 's2',
          sceneType: 'AlgoArrayTrace',
          lineIds: ['l2', 'l3'],
          minSec: 22,
          props: {
            title: 'Mô phỏng trên mảng đã sắp xếp',
            targetLabel: 'target = 12',
            items: [
              { label: '2', value: 2 },
              { label: '5', value: 5 },
              { label: '8', value: 8 },
              { label: '12', value: 12 },
              { label: '16', value: 16 },
            ],
            steps: [
              {
                caption: 'Bước 1: mid = 2, arr[2] = 8 < 12 -> dịch L = 3',
                states: ['default', 'default', 'compare', 'default', 'default'],
                pointers: [
                  { index: 0, name: 'L' },
                  { index: 2, name: 'mid' },
                  { index: 4, name: 'R' },
                ],
                statusBadge: '8 < 12',
              },
              {
                caption: 'Bước 2: mid = 3, arr[3] = 12 == target -> Tìm thấy!',
                states: ['eliminated', 'eliminated', 'eliminated', 'found', 'default'],
                pointers: [
                  { index: 3, name: 'L' },
                  { index: 3, name: 'mid' },
                  { index: 4, name: 'R' },
                ],
                statusBadge: 'Found idx=3',
              },
            ],
          },
          assetIds: [],
          transitionIn: 'slide',
        },
        {
          id: 's3',
          sceneType: 'AlgoCodeTrace',
          lineIds: ['l4'],
          props: {
            title: 'Cài đặt Binary Search (Python)',
            language: 'python',
            codeLines: [
              'def binary_search(arr, target):',
              '    left, right = 0, len(arr) - 1',
              '    while left <= right:',
              '        mid = (left + right) // 2',
              '        if arr[mid] == target:',
              '            return mid',
              '    return -1',
            ],
            steps: [
              {
                activeLines: [3, 4, 5],
                note: 'Lặp khi left <= right và kiểm tra phần tử giữa',
                vars: [
                  { name: 'left', value: '3' },
                  { name: 'mid', value: '3' },
                  { name: 'arr[mid]', value: '12' },
                ],
              },
            ],
          },
          assetIds: [],
          transitionIn: 'fade',
        },
        {
          id: 's4',
          sceneType: 'AlgoComplexitySummary',
          lineIds: ['l5'],
          props: {
            title: 'Độ phức tạp & Tổng kết',
            algorithmName: 'Binary Search',
            timeComplexity: 'O(log n)',
            spaceComplexity: 'O(1)',
            curveHighlight: 'O(log n)',
            takeaways: [
              'Yêu cầu bắt buộc: mảng phải được sắp xếp trước',
              'Tốc độ vượt trội khi truy vấn nhiều lần trên tập lớn',
            ],
          },
          assetIds: [],
          transitionIn: 'zoom',
        },
      ],
    };

    const sbIssues = evaluateStoryboardGuard(validStoryboard, script, input);
    expect(sbIssues).toEqual([]);
  });

  it('emits accurate scene-relative lineTimings in composeProjectHtml and syncs resolveActiveStepIndex', async () => {
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-algo-compose');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });

    try {
      const audioPath = path.join(tmpRoot, 'mix.wav');
      generateMockSpeechWav(audioPath, 14, [{ word: 'Binary', startMs: 100, endMs: 500 }]);

      const composed = await composeProjectHtml({
        workDir: tmpRoot,
        format: '16:9',
        storyboard: {
          schemaVersion: SCHEMA_VERSION,
          projectId: 'algo-compose-1',
          scriptVersion: 1,
          themeId: 'clean-blue',
          formats: ['16:9'],
          scenes: [
            {
              id: 's-intro',
              sceneType: 'AlgoConceptIntro',
              lineIds: ['l1'],
              props: {
                title: 'Binary Search',
                subtitle: 'Chia đôi mảng đã sắp xếp',
                categoryBadge: 'DSA',
              },
              assetIds: [],
              transitionIn: 'fade',
            },
            {
              id: 's-trace',
              sceneType: 'AlgoArrayTrace',
              lineIds: ['l2', 'l3', 'l4'],
              props: {
                title: 'Trace từng bước',
                items: [{ label: '2' }, { label: '5' }, { label: '8' }, { label: '12' }],
                steps: [
                  { caption: 'Step 1', pointers: [{ index: 1, name: 'mid' }] },
                  { caption: 'Step 2', pointers: [{ index: 2, name: 'mid' }] },
                  { caption: 'Step 3', pointers: [{ index: 3, name: 'mid' }] },
                ],
              },
              assetIds: [],
              transitionIn: 'slide',
            },
            {
              id: 's-outro',
              sceneType: 'AlgoComplexitySummary',
              lineIds: ['l5'],
              props: {
                title: 'Độ phức tạp',
                algorithmName: 'Binary Search',
                timeComplexity: 'O(log n)',
                spaceComplexity: 'O(1)',
                curveHighlight: 'O(log n)',
                takeaways: ['Mảng đã sắp xếp', 'Không tốn thêm bộ nhớ phụ'],
              },
              assetIds: [],
              transitionIn: 'fade',
            },
          ],
        },
        script: {
          schemaVersion: SCHEMA_VERSION,
          projectId: 'algo-compose-1',
          language: 'vi',
          version: 1,
          status: 'approved',
          approvedVersion: 1,
          estimatedSec: 14,
          lines: [
            { id: 'l1', beat: 'concept', text: 'Giới thiệu bài toán', tags: [] },
            { id: 'l2', beat: 'trace', text: 'Bước một kiểm tra giữa', tags: [] },
            { id: 'l3', beat: 'trace', text: 'Bước hai thu hẹp biên trái', tags: [] },
            { id: 'l4', beat: 'trace', text: 'Bước ba tìm thấy phần tử đích', tags: [] },
            { id: 'l5', beat: 'summary', text: 'Tổng kết độ phức tạp', tags: [] },
          ],
        },
        theme: {
          id: 'clean-blue',
          name: 'Clean Blue',
          primary: '#2563EB',
          secondary: '#0EA5E9',
          accent: '#F59E0B',
          background: '#F8FAFC',
          surface: '#FFFFFF',
          text: '#0F172A',
          textMuted: '#475569',
        },
        brand: { primary: '#2563EB' },
        voice: {
          mixedAudioPath: audioPath,
          perLine: {
            l1: {
              audioPath,
              startMs: 0,
              endMs: 2500,
              words: [{ word: 'Giới', startMs: 100, endMs: 600 }],
            },
            l2: {
              audioPath,
              startMs: 2750,
              endMs: 5750,
              words: [{ word: 'Bước', startMs: 2850, endMs: 3300 }],
            },
            l3: {
              audioPath,
              startMs: 6000,
              endMs: 9000,
              words: [{ word: 'Bước', startMs: 6100, endMs: 6500 }],
            },
            l4: {
              audioPath,
              startMs: 9250,
              endMs: 12000,
              words: [{ word: 'Bước', startMs: 9350, endMs: 9800 }],
            },
            l5: {
              audioPath,
              startMs: 12250,
              endMs: 14000,
              words: [{ word: 'Tổng', startMs: 12350, endMs: 12900 }],
            },
          },
        },
        assets: [],
        captions: { enabled: true, style: 'karaoke-pill' },
        lang: 'vi',
        fps: 30,
      });

      const themeCss = readFileSync(path.join(composed.dir, 'styles', 'theme.css'), 'utf8');
      expect(themeCss).toContain('--f-mono:');
      expect(themeCss).toContain('Be Vietnam Pro');

      const initSteps = [
        { caption: 'Khởi tạo mảng 7 phần tử [0..6]', statusBadge: 'Khởi tạo' },
        { caption: 'Bước 1: mid = 3, loại nửa trái' },
        { caption: 'Bước 2: mid = 4, tìm thấy đích' },
      ];
      expect(formatTraceStepPresentation(initSteps, 0, initSteps[0]!.caption, 'vi')).toEqual({
        badgeLabel: 'KHỞI TẠO',
        cleanText: 'Khởi tạo mảng 7 phần tử [0..6]',
        hasInitStep: true,
      });
      expect(formatTraceStepPresentation(initSteps, 1, initSteps[1]!.caption, 'vi')).toEqual({
        badgeLabel: 'BƯỚC 1 / 2',
        cleanText: 'mid = 3, loại nửa trái',
        hasInitStep: true,
      });

      const runtimeJs = readFileSync(path.join(composed.dir, 'scripts', 'timeline.js'), 'utf8');
      expect(runtimeJs).toContain('lineTimings: s.lineTimings || []');

      const indexHtml = readFileSync(composed.indexHtmlPath, 'utf8');
      const match = indexHtml.match(
        /<script id="scene-data" type="application\/json">([\s\S]*?)<\/script>/,
      );
      expect(match?.[1]).toBeTruthy();

      const payload = JSON.parse(match![1]!) as {
        scenes: Array<{
          id: string;
          startSec: number;
          endSec: number;
          durationSec: number;
          lineTimings: Array<{ lineId: string; index: number; startSec: number; endSec: number }>;
        }>;
      };

      const traceScene = payload.scenes.find((s) => s.id === 's-trace');
      expect(traceScene).toBeDefined();
      // Scene 1 ended at 2.5s -> s-trace starts at 2.5s and ends at 12.0s (duration = 9.5s)
      expect(traceScene!.startSec).toBeCloseTo(2.5, 3);
      expect(traceScene!.durationSec).toBeCloseTo(9.5, 3);
      expect(traceScene!.lineTimings).toHaveLength(3);

      expect(traceScene!.lineTimings[0]).toMatchObject({ lineId: 'l2', index: 0 });
      expect(traceScene!.lineTimings[0]!.startSec).toBeCloseTo(0.25, 3); // 2.75 - 2.50
      expect(traceScene!.lineTimings[0]!.endSec).toBeCloseTo(3.25, 3); // 5.75 - 2.50

      expect(traceScene!.lineTimings[1]).toMatchObject({ lineId: 'l3', index: 1 });
      expect(traceScene!.lineTimings[1]!.startSec).toBeCloseTo(3.5, 3); // 6.00 - 2.50
      expect(traceScene!.lineTimings[1]!.endSec).toBeCloseTo(6.5, 3); // 9.00 - 2.50

      expect(traceScene!.lineTimings[2]).toMatchObject({ lineId: 'l4', index: 2 });
      expect(traceScene!.lineTimings[2]!.startSec).toBeCloseTo(6.75, 3); // 9.25 - 2.50
      expect(traceScene!.lineTimings[2]!.endSec).toBeCloseTo(9.5, 3); // 12.00 - 2.50

      // Verify resolveActiveStepIndex advances 0 -> 1 -> 2 in exact sync with lineTimings
      const lts = traceScene!.lineTimings;
      const dur = traceScene!.durationSec;
      expect(resolveActiveStepIndex(3, 0.5, dur, lts)).toBe(0);
      expect(resolveActiveStepIndex(3, 3.6, dur, lts)).toBe(1);
      expect(resolveActiveStepIndex(3, 7.0, dur, lts)).toBe(2);
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('auto-approves and completes PipelineOrchestrator end-to-end in algorithm mode', async () => {
    const tmpRoot = path.resolve(process.cwd(), 'tmp', 'vitest-algo-orchestrator');
    rmSync(tmpRoot, { recursive: true, force: true });
    mkdirSync(tmpRoot, { recursive: true });

    const db = openAppDatabase(path.join(tmpRoot, 'app.db'));
    try {
      const settingsRepo = new SettingsRepo(db, 'vi');
      settingsRepo.set({
        projectsDir: path.join(tmpRoot, 'projects'),
        defaultCli: 'agy',
        voiceEngine: 'mock',
        reviewStoryboard: true,
        autoApproveAll: true,
      });

      const projectsRepo = new ProjectsRepo(db);
      const project = projectsRepo.create(
        {
          name: 'Binary Search Lecture',
          language: 'vi',
          formats: ['16:9'],
          durationSec: 15,
          tone: 'professional',
          themeId: 'clean-blue',
        },
        settingsRepo.get().projectsDir,
      );

      const input = makeAlgorithmInput({
        projectId: project.id,
        targetDurationSec: 15,
      });
      new IngestRepo(db).saveProjectInputArtifact({
        artifactId: 'pi-algo-orch',
        projectId: project.id,
        projectInput: input,
        inputHash: 'pi-algo-hash',
      });

      const fakeGenerateJson = async <T>({ agent }: { agent?: string }): Promise<T> => {
        if (agent === 'strategist') {
          const brief: CreativeBrief = {
            schemaVersion: SCHEMA_VERSION,
            audience: 'Sinh viên CNTT',
            painPoints: ['Tìm tuần tự chậm trên mảng lớn'],
            mainMessage: 'Chia đôi mảng đã sắp xếp ở mỗi bước',
            usp: ['Mảng [2, 5, 8, 12] tìm 8 chỉ mất 1 bước'],
            proof: ['mid = 1 -> 5 < 8 -> mid = 2 -> tìm thấy'],
            framework: 'ALGO',
            hookIdea: 'Tìm nhanh gấp bội với Binary Search',
            structure: [
              { beat: 'concept', goal: 'Ý tưởng', approxSec: 4 },
              { beat: 'trace', goal: 'Chạy từng bước', approxSec: 7 },
              { beat: 'summary', goal: 'Độ phức tạp', approxSec: 4 },
            ],
            cta: 'Áp dụng cho mảng đã sắp xếp',
            missingInfo: [],
          };
          return brief as T;
        }
        if (agent === 'scriptwriter') {
          const script: Script = {
            schemaVersion: SCHEMA_VERSION,
            projectId: project.id,
            language: 'vi',
            version: 1,
            status: 'draft',
            estimatedSec: 15,
            lines: [
              {
                id: 'l1',
                beat: 'concept',
                text: 'Trong DSA, tìm kiếm nhị phân chia đôi mảng đã sắp xếp sau mỗi bước.',
                tags: [],
              },
              {
                id: 'l2',
                beat: 'trace',
                text: 'Với mảng 2, 5, 8, 12, bước một kiểm tra vị trí 1 có giá trị 5 nhỏ hơn 8.',
                tags: [],
              },
              {
                id: 'l3',
                beat: 'trace',
                text: 'Bước hai dịch con trỏ trái sang vị trí 2 và tìm thấy ngay số 8.',
                tags: [],
              },
              {
                id: 'l4',
                beat: 'summary',
                text: 'Thuật toán chạy cực nhanh trên CPU và chỉ tốn bộ nhớ hằng số.',
                tags: [],
              },
            ],
          };
          return script as T;
        }
        return {
          needsScriptChange: null,
          scenes: [
            {
              id: 'sc1',
              sceneType: 'AlgoConceptIntro',
              lineIds: ['l1'],
              props: {
                title: 'Binary Search',
                subtitle: 'Chia đôi mảng đã sắp xếp',
                categoryBadge: 'DSA',
              },
              assetIds: [],
              transitionIn: 'fade',
            },
            {
              id: 'sc2',
              sceneType: 'AlgoArrayTrace',
              lineIds: ['l2', 'l3'],
              props: {
                title: 'Mô phỏng tìm số 8',
                items: [{ label: '2' }, { label: '5' }, { label: '8' }, { label: '12' }],
                steps: [
                  {
                    caption: 'mid=1 -> 5 < 8',
                    states: ['default', 'compare', 'default', 'default'],
                    pointers: [{ index: 1, name: 'mid' }],
                  },
                  {
                    caption: 'mid=2 -> 8 == 8',
                    states: ['eliminated', 'eliminated', 'found', 'default'],
                    pointers: [{ index: 2, name: 'mid' }],
                  },
                ],
              },
              assetIds: [],
              transitionIn: 'slide',
            },
            {
              id: 'sc3',
              sceneType: 'AlgoComplexitySummary',
              lineIds: ['l4'],
              props: {
                title: 'Tổng kết',
                algorithmName: 'Binary Search',
                timeComplexity: 'O(log n)',
                spaceComplexity: 'O(1)',
                curveHighlight: 'O(log n)',
                takeaways: ['Mảng đã sắp xếp', 'Bộ nhớ phụ O(1)'],
              },
              assetIds: [],
              transitionIn: 'fade',
            },
          ],
        } as T;
      };

      const orchestrator = new PipelineOrchestrator({
        db,
        skipLlmReview: true,
        skipRenderExecution: true,
        agentCtxOverrides: {
          generateJsonImpl: fakeGenerateJson as never,
        },
      });

      await orchestrator.start(project.id);
      const finished = projectsRepo.getById(project.id);
      expect(finished?.status).toBe('done');
    } finally {
      db.close();
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  }, 15_000);

  it('enforces QuickSort swap values, array states, Big-O curve highlight, and strict step-line alignment', () => {
    // 1. Missing/unchanged swap values & missing non-default array states -> major errors
    const missingSwapScene: StoryboardScene = {
      id: 'qs-arr-broken',
      sceneType: 'AlgoArrayTrace',
      lineIds: ['l1', 'l2', 'l3'],
      props: {
        title: 'Phân hoạch QuickSort',
        items: [{ label: '8' }, { label: '3' }, { label: '7' }, { label: '4' }],
        steps: [
          {
            caption: 'Khởi tạo mảng [8, 3, 7, 4], chọn pivot = 4',
            pointers: [{ index: 3, name: 'pivot' }],
          },
          {
            caption: '3 <= 4, hoán đổi 3 và 8',
            statusBadge: 'Swap 3 <-> 8',
            // values omitted on swap!
            pointers: [
              { index: 0, name: 'i' },
              { index: 1, name: 'j' },
            ],
          },
          {
            caption: 'Đưa chốt về đúng vị trí sau mốc i',
            values: ['8', '3', '7', '4'], // unchanged from prevValues!
            pointers: [{ index: 1, name: 'pivot' }],
          },
        ],
      },
      assetIds: [],
      transitionIn: 'fade',
    };
    const swapBrokenIssues = verifyAlgoSceneTrace(missingSwapScene);
    const swapValueIssues = swapBrokenIssues.filter((i) => i.code === 'ALGO_SWAP_MISSING_VALUES');
    expect(swapValueIssues).toHaveLength(2);
    expect(swapValueIssues.every((i) => i.severity === 'major')).toBe(true);
    expect(
      swapBrokenIssues.some(
        (i) => i.code === 'ALGO_ARRAY_STATES_MISSING' && i.severity === 'major',
      ),
    ).toBe(true);

    // 2. Valid QuickSort swap trace with post-swap values, negation skip step, and non-default states -> 0 issues
    const validQuickSortScene: StoryboardScene = {
      id: 'qs-arr-valid',
      sceneType: 'AlgoArrayTrace',
      lineIds: ['l1', 'l2', 'l3', 'l4'],
      props: {
        title: 'Phân hoạch QuickSort',
        items: [{ label: '8' }, { label: '3' }, { label: '7' }, { label: '4' }],
        steps: [
          {
            caption: 'Khởi tạo mảng [8, 3, 7, 4], chọn pivot = 4',
            states: ['default', 'default', 'default', 'active'],
            pointers: [{ index: 3, name: 'pivot' }],
          },
          {
            caption: '3 <= 4, hoán đổi 3 và 8',
            values: ['3', '8', '7', '4'],
            states: ['swap', 'swap', 'default', 'active'],
            pointers: [
              { index: 0, name: 'i' },
              { index: 1, name: 'j' },
            ],
          },
          {
            caption: '7 > 4 nên giữ nguyên, không đổi vị trí',
            states: ['default', 'default', 'compare', 'active'],
            pointers: [{ index: 2, name: 'j' }],
          },
          {
            caption: 'Đưa chốt về đúng vị trí tại chỉ số 1',
            values: ['3', '4', '7', '8'],
            states: ['default', 'sorted', 'default', 'default'],
            pointers: [{ index: 1, name: 'pivot' }],
          },
        ],
      },
      assetIds: [],
      transitionIn: 'slide',
    };
    expect(verifyAlgoSceneTrace(validQuickSortScene)).toEqual([]);

    // 3. Big-O curveHighlight vs primary timeComplexity guard
    expect(inferPrimaryBigOClass('O(n log n) / O(n²)')).toBe('O(n log n)');
    expect(inferPrimaryBigOClass('O((V + E) log V)')).toBe('O(n log n)');
    expect(inferPrimaryBigOClass('O(log n)')).toBe('O(log n)');
    expect(inferPrimaryBigOClass('O(n²)')).toBe('O(n^2)');
    expect(inferPrimaryBigOClass('O(n^2)')).toBe('O(n^2)');
    expect(inferPrimaryBigOClass('O(n)')).toBe('O(n)');
    expect(inferPrimaryBigOClass('O(1)')).toBe('O(1)');

    const badBigOScene: StoryboardScene = {
      id: 'qs-bigo-bad',
      sceneType: 'AlgoComplexitySummary',
      lineIds: ['l10'],
      props: {
        title: 'Độ phức tạp QuickSort',
        algorithmName: 'QuickSort',
        timeComplexity: 'O(n log n) / O(n²)',
        spaceComplexity: 'O(log n)',
        curveHighlight: 'O(log n)', // wrong: came from spaceComplexity!
        takeaways: ['Trung bình O(n log n)', 'Bộ nhớ ngăn xếp O(log n)'],
      },
      assetIds: [],
      transitionIn: 'fade',
    };
    const bigOIssues = verifyAlgoSceneTrace(badBigOScene);
    expect(
      bigOIssues.some((i) => i.code === 'ALGO_BIGO_CURVE_MISMATCH' && i.severity === 'major'),
    ).toBe(true);

    const omittedCurveScene: StoryboardScene = {
      ...badBigOScene,
      id: 'qs-bigo-omitted',
      props: {
        ...badBigOScene.props,
        curveHighlight: undefined,
      },
    };
    expect(
      verifyAlgoSceneTrace(omittedCurveScene).some(
        (i) => i.code === 'ALGO_BIGO_CURVE_MISMATCH' && i.severity === 'major',
      ),
    ).toBe(true);

    const goodBigOScene: StoryboardScene = {
      ...badBigOScene,
      id: 'qs-bigo-good',
      props: {
        ...badBigOScene.props,
        curveHighlight: 'O(n log n)',
      },
    };
    expect(verifyAlgoSceneTrace(goodBigOScene)).toEqual([]);

    // 4. ALGO_STEP_LINE_MISMATCH is major when steps.length > lineIds.length (even diff === 1)
    const droppedStepCodeScene: StoryboardScene = {
      id: 'qs-code-6on5',
      sceneType: 'AlgoCodeTrace',
      lineIds: ['l5', 'l6', 'l7', 'l8', 'l9'],
      props: {
        title: 'Code QuickSort Python',
        language: 'python',
        codeLines: [
          'def quicksort(arr):',
          '    if len(arr) <= 1: return arr',
          '    pivot = arr[-1]',
          '    left = [x for x in arr[:-1] if x <= pivot]',
          '    right = [x for x in arr[:-1] if x > pivot]',
          '    return quicksort(left) + [pivot] + quicksort(right)',
        ],
        steps: [
          { activeLines: [1], note: 'Bước 1' },
          { activeLines: [2], note: 'Bước 2' },
          { activeLines: [3], note: 'Bước 3' },
          { activeLines: [4], note: 'Bước 4' },
          { activeLines: [5], note: 'Bước 5' },
          { activeLines: [6], note: 'Bước 6' },
        ],
      },
      assetIds: [],
      transitionIn: 'fade',
    };
    const codeStepIssues = verifyAlgoSceneTrace(droppedStepCodeScene);
    expect(
      codeStepIssues.some((i) => i.code === 'ALGO_STEP_LINE_MISMATCH' && i.severity === 'major'),
    ).toBe(true);

    // 5. resolveActiveStepIndex still reaches final step (6/6, index 5) even if steps.length > lineTimings.length
    const fiveLineTimings = [
      { lineId: 'l5', index: 0, startSec: 0.2, endSec: 2.2 },
      { lineId: 'l6', index: 1, startSec: 2.4, endSec: 4.4 },
      { lineId: 'l7', index: 2, startSec: 4.6, endSec: 6.6 },
      { lineId: 'l8', index: 3, startSec: 6.8, endSec: 8.8 },
      { lineId: 'l9', index: 4, startSec: 9.0, endSec: 11.2 },
    ];
    const sceneDuration = 12.0;
    expect(resolveActiveStepIndex(6, 0.2, sceneDuration, fiveLineTimings)).toBe(0);
    expect(resolveActiveStepIndex(6, 6.0, sceneDuration, fiveLineTimings)).toBeGreaterThanOrEqual(2);
    expect(resolveActiveStepIndex(6, 10.6, sceneDuration, fiveLineTimings)).toBe(5);
    expect(resolveActiveStepIndex(6, 11.6, sceneDuration, fiveLineTimings)).toBe(5);
  });

  it('normalizes Big-O and punctuated Python/QuickSort cleanly for Vietnamese TTS', () => {
    const bigOLine = 'Về Big-O, thời gian trung bình của QuickSort là n log n.';
    const bigONorm = normalizeVi(bigOLine);
    expect(bigONorm.spokenText).toContain('bích ô');
    expect(bigONorm.spokenText.toLowerCase()).not.toMatch(/\bbíc\b/);
    expect(bigONorm.spokenText.toLowerCase()).not.toContain('bí-sê');

    const bigOSeg = segmentViWithEnglish(bigOLine);
    expect(bigOSeg.spokenText).toContain('bích ô');
    expect(bigOSeg.segments.some((s) => s.lang === 'en' && s.text.includes('QuickSort'))).toBe(true);
    expect(bigOSeg.segments.some((s) => s.lang === 'vi' && s.text.includes('bích ô'))).toBe(true);

    const pythonCommaLine = 'Trong Python, hàm QuickSort bắt đầu bằng điều kiện dừng.';
    const pythonPlainLine =
      'Hãy lưu lại video này để tự viết lại QuickSort bằng Python khi cần ôn tập.';
    const pyCommaNorm = normalizeVi(pythonCommaLine);
    const pyPlainNorm = normalizeVi(pythonPlainLine);
    expect(pyCommaNorm.spokenText).toContain('pai-thần');
    expect(pyPlainNorm.spokenText).toContain('pai-thần');

    const pyCommaSeg = segmentViWithEnglish(pythonCommaLine);
    expect(pyCommaSeg.spokenText).toContain('pai-thần');
    expect(pyCommaSeg.segments.some((s) => s.lang === 'vi' && s.text.includes('pai-thần'))).toBe(
      true,
    );
    expect(pyCommaSeg.segments.some((s) => s.lang === 'en' && s.text.includes('QuickSort'))).toBe(
      true,
    );

    // Punctuated English tech term like "QuickSort," must still segment as English
    const punctEnSeg = segmentViWithEnglish('Với QuickSort, ta chọn một phần tử làm chốt.');
    expect(punctEnSeg.segments.some((s) => s.lang === 'en' && /QuickSort/.test(s.text))).toBe(true);
  });
});

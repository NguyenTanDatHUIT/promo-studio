import type { SceneTypeId, Script, Storyboard, StoryboardScene } from '@shared/schemas/script-storyboard';
import type { I18nKey } from '../../i18n';

export interface SceneCatalogEntry {
  id: SceneTypeId;
  nameKey: I18nKey;
  descKey: I18nKey;
  minSec: number;
  defaultProps: Record<string, unknown>;
}

export const SCENE_CATALOG: readonly SceneCatalogEntry[] = [
  {
    id: 'HookTitle',
    nameKey: 'studio.catalog.HookTitle.name',
    descKey: 'studio.catalog.HookTitle.desc',
    minSec: 3,
    defaultProps: { headline: 'Giải pháp nổi bật', kicker: 'MỚI' },
  },
  {
    id: 'ProblemPain',
    nameKey: 'studio.catalog.ProblemPain.name',
    descKey: 'studio.catalog.ProblemPain.desc',
    minSec: 4,
    defaultProps: { title: 'Vấn đề thường gặp', points: ['Tốn thời gian', 'Thiếu hiệu quả'] },
  },
  {
    id: 'ProductHero',
    nameKey: 'studio.catalog.ProductHero.name',
    descKey: 'studio.catalog.ProductHero.desc',
    minSec: 4,
    defaultProps: { productName: 'Sản phẩm chính', tagline: 'Nhanh gọn và tin cậy', assetId: 'hero', badge: 'Nổi bật' },
  },
  {
    id: 'FeatureTriplet',
    nameKey: 'studio.catalog.FeatureTriplet.name',
    descKey: 'studio.catalog.FeatureTriplet.desc',
    minSec: 5,
    defaultProps: {
      title: 'Điểm nổi bật',
      items: [
        { label: 'Nhanh chóng', detail: 'Tiết kiệm thời gian', icon: 'sparkles' },
        { label: 'Bền bỉ', detail: 'An tâm sử dụng', icon: 'check' },
      ],
    },
  },
  {
    id: 'BeforeAfter',
    nameKey: 'studio.catalog.BeforeAfter.name',
    descKey: 'studio.catalog.BeforeAfter.desc',
    minSec: 4,
    defaultProps: { beforeLabel: 'Trước', afterLabel: 'Sau', beforeAssetId: 'before', afterAssetId: 'after', caption: 'So sánh thực tế' },
  },
  {
    id: 'ScreenshotShowcase',
    nameKey: 'studio.catalog.ScreenshotShowcase.name',
    descKey: 'studio.catalog.ScreenshotShowcase.desc',
    minSec: 4,
    defaultProps: { assetId: 'screen', caption: 'Giao diện trực quan', device: 'browser' },
  },
  {
    id: 'StatCounter',
    nameKey: 'studio.catalog.StatCounter.name',
    descKey: 'studio.catalog.StatCounter.desc',
    minSec: 3,
    defaultProps: { value: '99', suffix: '%', label: 'Khách hàng hài lòng' },
  },
  {
    id: 'Testimonial',
    nameKey: 'studio.catalog.Testimonial.name',
    descKey: 'studio.catalog.Testimonial.desc',
    minSec: 5,
    defaultProps: { quote: 'Rất dễ dùng và hiệu quả rõ rệt.', author: 'Minh Anh', role: 'Khách hàng' },
  },
  {
    id: 'PricingOffer',
    nameKey: 'studio.catalog.PricingOffer.name',
    descKey: 'studio.catalog.PricingOffer.desc',
    minSec: 4,
    defaultProps: { price: '3.990.000đ', oldPrice: '4.500.000đ', discountBadge: 'Ưu đãi', note: 'Bảo hành chính hãng' },
  },
  {
    id: 'StepsHowItWorks',
    nameKey: 'studio.catalog.StepsHowItWorks.name',
    descKey: 'studio.catalog.StepsHowItWorks.desc',
    minSec: 5,
    defaultProps: {
      title: 'Cách sử dụng',
      steps: [
        { label: 'Bước 1', detail: 'Chuẩn bị nhanh' },
        { label: 'Bước 2', detail: 'Hoàn tất ngay' },
      ],
    },
  },
  {
    id: 'LogoReveal',
    nameKey: 'studio.catalog.LogoReveal.name',
    descKey: 'studio.catalog.LogoReveal.desc',
    minSec: 3,
    defaultProps: { logoAssetId: 'logo', tagline: 'Thương hiệu đồng hành' },
  },
  {
    id: 'CtaEndcard',
    nameKey: 'studio.catalog.CtaEndcard.name',
    descKey: 'studio.catalog.CtaEndcard.desc',
    minSec: 4,
    defaultProps: { cta: 'Đặt mua ngay', contact: '0901234567', badge: 'Hôm nay' },
  },
  {
    id: 'AlgoConceptIntro',
    nameKey: 'studio.catalog.AlgoConceptIntro.name',
    descKey: 'studio.catalog.AlgoConceptIntro.desc',
    minSec: 5,
    defaultProps: {
      title: 'Tìm kiếm nhị phân (Binary Search)',
      subtitle: 'Chia đôi mảng đã sắp xếp để tìm phần tử nhanh vượt trội',
      categoryBadge: 'DSA • Tìm kiếm',
      inputExample: 'arr = [2, 5, 8, 12, 16], target = 12',
      outputExample: 'index = 3',
      goalNote: 'Giảm một nửa không gian tìm kiếm sau mỗi bước',
    },
  },
  {
    id: 'AlgoArrayTrace',
    nameKey: 'studio.catalog.AlgoArrayTrace.name',
    descKey: 'studio.catalog.AlgoArrayTrace.desc',
    minSec: 6,
    defaultProps: {
      title: 'Binary Search trên mảng tăng dần',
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
          caption: 'Đặt L = 0, R = 4, xét mid = 2 có giá trị 8 nhỏ hơn 12',
          states: ['default', 'default', 'compare', 'default', 'default'],
          pointers: [
            { index: 0, name: 'L' },
            { index: 2, name: 'mid' },
            { index: 4, name: 'R' },
          ],
          statusBadge: 'Bước 1',
        },
        {
          caption: 'Dịch L = 3, xét mid = 3 gặp đúng phần tử 12 cần tìm',
          states: ['eliminated', 'eliminated', 'eliminated', 'found', 'default'],
          pointers: [
            { index: 3, name: 'L/mid' },
            { index: 4, name: 'R' },
          ],
          statusBadge: 'Tìm thấy',
        },
      ],
    },
  },
  {
    id: 'AlgoCodeTrace',
    nameKey: 'studio.catalog.AlgoCodeTrace.name',
    descKey: 'studio.catalog.AlgoCodeTrace.desc',
    minSec: 6,
    defaultProps: {
      title: 'Mã nguồn Binary Search',
      language: 'python',
      codeLines: [
        'def binary_search(arr, target):',
        '    left, right = 0, len(arr) - 1',
        '    while left <= right:',
        '        mid = (left + right) // 2',
        '        if arr[mid] == target: return mid',
        '        elif arr[mid] < target: left = mid + 1',
        '        else: right = mid - 1',
        '    return -1',
      ],
      steps: [
        {
          activeLines: [2, 4],
          note: 'Khởi tạo biên left, right và tính vị trí giữa mid',
          vars: [
            { name: 'left', value: '0' },
            { name: 'right', value: '4' },
            { name: 'mid', value: '2' },
          ],
        },
        {
          activeLines: [5],
          note: 'Khi arr[mid] khớp target, trả về ngay chỉ số mid',
          vars: [
            { name: 'mid', value: '3' },
            { name: 'arr[mid]', value: '12' },
          ],
        },
      ],
    },
  },
  {
    id: 'AlgoGraphTrace',
    nameKey: 'studio.catalog.AlgoGraphTrace.name',
    descKey: 'studio.catalog.AlgoGraphTrace.desc',
    minSec: 6,
    defaultProps: {
      title: 'Duyệt đồ thị theo chiều rộng (BFS)',
      directed: false,
      auxTitle: 'Queue',
      nodes: [
        { id: 'A', label: 'A', x: 24, y: 34, sublabel: 'd=0' },
        { id: 'B', label: 'B', x: 54, y: 24, sublabel: 'd=1' },
        { id: 'C', label: 'C', x: 54, y: 66, sublabel: 'd=1' },
        { id: 'D', label: 'D', x: 80, y: 45, sublabel: 'd=2' },
      ],
      edges: [
        { from: 'A', to: 'B' },
        { from: 'A', to: 'C' },
        { from: 'B', to: 'D' },
        { from: 'C', to: 'D' },
      ],
      steps: [
        {
          caption: 'Xuất phát từ đỉnh A, thêm các đỉnh kề B và C vào Queue',
          nodeStates: { A: 'current', B: 'frontier', C: 'frontier', D: 'default' },
          activeEdges: [
            { from: 'A', to: 'B', state: 'active' },
            { from: 'A', to: 'C', state: 'active' },
          ],
          auxItems: ['B', 'C'],
        },
        {
          caption: 'Lấy B khỏi Queue và mở rộng tới đỉnh D ở lớp kế tiếp',
          nodeStates: { A: 'visited', B: 'current', C: 'frontier', D: 'frontier' },
          activeEdges: [{ from: 'B', to: 'D', state: 'active' }],
          auxItems: ['C', 'D'],
        },
      ],
    },
  },
  {
    id: 'AlgoDpTable',
    nameKey: 'studio.catalog.AlgoDpTable.name',
    descKey: 'studio.catalog.AlgoDpTable.desc',
    minSec: 6,
    defaultProps: {
      title: 'Bảng quy hoạch động Climbing Stairs',
      formula: 'dp[i] = dp[i - 1] + dp[i - 2]',
      colHeaders: ['i=0', 'i=1', 'i=2', 'i=3', 'i=4'],
      rowHeaders: ['dp[i]'],
      steps: [
        {
          caption: 'Khởi tạo trạng thái cơ sở dp[0] = 1 và dp[1] = 1',
          cells: [['1', '1', '', '', '']],
          highlights: [
            { r: 0, c: 0, role: 'done' },
            { r: 0, c: 1, role: 'done' },
          ],
        },
        {
          caption: 'Cộng dồn hai ô trước để điền tới dp[4] = 5',
          cells: [['1', '1', '2', '3', '5']],
          highlights: [
            { r: 0, c: 2, role: 'source' },
            { r: 0, c: 3, role: 'source' },
            { r: 0, c: 4, role: 'target' },
          ],
        },
      ],
    },
  },
  {
    id: 'AlgoComplexitySummary',
    nameKey: 'studio.catalog.AlgoComplexitySummary.name',
    descKey: 'studio.catalog.AlgoComplexitySummary.desc',
    minSec: 5,
    defaultProps: {
      title: 'Tổng kết hiệu năng thuật toán',
      algorithmName: 'Binary Search',
      timeComplexity: 'O(log n)',
      spaceComplexity: 'O(1)',
      curveHighlight: 'O(log n)',
      takeaways: [
        'Yêu cầu dữ liệu đầu vào đã được sắp xếp',
        'Một triệu phần tử chỉ mất tối đa khoảng 20 bước chia đôi',
      ],
    },
  },
] as const;

export function getCatalogEntry(sceneType: SceneTypeId): SceneCatalogEntry {
  return SCENE_CATALOG.find((e) => e.id === sceneType) ?? SCENE_CATALOG[0]!;
}

export function buildDefaultScene(
  sceneType: SceneTypeId,
  fallbackLineId: string,
  index: number,
): StoryboardScene {
  const entry = getCatalogEntry(sceneType);
  return {
    id: `sc-${Date.now().toString(36)}-${index + 1}`,
    sceneType,
    lineIds: [fallbackLineId],
    props: structuredClone(entry.defaultProps),
    assetIds: [],
    transitionIn: 'fade',
    minSec: entry.minSec,
  };
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface TimelineSegment {
  id: string;
  startSec: number;
  durationSec: number;
  pctLeft: number;
  pctWidth: number;
}

export interface TimelineComputation {
  totalSec: number;
  sceneSegments: TimelineSegment[];
  voiceSegments: TimelineSegment[];
}

export function computeTimelineLayout(
  storyboard: Storyboard,
  script: Script | null,
  targetDurationSec: number,
): TimelineComputation {
  const rawDurations = storyboard.scenes.map((s) => Math.max(2, s.minSec ?? 4));
  const rawSum = rawDurations.reduce((a, b) => a + b, 0);
  const totalSec = Math.max(targetDurationSec, rawSum, 6);

  let cursor = 0;
  const sceneSegments: TimelineSegment[] = storyboard.scenes.map((scene, idx) => {
    const dur = (rawDurations[idx]! / rawSum) * totalSec;
    const seg: TimelineSegment = {
      id: scene.id,
      startSec: cursor,
      durationSec: dur,
      pctLeft: (cursor / totalSec) * 100,
      pctWidth: (dur / totalSec) * 100,
    };
    cursor += dur;
    return seg;
  });

  const lines = script?.lines ?? [];
  const voiceSegments: TimelineSegment[] = [];
  if (lines.length > 0) {
    const weights = lines.map((l) => Math.max(3, l.text.trim().split(/\s+/).length));
    const weightSum = weights.reduce((a, b) => a + b, 0);
    let vCursor = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const dur = (weights[i]! / weightSum) * totalSec;
      voiceSegments.push({
        id: line.id,
        startSec: vCursor,
        durationSec: dur,
        pctLeft: (vCursor / totalSec) * 100,
        pctWidth: (dur / totalSec) * 100,
      });
      vCursor += dur;
    }
  }

  return { totalSec, sceneSegments, voiceSegments };
}

export function extractSceneSummaryProps(scene: StoryboardScene): { title: string; subtitle: string } {
  const p = scene.props;
  const titleCandidate =
    p.headline ??
    p.productName ??
    p.title ??
    p.algorithmName ??
    p.price ??
    p.value ??
    p.cta ??
    p.quote ??
    p.beforeLabel ??
    scene.sceneType;

  let firstStepText = '';
  if (Array.isArray(p.steps) && p.steps.length > 0) {
    const firstStep = p.steps[0];
    if (firstStep && typeof firstStep === 'object') {
      const stepObj = firstStep as Record<string, unknown>;
      const stepHint = stepObj.caption ?? stepObj.note ?? stepObj.label;
      if (typeof stepHint === 'string') {
        firstStepText = stepHint;
      }
    }
  }

  const complexitySub =
    typeof p.timeComplexity === 'string' && typeof p.spaceComplexity === 'string'
      ? `${typeof p.algorithmName === 'string' && p.algorithmName ? `${p.algorithmName} · ` : ''}Time ${p.timeComplexity} · Space ${p.spaceComplexity}`
      : null;

  const subCandidate =
    complexitySub ??
    p.subtitle ??
    p.targetLabel ??
    p.formula ??
    p.categoryBadge ??
    p.kicker ??
    p.tagline ??
    p.label ??
    p.caption ??
    p.contact ??
    p.note ??
    p.author ??
    (firstStepText || '');

  return {
    title:
      typeof titleCandidate === 'string' || typeof titleCandidate === 'number'
        ? String(titleCandidate)
        : scene.sceneType,
    subtitle: typeof subCandidate === 'string' ? subCandidate : '',
  };
}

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
    p.headline ?? p.productName ?? p.title ?? p.price ?? p.value ?? p.cta ?? p.quote ?? p.beforeLabel ?? scene.sceneType;
  const subCandidate =
    p.kicker ?? p.tagline ?? p.label ?? p.caption ?? p.contact ?? p.note ?? p.author ?? '';
  return {
    title: typeof titleCandidate === 'string' || typeof titleCandidate === 'number' ? String(titleCandidate) : scene.sceneType,
    subtitle: typeof subCandidate === 'string' ? subCandidate : '',
  };
}

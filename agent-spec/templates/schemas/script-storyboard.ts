import { z } from 'zod';
import { Lang, AspectRatio, SCHEMA_VERSION } from './common';

/** Thẻ nhấn nhá trung lập — chỉ lớp provider mới đổi sang SSML/dấu câu. */
export const SpeechTag = z.discriminatedUnion('t', [
  z.object({ t: z.literal('pause'), ms: z.number().int().min(100).max(1500) }),
  z.object({ t: z.literal('emphasis'), word: z.string(), level: z.enum(['moderate', 'strong']).default('moderate') }),
  z.object({ t: z.literal('rate'), value: z.enum(['slow', 'normal', 'fast']) }),
]);
export type SpeechTag = z.infer<typeof SpeechTag>;

export const ScriptLine = z.object({
  id: z.string(),                                   // "s1", "s2"...
  beat: z.enum(['hook', 'problem', 'solution', 'features', 'proof', 'offer', 'cta']),
  text: z.string().min(1).max(220),                 // lời đọc (chưa chuẩn hóa phát âm)
  tags: z.array(SpeechTag).default([]),
  onScreenHint: z.string().max(80).optional(),      // gợi ý chữ trên màn hình
});
export type ScriptLine = z.infer<typeof ScriptLine>;

export const Script = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projectId: z.string(),
  language: Lang,
  version: z.number().int().min(1),                 // tăng mỗi lần sửa
  status: z.enum(['draft', 'reviewed', 'approved']),
  approvedVersion: z.number().int().optional(),     // khớp `version` mới được chạy voice/render
  lines: z.array(ScriptLine).min(3),
  estimatedSec: z.number().positive(),
});
export type Script = z.infer<typeof Script>;

/** Mỗi sceneType có props riêng (khai báo đầy đủ trong scenes/<Name>/schema.ts).
 *  Ở đây chỉ khung chung; storyboarder phải dùng discriminatedUnion sinh từ thư viện cảnh. */
export const SceneTypeId = z.enum([
  'HookTitle', 'ProblemPain', 'ProductHero', 'FeatureTriplet', 'BeforeAfter',
  'ScreenshotShowcase', 'StatCounter', 'Testimonial', 'PricingOffer',
  'StepsHowItWorks', 'LogoReveal', 'CtaEndcard',
]);
export type SceneTypeId = z.infer<typeof SceneTypeId>;

export const StoryboardScene = z.object({
  id: z.string(),
  sceneType: SceneTypeId,
  lineIds: z.array(z.string()).min(1),              // các ScriptLine được đọc trong cảnh này
  props: z.record(z.unknown()),                     // kiểm lại bằng schema riêng của sceneType
  assetIds: z.array(z.string()).default([]),
  transitionIn: z.enum(['cut', 'fade', 'slide', 'zoom', 'wipe']).default('fade'),
  minSec: z.number().positive().optional(),
});
export type StoryboardScene = z.infer<typeof StoryboardScene>;

export const Storyboard = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projectId: z.string(),
  scriptVersion: z.number().int(),                  // storyboard gắn với đúng phiên bản kịch bản
  themeId: z.string(),
  formats: z.array(AspectRatio).min(1),
  scenes: z.array(StoryboardScene).min(3),
});
export type Storyboard = z.infer<typeof Storyboard>;

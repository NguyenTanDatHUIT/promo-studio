import { z } from 'zod';
import { Lang, AspectRatio, SCHEMA_VERSION } from './common';

export const SpeechTag = z.discriminatedUnion('t', [
  z.object({ t: z.literal('pause'), ms: z.number().int().min(100).max(1500) }),
  z.object({ t: z.literal('emphasis'), word: z.string(), level: z.enum(['moderate', 'strong']).default('moderate') }),
  z.object({ t: z.literal('rate'), value: z.enum(['slow', 'normal', 'fast']) }),
]);
export type SpeechTag = z.infer<typeof SpeechTag>;

export const ScriptLine = z.object({
  id: z.string(),
  beat: z.enum([
    'hook',
    'problem',
    'solution',
    'features',
    'proof',
    'offer',
    'cta',
    'concept',
    'trace',
    'code',
    'complexity',
    'summary',
  ]),
  text: z.string().min(1).max(260),
  tags: z.array(SpeechTag).default([]),
  onScreenHint: z.string().max(96).optional(),
});
export type ScriptLine = z.infer<typeof ScriptLine>;

export const Script = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projectId: z.string(),
  language: Lang,
  version: z.number().int().min(1),
  status: z.enum(['draft', 'reviewed', 'approved']),
  approvedVersion: z.number().int().optional(),
  lines: z.array(ScriptLine).min(3),
  estimatedSec: z.number().positive(),
});
export type Script = z.infer<typeof Script>;

export const SceneTypeId = z.enum([
  'HookTitle', 'ProblemPain', 'ProductHero', 'FeatureTriplet', 'BeforeAfter',
  'ScreenshotShowcase', 'StatCounter', 'Testimonial', 'PricingOffer',
  'StepsHowItWorks', 'LogoReveal', 'CtaEndcard',
  'AlgoConceptIntro', 'AlgoArrayTrace', 'AlgoCodeTrace',
  'AlgoGraphTrace', 'AlgoDpTable', 'AlgoComplexitySummary',
]);
export type SceneTypeId = z.infer<typeof SceneTypeId>;

export const StoryboardScene = z.object({
  id: z.string(),
  sceneType: SceneTypeId,
  lineIds: z.array(z.string()).min(1),
  props: z.record(z.unknown()),
  assetIds: z.array(z.string()).default([]),
  transitionIn: z.enum(['cut', 'fade', 'slide', 'zoom', 'wipe']).default('fade'),
  minSec: z.number().positive().optional(),
});
export type StoryboardScene = z.infer<typeof StoryboardScene>;

export const Storyboard = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projectId: z.string(),
  scriptVersion: z.number().int(),
  themeId: z.string(),
  formats: z.array(AspectRatio).min(1),
  scenes: z.array(StoryboardScene).min(3),
});
export type Storyboard = z.infer<typeof Storyboard>;

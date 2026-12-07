import type { ZodType } from 'zod';
import type { SceneTypeId } from '@shared/schemas';
import { PropsSchema as AlgoArrayTraceSchema, SCENE_META as AlgoArrayTraceMeta } from '../../../scenes/AlgoArrayTrace/schema';
import { PropsSchema as AlgoCodeTraceSchema, SCENE_META as AlgoCodeTraceMeta } from '../../../scenes/AlgoCodeTrace/schema';
import { PropsSchema as AlgoComplexitySummarySchema, SCENE_META as AlgoComplexitySummaryMeta } from '../../../scenes/AlgoComplexitySummary/schema';
import { PropsSchema as AlgoConceptIntroSchema, SCENE_META as AlgoConceptIntroMeta } from '../../../scenes/AlgoConceptIntro/schema';
import { PropsSchema as AlgoDpTableSchema, SCENE_META as AlgoDpTableMeta } from '../../../scenes/AlgoDpTable/schema';
import { PropsSchema as AlgoGraphTraceSchema, SCENE_META as AlgoGraphTraceMeta } from '../../../scenes/AlgoGraphTrace/schema';
import { PropsSchema as BeforeAfterSchema, SCENE_META as BeforeAfterMeta } from '../../../scenes/BeforeAfter/schema';
import { PropsSchema as CtaEndcardSchema, SCENE_META as CtaEndcardMeta } from '../../../scenes/CtaEndcard/schema';
import { PropsSchema as FeatureTripletSchema, SCENE_META as FeatureTripletMeta } from '../../../scenes/FeatureTriplet/schema';
import { PropsSchema as HookTitleSchema, SCENE_META as HookTitleMeta } from '../../../scenes/HookTitle/schema';
import { PropsSchema as LogoRevealSchema, SCENE_META as LogoRevealMeta } from '../../../scenes/LogoReveal/schema';
import { PropsSchema as PricingOfferSchema, SCENE_META as PricingOfferMeta } from '../../../scenes/PricingOffer/schema';
import { PropsSchema as ProblemPainSchema, SCENE_META as ProblemPainMeta } from '../../../scenes/ProblemPain/schema';
import { PropsSchema as ProductHeroSchema, SCENE_META as ProductHeroMeta } from '../../../scenes/ProductHero/schema';
import { PropsSchema as ScreenshotShowcaseSchema, SCENE_META as ScreenshotShowcaseMeta } from '../../../scenes/ScreenshotShowcase/schema';
import { PropsSchema as StatCounterSchema, SCENE_META as StatCounterMeta } from '../../../scenes/StatCounter/schema';
import { PropsSchema as StepsHowItWorksSchema, SCENE_META as StepsHowItWorksMeta } from '../../../scenes/StepsHowItWorks/schema';
import { PropsSchema as TestimonialSchema, SCENE_META as TestimonialMeta } from '../../../scenes/Testimonial/schema';
import type { SceneMeta } from '../../../scenes/_shared/schemaHelpers';

export interface SceneRegistryEntry {
  schema: ZodType<unknown>;
  meta: SceneMeta;
}

export const SCENE_REGISTRY: Record<SceneTypeId, SceneRegistryEntry> = {
  HookTitle: { schema: HookTitleSchema, meta: HookTitleMeta },
  ProblemPain: { schema: ProblemPainSchema, meta: ProblemPainMeta },
  ProductHero: { schema: ProductHeroSchema, meta: ProductHeroMeta },
  FeatureTriplet: { schema: FeatureTripletSchema, meta: FeatureTripletMeta },
  BeforeAfter: { schema: BeforeAfterSchema, meta: BeforeAfterMeta },
  ScreenshotShowcase: { schema: ScreenshotShowcaseSchema, meta: ScreenshotShowcaseMeta },
  StatCounter: { schema: StatCounterSchema, meta: StatCounterMeta },
  Testimonial: { schema: TestimonialSchema, meta: TestimonialMeta },
  PricingOffer: { schema: PricingOfferSchema, meta: PricingOfferMeta },
  StepsHowItWorks: { schema: StepsHowItWorksSchema, meta: StepsHowItWorksMeta },
  LogoReveal: { schema: LogoRevealSchema, meta: LogoRevealMeta },
  CtaEndcard: { schema: CtaEndcardSchema, meta: CtaEndcardMeta },
  AlgoConceptIntro: { schema: AlgoConceptIntroSchema, meta: AlgoConceptIntroMeta },
  AlgoArrayTrace: { schema: AlgoArrayTraceSchema, meta: AlgoArrayTraceMeta },
  AlgoCodeTrace: { schema: AlgoCodeTraceSchema, meta: AlgoCodeTraceMeta },
  AlgoGraphTrace: { schema: AlgoGraphTraceSchema, meta: AlgoGraphTraceMeta },
  AlgoDpTable: { schema: AlgoDpTableSchema, meta: AlgoDpTableMeta },
  AlgoComplexitySummary: { schema: AlgoComplexitySummarySchema, meta: AlgoComplexitySummaryMeta },
};

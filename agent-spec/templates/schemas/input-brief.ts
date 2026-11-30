import { z } from 'zod';
import { Lang, AspectRatio, AssetRef, BrandKit, SCHEMA_VERSION } from './common';

/** Kết quả bước `ingest`: mọi nguồn gộp thành một cấu trúc. */
export const ProjectInput = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projectId: z.string(),
  title: z.string().max(120),
  language: Lang,                                   // ngôn ngữ lời thoại
  formats: z.array(AspectRatio).min(1),
  targetDurationSec: z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(90)]),
  purpose: z.enum(['product_intro', 'promotion', 'brand', 'explainer', 'event', 'recruit', 'other']),
  userBrief: z.string().max(8000).default(''),      // chữ người dùng tự gõ
  facts: z.array(z.object({                         // dữ kiện kiểm chứng được, lấy từ nguồn
    text: z.string().max(400),
    source: z.enum(['brief', 'url', 'document']),
    sourceRef: z.string().optional(),
  })).default([]),
  offer: z.object({
    price: z.string().optional(),
    discount: z.string().optional(),
    validUntil: z.string().optional(),
    cta: z.string().max(60).optional(),             // ví dụ "Đặt hàng ngay"
    contact: z.string().optional(),                 // web / sđt / email hiển thị cuối video
  }).default({}),
  audience: z.string().max(400).optional(),
  tone: z.enum(['friendly', 'professional', 'energetic', 'luxury', 'playful']).default('friendly'),
  brand: BrandKit,
  assets: z.array(AssetRef).default([]),
  warnings: z.array(z.string()).default([]),        // ví dụ "Trang web không đọc được giá"
});
export type ProjectInput = z.infer<typeof ProjectInput>;

/** Kết quả bước `strategy`. */
export const CreativeBrief = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  audience: z.string(),
  painPoints: z.array(z.string().max(160)).min(1).max(4),
  mainMessage: z.string().max(140),                 // MỘT thông điệp chính
  usp: z.array(z.string().max(120)).min(1).max(4),
  proof: z.array(z.string().max(160)).max(4),       // chỉ lấy từ ProjectInput.facts
  framework: z.enum(['AIDA', 'PAS', 'BAB', 'FAB', '4U']),
  hookIdea: z.string().max(160),
  structure: z.array(z.object({
    beat: z.enum(['hook', 'problem', 'solution', 'features', 'proof', 'offer', 'cta']),
    goal: z.string().max(140),
    approxSec: z.number().positive(),
  })).min(3),
  cta: z.string().max(60),
  missingInfo: z.array(z.string()).default([]),     // cần hỏi lại người dùng
});
export type CreativeBrief = z.infer<typeof CreativeBrief>;

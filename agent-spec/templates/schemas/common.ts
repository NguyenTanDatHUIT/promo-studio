// Mẫu zod dùng chung. Copy sang src/shared/schemas/ rồi mở rộng. Không bịa lại các tên này.
import { z } from 'zod';

export const SCHEMA_VERSION = 1 as const;

export const Lang = z.enum(['vi', 'en']);
export type Lang = z.infer<typeof Lang>;

export const AspectRatio = z.enum(['9:16', '16:9']);
export type AspectRatio = z.infer<typeof AspectRatio>;

export const NodeId = z.enum([
  'ingest', 'strategy', 'script', 'script_review', 'script_approval',
  'storyboard', 'storyboard_review', 'storyboard_approval',
  'voice', 'align', 'compose', 'render', 'visual_qa', 'done',
]);
export type NodeId = z.infer<typeof NodeId>;

export const NodeState = z.enum(['idle', 'running', 'waiting', 'done', 'error', 'skipped']);
export type NodeState = z.infer<typeof NodeState>;

export const AssetRef = z.object({
  id: z.string(),
  kind: z.enum(['logo', 'product_image', 'screenshot', 'stock', 'other']),
  /**
   * Luôn là đường dẫn TƯƠNG ĐỐI so với thư mục dự án (ví dụ `assets/<id>.jpg`).
   * Tuyệt đối không lưu đường dẫn tuyệt đối; chỉ chuyển sang tuyệt đối qua
   * `resolveProjectPath(projectFolder, rel)` trong `src/main/util/paths.ts` (chặn `..` thoát thư mục).
   */
  path: z.string(),
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  hasAlpha: z.boolean().optional(),
  source: z.string().optional(),    // người dùng / url / nguồn stock (ghi để trích dẫn)
  license: z.string().optional(),
});
export type AssetRef = z.infer<typeof AssetRef>;

export const BrandKit = z.object({
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  fontHeading: z.string().optional(),
  fontBody: z.string().optional(),
  logoAssetId: z.string().optional(),
});
export type BrandKit = z.infer<typeof BrandKit>;

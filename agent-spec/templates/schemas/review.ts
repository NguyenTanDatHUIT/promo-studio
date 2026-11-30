import { z } from 'zod';
import { SCHEMA_VERSION } from './common';

export const Severity = z.enum(['blocker', 'major', 'minor']);

export const ReviewIssue = z.object({
  code: z.string(),                                 // ví dụ "PRON_UNRESOLVED", "LINE_TOO_LONG"
  severity: Severity,
  lineId: z.string().optional(),
  sceneId: z.string().optional(),
  message: z.string(),                              // tiếng của người dùng, dễ hiểu
  suggestion: z.string().optional(),                // cách sửa cụ thể
});
export type ReviewIssue = z.infer<typeof ReviewIssue>;

export const ReviewReport = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  target: z.enum(['script', 'storyboard', 'visual']),
  targetVersion: z.number().int(),
  passed: z.boolean(),                              // true khi không còn blocker/major
  scores: z.object({
    plainLanguage: z.number().min(0).max(10),       // độ dễ hiểu
    readAloud: z.number().min(0).max(10),           // độ dễ đọc thành tiếng
    hook: z.number().min(0).max(10),
    cta: z.number().min(0).max(10),
  }).partial(),
  issues: z.array(ReviewIssue),
  unresolvedTerms: z.array(z.object({               // từ chưa có cách đọc
    term: z.string(),
    lineId: z.string(),
    suggestedSpoken: z.string().optional(),
  })).default([]),
});
export type ReviewReport = z.infer<typeof ReviewReport>;

/** Người dùng duyệt (cổng). */
export const Approval = z.object({
  gate: z.enum(['script_approval', 'storyboard_approval']),
  version: z.number().int(),
  decision: z.enum(['approved', 'changes_requested']),
  comment: z.string().max(2000).optional(),
  at: z.number(),
});
export type Approval = z.infer<typeof Approval>;

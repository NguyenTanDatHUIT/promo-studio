import { z } from 'zod';
import { SCHEMA_VERSION } from './common';

export const Severity = z.enum(['blocker', 'major', 'minor']);

export const ReviewIssue = z.object({
  code: z.string(),
  severity: Severity,
  lineId: z.string().optional(),
  sceneId: z.string().optional(),
  message: z.string(),
  suggestion: z.string().optional(),
});
export type ReviewIssue = z.infer<typeof ReviewIssue>;

export const ReviewReport = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  target: z.enum(['script', 'storyboard', 'visual']),
  targetVersion: z.number().int(),
  passed: z.boolean(),
  scores: z.object({
    plainLanguage: z.number().min(0).max(10),
    readAloud: z.number().min(0).max(10),
    hook: z.number().min(0).max(10),
    cta: z.number().min(0).max(10),
  }).partial(),
  issues: z.array(ReviewIssue),
  unresolvedTerms: z.array(z.object({
    term: z.string(),
    lineId: z.string(),
    suggestedSpoken: z.string().optional(),
  })).default([]),
});
export type ReviewReport = z.infer<typeof ReviewReport>;

export const Approval = z.object({
  gate: z.enum(['script_approval', 'storyboard_approval']),
  version: z.number().int(),
  decision: z.enum(['approved', 'changes_requested']),
  comment: z.string().max(2000).optional(),
  at: z.number(),
});
export type Approval = z.infer<typeof Approval>;

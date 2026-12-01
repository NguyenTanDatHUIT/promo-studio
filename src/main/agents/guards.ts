import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { NormalizedScriptLine } from '@shared/ipc-contract';
import type { Lang, ProjectInput, ReviewIssue, Script, Storyboard } from '@shared/schemas';
import { segmentViWithEnglish } from '../media/englishSegments';
import { normalizeVi, type NormalizeViContext } from '../media/normalizeVi';
import { getKnowledgeDir } from '../util/paths';
import { listAvailableThemeIds } from '../render/themeResolver';
import { SCENE_REGISTRY } from './sceneSchemas';

const VI_BLOCK_DEFAULT = [
  'trong thời đại công nghệ 4.0',
  'trong thế giới hiện đại ngày nay',
  'không thể phủ nhận',
  'như chúng ta đều biết',
  'giải pháp toàn diện',
  'giải pháp tối ưu',
  'mang đến trải nghiệm đỉnh cao',
  'nâng tầm cuộc sống',
  'nâng tầm thương hiệu',
  'vượt xa mong đợi',
  'đẳng cấp thượng lưu',
  'tinh hoa hội tụ',
  'kiến tạo giá trị',
  'đồng hành cùng bạn trên mọi nẻo đường',
  'bứt phá giới hạn',
  'khẳng định vị thế',
  'cuộc cách mạng',
  'xin chào quý khách',
  'hôm nay chúng tôi xin giới thiệu',
  'sản phẩm tuyệt vời',
  'chất lượng tuyệt hảo',
  'độc đáo và sáng tạo',
  'đừng bỏ lỡ cơ hội vàng',
  'cơ hội có một không hai',
];

const VI_CLAIM_DEFAULT = [
  'số 1',
  'số một',
  'tốt nhất',
  'rẻ nhất',
  'duy nhất',
  'hàng đầu',
  'đứng đầu',
  'uy tín nhất',
  'chất lượng nhất',
  'cam kết 100%',
  '100% hiệu quả',
  'hiệu quả tức thì',
  'không tác dụng phụ',
  'an toàn tuyệt đối',
  'chữa khỏi',
  'khỏi hẳn',
  'đảm bảo thành công',
  'không thể thiếu',
  'ai cũng cần',
  'chưa từng có',
  'đầu tiên tại Việt Nam',
  'giảm cân nhanh',
  'trị dứt điểm',
];

const EN_BLOCK_DEFAULT = [
  "in today's fast-paced world",
  'cutting-edge',
  'game-changing',
  'revolutionary',
  'world-class',
  'next-generation',
  'state-of-the-art',
  'seamless experience',
  'unlock the power of',
  'take it to the next level',
  'elevate your',
  'leverage',
  'synergy',
  'best-in-class',
  'one-stop shop',
  'look no further',
  "you won't believe",
  "don't miss out",
];

const EN_CLAIM_DEFAULT = [
  '#1',
  'the best',
  'the only',
  'guaranteed',
  '100%',
  'instant results',
  'no side effects',
  'cure',
  'risk-free',
  'number one',
];

function foldText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function extractQuotedTerms(line: string): string[] {
  const results: string[] = [];
  const regex = /"([^"]+)"/g;
  let match: RegExpExecArray | null = regex.exec(line);
  while (match) {
    if (match[1]) results.push(match[1].trim());
    match = regex.exec(line);
  }
  return results;
}

function loadBannedPhrases(): { block: string[]; claim: string[] } {
  const block = new Set<string>([...VI_BLOCK_DEFAULT, ...EN_BLOCK_DEFAULT]);
  const claim = new Set<string>([...VI_CLAIM_DEFAULT, ...EN_CLAIM_DEFAULT]);

  try {
    const md = readFileSync(path.join(getKnowledgeDir(), 'banned-phrases.md'), 'utf8');
    for (const line of md.split(/\r?\n/)) {
      if (line.includes('**BLOCK')) {
        for (const t of extractQuotedTerms(line)) block.add(t);
      } else if (line.includes('**CLAIM')) {
        for (const t of extractQuotedTerms(line)) claim.add(t);
      }
    }
  } catch {
    // Fallback to built-in phrase lists if knowledge file missing
  }

  return { block: Array.from(block), claim: Array.from(claim) };
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function collectAllowedNumericSignatures(input: ProjectInput): Set<string> {
  const allowed = new Set<string>();
  const sourceStrings = [
    ...input.facts.map((f) => f.text),
    input.offer.price ?? '',
    input.offer.discount ?? '',
    input.offer.validUntil ?? '',
    input.offer.cta ?? '',
    input.offer.contact ?? '',
    input.userBrief,
  ].filter(Boolean);

  for (const s of sourceStrings) {
    const matches = s.match(/\d[\d.,/\-%]*/g) ?? [];
    for (const m of matches) {
      const cleaned = m.replace(/[.,]+$/, '');
      if (cleaned) {
        allowed.add(cleaned.toLowerCase());
        allowed.add(cleaned.replace(/[.,]/g, '').toLowerCase());
      }
    }
  }

  return allowed;
}

function collectFactsCorpusFolded(input: ProjectInput): string {
  return foldText(
    [
      ...input.facts.map((f) => f.text),
      input.offer.price ?? '',
      input.offer.discount ?? '',
      input.offer.validUntil ?? '',
      input.offer.cta ?? '',
      input.offer.contact ?? '',
      input.userBrief,
    ].join(' '),
  );
}

const VI_DIACRITIC_RE =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/iu;
const PHONETIC_SYLLABLE_RE =
  /(?:^|-)(?:pờ|bờ|cờ|tờ|đờ|gờ|sờ|phờ|rô|rơ|tơ|nét|sần|sừn|mần|oai|ây|âu)(?:-|$)/iu;

function detectPhoneticTranscriptionTokens(lineText: string, rawInputCorpusLower: string): string[] {
  const matches = lineText.match(/\p{L}+(?:-\p{L}+)+/gu) ?? [];
  const flagged: string[] = [];

  for (const token of matches) {
    if (rawInputCorpusLower.includes(token.toLowerCase())) {
      continue;
    }
    if (!VI_DIACRITIC_RE.test(token)) {
      continue;
    }
    const hyphenCount = (token.match(/-/g) ?? []).length;
    if (hyphenCount >= 2 || (hyphenCount === 1 && PHONETIC_SYLLABLE_RE.test(token))) {
      flagged.push(token);
    }
  }

  return flagged;
}

export interface ScriptGuardResult {
  issues: ReviewIssue[];
  unresolvedTerms: Array<{ term: string; lineId: string }>;
  normalizedLines: NormalizedScriptLine[];
  estimatedSec: number;
}

export function normalizeScriptLines(
  script: Script,
  normCtx: NormalizeViContext,
): NormalizedScriptLine[] {
  const englishMode = normCtx.englishMode ?? 'auto_english';
  const useAutoEnglish = script.language === 'vi' && englishMode === 'auto_english';

  return script.lines.map((line) => {
    if (useAutoEnglish) {
      const seg = segmentViWithEnglish(line.text, {
        ...normCtx,
        lang: script.language,
        englishMode: 'auto_english',
      });
      return {
        lineId: line.id,
        displayText: line.text,
        spokenText: seg.spokenText,
        displayTokens: seg.displayTokens,
        spokenWordCounts: seg.spokenWordCounts,
        unresolved: seg.unresolved
          .filter((u) => u.kind === 'guessed_acronym')
          .map((u) => ({ term: u.term, reason: u.kind })),
        autoEnglishTerms: seg.autoEnglishTerms,
        trace: seg.trace.map((t) => ({ step: t.rule, before: t.from, after: t.to })),
      };
    }

    const res = normalizeVi(line.text, { ...normCtx, lang: script.language });
    return {
      lineId: line.id,
      displayText: line.text,
      spokenText: res.spokenText,
      displayTokens: res.displayTokens,
      spokenWordCounts: res.spokenWordCounts,
      unresolved: res.unresolved.map((u) => ({ term: u.term, reason: u.kind })),
      autoEnglishTerms: [],
      trace: res.trace.map((t) => ({ step: t.rule, before: t.from, after: t.to })),
    };
  });
}

export function evaluateScriptGuard(
  script: Script,
  input: ProjectInput,
  normCtx: NormalizeViContext = {},
): ScriptGuardResult {
  const issues: ReviewIssue[] = [];
  const unresolvedTerms: Array<{ term: string; lineId: string }> = [];
  const normalizedLines = normalizeScriptLines(script, normCtx);

  const { block, claim } = loadBannedPhrases();
  const factsFolded = collectFactsCorpusFolded(input);
  const rawInputCorpusLower = [
    input.title,
    input.userBrief,
    ...input.facts.map((f) => f.text),
    input.offer.price ?? '',
    input.offer.discount ?? '',
    input.offer.validUntil ?? '',
    input.offer.cta ?? '',
    input.offer.contact ?? '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const allowedNumbers = collectAllowedNumericSignatures(input);

  const baseWps = script.language === 'en' ? 2.6 : 3.2;
  let totalSec = 0;

  script.lines.forEach((line, idx) => {
    const norm = normalizedLines[idx]!;
    const spokenWords = countWords(norm.spokenText);
    const displayWords = countWords(line.text);

    for (const u of norm.unresolved) {
      unresolvedTerms.push({ term: u.term, lineId: line.id });
    }

    if (spokenWords > 20) {
      issues.push({
        code: 'LINE_TOO_LONG',
        severity: 'major',
        lineId: line.id,
        message: `Line ${line.id} has ${spokenWords} spoken words (max 20).`,
        suggestion: 'Split into shorter sentences with <= 20 spoken words each.',
      });
    }

    if (idx === 0) {
      if (line.beat !== 'hook') {
        issues.push({
          code: 'HOOK_BEAT_REQUIRED',
          severity: 'major',
          lineId: line.id,
          message: 'First line must have beat="hook".',
        });
      }
      if (displayWords > 12) {
        issues.push({
          code: 'HOOK_TOO_LONG',
          severity: 'major',
          lineId: line.id,
          message: `Hook sentence has ${displayWords} words (max 12).`,
          suggestion: 'Shorten hook to <= 12 words so viewers grasp it within 3 seconds.',
        });
      }
      if (line.tags.some((t) => t.t === 'rate' && t.value === 'slow')) {
        issues.push({
          code: 'HOOK_RATE_SLOW',
          severity: 'major',
          lineId: line.id,
          message: 'Hook line must not use rate="slow".',
        });
      }
    }

    if (idx === script.lines.length - 1) {
      if (line.beat !== 'cta') {
        issues.push({
          code: 'CTA_MISSING',
          severity: 'major',
          lineId: line.id,
          message: 'Last line must have beat="cta".',
        });
      } else if (input.offer.cta) {
        const lineFold = foldText(line.text);
        const ctaFold = foldText(input.offer.cta);
        const ctaKeywords = ctaFold.split(/\s+/).filter((w) => w.length >= 2);
        const hasOverlap = ctaKeywords.some((kw) => lineFold.includes(kw));
        if (!hasOverlap) {
          issues.push({
            code: 'CTA_MISMATCH',
            severity: 'major',
            lineId: line.id,
            message: `Final CTA should include user's offer CTA ("${input.offer.cta}").`,
            suggestion: input.offer.cta,
          });
        }
      }
    }

    const emphasisCount = line.tags.filter((t) => t.t === 'emphasis').length;
    if (emphasisCount > 2) {
      issues.push({
        code: 'TOO_MANY_EMPHASIS',
        severity: 'major',
        lineId: line.id,
        message: `Line ${line.id} has ${emphasisCount} emphasis tags (max 2).`,
      });
    }

    const pauseTags = line.tags.filter(
      (t): t is Extract<(typeof line.tags)[number], { t: 'pause' }> => t.t === 'pause',
    );
    if (pauseTags.length > 1 || pauseTags.some((p) => p.ms > 1500 || p.ms < 100)) {
      issues.push({
        code: 'INVALID_PAUSE_TAG',
        severity: 'major',
        lineId: line.id,
        message: `Line ${line.id} violates pause tag constraints (max 1 pause, 100..1500ms).`,
      });
    }

    const lineFold = foldText(line.text);
    for (const phrase of block) {
      const phraseFold = foldText(phrase);
      if (phraseFold && lineFold.includes(phraseFold)) {
        issues.push({
          code: 'BANNED_PHRASE',
          severity: 'major',
          lineId: line.id,
          message: `Line ${line.id} contains cliché/banned phrase: "${phrase}".`,
          suggestion: 'Replace cliché with specific, factual details from facts.',
        });
        break;
      }
    }

    for (const phrase of claim) {
      const phraseFold = foldText(phrase);
      if (phraseFold && lineFold.includes(phraseFold) && !factsFolded.includes(phraseFold)) {
        issues.push({
          code: 'FACT_NOT_IN_INPUT',
          severity: 'blocker',
          lineId: line.id,
          message: `Line ${line.id} makes unsupported absolute claim "${phrase}" not found in facts.`,
        });
        break;
      }
    }

    // Check numeric/price tokens against input facts & offer
    const lineNums = line.text.match(/\d[\d.,/\-%]*/g) ?? [];
    for (const rawNum of lineNums) {
      const cleaned = rawNum.replace(/[.,]+$/, '').toLowerCase();
      const stripped = cleaned.replace(/[.,]/g, '');
      if (
        cleaned &&
        !allowedNumbers.has(cleaned) &&
        !allowedNumbers.has(stripped) &&
        !factsFolded.includes(cleaned)
      ) {
        issues.push({
          code: 'FACT_NOT_IN_INPUT',
          severity: 'blocker',
          lineId: line.id,
          message: `Number or price "${rawNum}" in line ${line.id} does not match project facts/offer.`,
        });
      }
    }

    if (script.language === 'vi') {
      const phoneticTokens = detectPhoneticTranscriptionTokens(line.text, rawInputCorpusLower);
      if (phoneticTokens.length > 0) {
        issues.push({
          code: 'PHONETIC_SPELLING_IN_SCRIPT',
          severity: 'major',
          lineId: line.id,
          message: `Line ${line.id} contains Vietnamese phonetic spelling (${phoneticTokens.join(', ')}) instead of the original product/brand name.`,
          suggestion:
            'Restore the original brand/product spelling verbatim from project input; TTS handles English pronunciation automatically.',
        });
      }
    }

    // Duration estimation
    const rateTag = line.tags.find(
      (t): t is Extract<(typeof line.tags)[number], { t: 'rate' }> => t.t === 'rate',
    );
    const rateFactor = rateTag?.value === 'slow' ? 0.87 : rateTag?.value === 'fast' ? 1.12 : 1.0;
    const pauseMs = pauseTags.reduce((sum, p) => sum + p.ms, 0);
    totalSec += spokenWords / (baseWps * rateFactor) + pauseMs / 1000 + 0.25;
  });

  const minAllowed = input.targetDurationSec * 0.85;
  const maxAllowed = input.targetDurationSec * 1.15;
  if (totalSec < minAllowed || totalSec > maxAllowed) {
    issues.push({
      code: 'DURATION_OUT_OF_RANGE',
      severity: 'major',
      message: `Estimated spoken duration ${totalSec.toFixed(1)}s is outside +-15% of target ${input.targetDurationSec}s (${minAllowed.toFixed(1)}..${maxAllowed.toFixed(1)}s).`,
    });
  }

  return {
    issues,
    unresolvedTerms,
    normalizedLines,
    estimatedSec: Number(totalSec.toFixed(2)),
  };
}

const SCENE_ASSET_PROP_KEYS = [
  'assetId',
  'productAssetId',
  'logoAssetId',
  'beforeAssetId',
  'afterAssetId',
  'avatarAssetId',
  'qrAssetId',
] as const;

const PRODUCT_DURATION_EXEMPT_SCENES = new Set(['CtaEndcard', 'LogoReveal']);

function collectSceneAssetIds(scene: Storyboard['scenes'][number]): string[] {
  const ids = new Set<string>();
  for (const id of scene.assetIds) {
    if (typeof id === 'string' && id.trim().length > 0) ids.add(id.trim());
  }
  for (const key of SCENE_ASSET_PROP_KEYS) {
    const val = scene.props[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      ids.add(val.trim());
    }
  }
  const multi = scene.props.productAssetIds;
  if (Array.isArray(multi)) {
    for (const item of multi) {
      if (typeof item === 'string' && item.trim().length > 0) {
        ids.add(item.trim());
      }
    }
  }
  return Array.from(ids);
}

function collectSceneProductAssetIds(
  scene: Storyboard['scenes'][number],
  productAssetIds: Set<string>,
): string[] {
  const found = new Set<string>();
  for (const id of scene.assetIds) {
    if (typeof id === 'string' && productAssetIds.has(id.trim())) {
      found.add(id.trim());
    }
  }
  for (const key of ['assetId', 'productAssetId'] as const) {
    const val = scene.props[key];
    if (typeof val === 'string' && productAssetIds.has(val.trim())) {
      found.add(val.trim());
    }
  }
  const multi = scene.props.productAssetIds;
  if (Array.isArray(multi)) {
    for (const item of multi) {
      if (typeof item === 'string' && productAssetIds.has(item.trim())) {
        found.add(item.trim());
      }
    }
  }
  return Array.from(found);
}

function hasProductOptOutReason(scene: Storyboard['scenes'][number]): boolean {
  for (const key of ['noProductReason', 'productOptOutReason'] as const) {
    const val = scene.props[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function estimateSceneDurationSec(
  scene: Storyboard['scenes'][number],
  script: Script,
  defaultMinSec: number,
): number {
  const baseWps = script.language === 'en' ? 2.6 : 3.2;
  const lineMap = new Map(script.lines.map((l) => [l.id, l]));
  let linesSec = 0;

  for (const lid of scene.lineIds) {
    const line = lineMap.get(lid);
    if (!line) continue;
    const words = countWords(line.text);
    const rateTag = line.tags.find(
      (t): t is Extract<(typeof line.tags)[number], { t: 'rate' }> => t.t === 'rate',
    );
    const rateFactor = rateTag?.value === 'slow' ? 0.87 : rateTag?.value === 'fast' ? 1.12 : 1.0;
    const pauseMs = line.tags
      .filter((t): t is Extract<(typeof line.tags)[number], { t: 'pause' }> => t.t === 'pause')
      .reduce((sum, p) => sum + p.ms, 0);
    linesSec += words / (baseWps * rateFactor) + pauseMs / 1000 + 0.25;
  }

  return linesSec > 0 ? Math.max(scene.minSec ?? 0, linesSec) : (scene.minSec ?? defaultMinSec);
}

function evaluateProductCoverage(
  storyboard: Storyboard,
  script: Script,
  input: ProjectInput,
  lang: Lang,
): ReviewIssue[] {
  const productAssets = input.assets.filter((a) => a.kind === 'product_image');
  if (productAssets.length === 0) return [];

  const productIdSet = new Set(productAssets.map((a) => a.id));
  const usedProductIds = new Set<string>();
  const eligibleScenes = storyboard.scenes.filter(
    (s) => !PRODUCT_DURATION_EXEMPT_SCENES.has(s.sceneType),
  );

  let totalEligibleSec = 0;
  let coveredEligibleSec = 0;
  const uncoveredEligibleIds: string[] = [];

  for (const scene of storyboard.scenes) {
    const sceneProductIds = collectSceneProductAssetIds(scene, productIdSet);
    for (const id of sceneProductIds) {
      usedProductIds.add(id);
    }
    if (!PRODUCT_DURATION_EXEMPT_SCENES.has(scene.sceneType)) {
      const meta = SCENE_REGISTRY[scene.sceneType]?.meta;
      const dur = estimateSceneDurationSec(scene, script, meta?.minSec ?? 3);
      totalEligibleSec += dur;
      if (sceneProductIds.length > 0) {
        coveredEligibleSec += dur;
      } else {
        uncoveredEligibleIds.push(scene.id);
      }
    }
  }

  const issues: ReviewIssue[] = [];
  const isVi = lang === 'vi';

  // (iii) First scene must display a product image unless explicitly opted out
  const firstScene = storyboard.scenes[0];
  if (
    firstScene &&
    collectSceneProductAssetIds(firstScene, productIdSet).length === 0 &&
    !hasProductOptOutReason(firstScene)
  ) {
    const firstSuggestedId = productAssets[0]!.id;
    issues.push({
      code: 'PRODUCT_COVERAGE',
      severity: 'blocker',
      sceneId: firstScene.id,
      message: isVi
        ? `Cảnh mở đầu (${firstScene.id}) chưa hiển thị ảnh sản phẩm nào.`
        : `First scene (${firstScene.id}) does not display a product image.`,
      suggestion: isVi
        ? `Gắn ảnh sản phẩm "${firstSuggestedId}" vào props.productAssetId (và assetIds) của cảnh ${firstScene.id} với productPlacement="hero" hoặc "backdrop".`
        : `Attach product image "${firstSuggestedId}" to scene ${firstScene.id} via props.productAssetId (and assetIds) with productPlacement="hero" or "backdrop".`,
    });
  }

  // (i) All product images covered + (ii) >= 60% eligible duration coverage
  const unusedIds = productAssets.map((a) => a.id).filter((id) => !usedProductIds.has(id));
  const coverageRatio = totalEligibleSec > 0 ? coveredEligibleSec / totalEligibleSec : 0;
  const coveragePct = Math.round(coverageRatio * 100);
  const lowCoverage = eligibleScenes.length > 0 && coverageRatio < 0.6;

  if (unusedIds.length > 0 || lowCoverage) {
    const msgParts: string[] = [];
    const suggestionParts: string[] = [];

    if (unusedIds.length > 0) {
      msgParts.push(
        isVi
          ? `Có ${unusedIds.length} ảnh sản phẩm chưa xuất hiện trong video (${unusedIds.join(', ')})`
          : `${unusedIds.length} product image(s) never appear in any scene (${unusedIds.join(', ')})`,
      );
      const targetScenes = uncoveredEligibleIds.length > 0 ? uncoveredEligibleIds.join(', ') : 'sc2';
      suggestionParts.push(
        isVi
          ? `gắn ${unusedIds.join(', ')} vào props.productAssetId/productAssetIds (và assetIds) của các cảnh ${targetScenes}`
          : `assign ${unusedIds.join(', ')} to props.productAssetId/productAssetIds (and assetIds) on scenes ${targetScenes}`,
      );
    }

    if (lowCoverage) {
      msgParts.push(
        isVi
          ? `thời lượng các cảnh nội dung có ảnh sản phẩm mới đạt ${coveragePct}% (tối thiểu 60%)`
          : `product image duration coverage across content scenes is ${coveragePct}% (minimum 60% required)`,
      );
      if (uncoveredEligibleIds.length > 0) {
        suggestionParts.push(
          isVi
            ? `bổ sung productAssetId và productPlacement ("hero", "side", "inset" hoặc "backdrop") cho cảnh ${uncoveredEligibleIds.join(', ')}`
            : `add productAssetId with productPlacement ("hero", "side", "inset", or "backdrop") to scene(s) ${uncoveredEligibleIds.join(', ')}`,
        );
      }
    }

    issues.push({
      code: 'PRODUCT_COVERAGE',
      severity: 'blocker',
      message: `${msgParts.join('; ')}.`,
      suggestion: isVi
        ? `Hãy ${suggestionParts.join(' và ')}.`
        : `Please ${suggestionParts.join(' and ')}.`,
    });
  }

  return issues;
}

export function evaluateStoryboardGuard(
  storyboard: Storyboard,
  script: Script,
  input: ProjectInput,
  validThemeIds: readonly string[] = listAvailableThemeIds(),
  uiLanguage: Lang = input.language,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];

  if (validThemeIds.length > 0 && !validThemeIds.includes(storyboard.themeId)) {
    issues.push({
      code: 'THEME_UNKNOWN',
      severity: 'blocker',
      message: `Unknown themeId "${storyboard.themeId}". Valid themes: ${validThemeIds.join(', ')}.`,
    });
  }

  if (storyboard.scriptVersion !== script.version) {
    issues.push({
      code: 'GATE_VERSION_MISMATCH',
      severity: 'blocker',
      message: `Storyboard scriptVersion=${storyboard.scriptVersion} does not match script version=${script.version}.`,
    });
  }

  const assetIds = new Set(input.assets.map((a) => a.id));
  const coveredLines: string[] = [];

  if (storyboard.scenes.length > 0) {
    if (storyboard.scenes[0]!.sceneType !== 'HookTitle') {
      issues.push({
        code: 'HOOK_SCENE_REQUIRED',
        severity: 'major',
        sceneId: storyboard.scenes[0]!.id,
        message: 'First scene must be HookTitle.',
      });
    }
    const lastScene = storyboard.scenes[storyboard.scenes.length - 1]!;
    if (lastScene.sceneType !== 'CtaEndcard') {
      issues.push({
        code: 'CTA_SCENE_REQUIRED',
        severity: 'major',
        sceneId: lastScene.id,
        message: 'Last scene must be CtaEndcard.',
      });
    }
  }

  let consecutiveSameScene = 1;
  let consecutiveSameTransition = 1;

  storyboard.scenes.forEach((scene, idx) => {
    for (const lid of scene.lineIds) {
      coveredLines.push(lid);
    }

    const entry = SCENE_REGISTRY[scene.sceneType];
    if (!entry) {
      issues.push({
        code: 'UNKNOWN_SCENE_TYPE',
        severity: 'blocker',
        sceneId: scene.id,
        message: `Unknown sceneType: ${scene.sceneType}`,
      });
      return;
    }

    const parsedProps = entry.schema.safeParse(scene.props);
    if (!parsedProps.success) {
      const firstErr = parsedProps.error.issues[0];
      const isOverflow = firstErr?.message.includes('SLOT_OVERFLOW');
      issues.push({
        code: isOverflow ? 'SLOT_OVERFLOW' : 'INVALID_SCENE_PROPS',
        severity: 'major',
        sceneId: scene.id,
        message: `Scene ${scene.id} (${scene.sceneType}): ${parsedProps.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      });
    }

    // Asset existence check
    const assetFields = collectSceneAssetIds(scene);
    for (const aid of assetFields) {
      if (!assetIds.has(aid)) {
        issues.push({
          code: 'MISSING_ASSET',
          severity: 'major',
          sceneId: scene.id,
          message: `Scene ${scene.id} references missing asset "${aid}".`,
        });
      }
    }

    // Factual preconditions per scene type
    if (scene.sceneType === 'PricingOffer' && !input.offer.price && !input.offer.discount) {
      issues.push({
        code: 'FACT_NOT_IN_INPUT',
        severity: 'blocker',
        sceneId: scene.id,
        message: 'PricingOffer requires real offer.price or offer.discount.',
      });
    }

    if (scene.sceneType === 'StatCounter' && input.facts.length === 0) {
      issues.push({
        code: 'FACT_NOT_IN_INPUT',
        severity: 'blocker',
        sceneId: scene.id,
        message: 'StatCounter requires at least one real fact in ProjectInput.facts.',
      });
    }

    if (scene.sceneType === 'BeforeAfter' && input.assets.length < 2) {
      issues.push({
        code: 'MISSING_ASSET',
        severity: 'major',
        sceneId: scene.id,
        message: 'BeforeAfter requires 2 real image assets.',
      });
    }

    if (idx > 0) {
      const prev = storyboard.scenes[idx - 1]!;
      consecutiveSameScene = prev.sceneType === scene.sceneType ? consecutiveSameScene + 1 : 1;
      if (consecutiveSameScene >= 3) {
        issues.push({
          code: 'SCENE_REPETITION',
          severity: 'major',
          sceneId: scene.id,
          message: `Scene type ${scene.sceneType} repeated 3+ times in a row.`,
        });
      }
      consecutiveSameTransition =
        prev.transitionIn === scene.transitionIn ? consecutiveSameTransition + 1 : 1;
      if (consecutiveSameTransition > 2) {
        issues.push({
          code: 'TRANSITION_REPETITION',
          severity: 'minor',
          sceneId: scene.id,
          message: `Transition "${scene.transitionIn}" repeated > 2 times consecutively.`,
        });
      }
    }

    if (scene.minSec !== undefined && scene.minSec < entry.meta.minSec) {
      issues.push({
        code: 'SCENE_TOO_SHORT',
        severity: 'major',
        sceneId: scene.id,
        message: `Scene ${scene.id} duration ${scene.minSec}s < minSec ${entry.meta.minSec}s.`,
      });
    }
  });

  // Check exact ScriptLine coverage and ordering
  const expectedLineIds = script.lines.map((l) => l.id);
  const uniqueCovered = new Set(coveredLines);
  if (
    coveredLines.length !== expectedLineIds.length ||
    uniqueCovered.size !== expectedLineIds.length ||
    expectedLineIds.some((id, idx) => coveredLines[idx] !== id)
  ) {
    issues.push({
      code: 'LINE_COVERAGE_MISMATCH',
      severity: 'major',
      message: 'Each ScriptLine must appear in exactly one scene in original script order.',
    });
  }

  issues.push(...evaluateProductCoverage(storyboard, script, input, uiLanguage));

  return issues;
}

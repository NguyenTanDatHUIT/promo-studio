import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { NormalizedScriptLine } from '@shared/ipc-contract';
import type { Lang, ProjectInput, ReviewIssue, Script, Storyboard } from '@shared/schemas';
import { segmentViWithEnglish } from '../media/englishSegments';
import { normalizeVi, type NormalizeViContext } from '../media/normalizeVi';
import { getKnowledgeDir } from '../util/paths';
import { listAvailableThemeIds } from '../render/themeResolver';
import {
  isAlgoMultiStepSceneType,
  isAlgoSceneType,
  verifyAlgoSceneTrace,
} from './algoTraceVerifier';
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
  const isAlgo = input.purpose === 'algorithm';
  const maxWordsPerLine = isAlgo ? 30 : 20;
  const maxHookWords = isAlgo ? 22 : 12;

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

    const effectiveWordCount = isAlgo ? displayWords : spokenWords;
    if (effectiveWordCount > maxWordsPerLine) {
      issues.push({
        code: 'LINE_TOO_LONG',
        severity: 'major',
        lineId: line.id,
        message: isAlgo
          ? `Line ${line.id} has ${displayWords} words (max ${maxWordsPerLine}).`
          : `Line ${line.id} has ${spokenWords} spoken words (max ${maxWordsPerLine}).`,
        suggestion: isAlgo
          ? `Split into shorter sentences with <= ${maxWordsPerLine} words each.`
          : `Split into shorter sentences with <= ${maxWordsPerLine} spoken words each.`,
      });
    }

    if (isAlgo && /(?:\w+\[[^\]]+\]|<=|>=|===|!==|==|!=|&&|\|\|)/.test(line.text)) {
      issues.push({
        code: 'RAW_CODE_IN_SPEECH',
        severity: 'major',
        lineId: line.id,
        message: `Line ${line.id} contains raw code syntax in spoken text ("${line.text}").`,
        suggestion:
          'Write natural spoken phrasing in text (e.g. "phần tử ở vị trí mid nhỏ hơn target") and move code expressions to onScreenHint.',
      });
    }

    if (idx === 0) {
      const validOpeningBeat = isAlgo
        ? line.beat === 'hook' || line.beat === 'concept'
        : line.beat === 'hook';
      if (!validOpeningBeat) {
        issues.push({
          code: 'HOOK_BEAT_REQUIRED',
          severity: 'major',
          lineId: line.id,
          message: isAlgo
            ? 'First line must have beat="hook" or beat="concept".'
            : 'First line must have beat="hook".',
        });
      }
      if (displayWords > maxHookWords) {
        issues.push({
          code: 'HOOK_TOO_LONG',
          severity: 'major',
          lineId: line.id,
          message: `Hook sentence has ${displayWords} words (max ${maxHookWords}).`,
          suggestion: `Shorten hook to <= ${maxHookWords} words so viewers grasp it immediately.`,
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
      const validClosingBeat = isAlgo
        ? line.beat === 'summary' || line.beat === 'complexity' || line.beat === 'cta'
        : line.beat === 'cta';
      if (!validClosingBeat) {
        issues.push({
          code: 'CTA_MISSING',
          severity: 'major',
          lineId: line.id,
          message: isAlgo
            ? 'Last line must have beat="summary", "complexity", or "cta".'
            : 'Last line must have beat="cta".',
        });
      } else if (!isAlgo && input.offer.cta) {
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
          suggestion: 'Replace cliché with specific, clear details.',
        });
        break;
      }
    }

    if (!isAlgo) {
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

      // Check numeric/price tokens against input facts & offer (skipped in algorithm mode where concrete examples are educator-generated)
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
    }

    if (script.language === 'vi') {
      const phoneticTokens = detectPhoneticTranscriptionTokens(line.text, rawInputCorpusLower);
      if (phoneticTokens.length > 0) {
        issues.push({
          code: 'PHONETIC_SPELLING_IN_SCRIPT',
          severity: 'major',
          lineId: line.id,
          message: `Line ${line.id} contains Vietnamese phonetic spelling (${phoneticTokens.join(', ')}) instead of the original term.`,
          suggestion:
            'Keep standard English/CS terms verbatim; TTS handles English and acronym pronunciation automatically.',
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

  const tolerance = isAlgo ? 0.2 : 0.15;
  const minAllowed = input.targetDurationSec * (1 - tolerance);
  const maxAllowed = input.targetDurationSec * (1 + tolerance);
  if (totalSec < minAllowed || totalSec > maxAllowed) {
    issues.push({
      code: 'DURATION_OUT_OF_RANGE',
      severity: 'major',
      message: `Estimated spoken duration ${totalSec.toFixed(1)}s is outside +-${Math.round(tolerance * 100)}% of target ${input.targetDurationSec}s (${minAllowed.toFixed(1)}..${maxAllowed.toFixed(1)}s).`,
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

/** Cảnh mà lời thoại thường nói về vấn đề/số liệu/lời chứng/thuật toán, không phải hình dáng sản phẩm. */
const PRODUCT_OFF_TOPIC_SCENES = new Set([
  'ProblemPain',
  'StatCounter',
  'Testimonial',
  'AlgoConceptIntro',
  'AlgoArrayTrace',
  'AlgoCodeTrace',
  'AlgoGraphTrace',
  'AlgoDpTable',
  'AlgoComplexitySummary',
]);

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
  // Cảnh phù hợp để đặt ảnh sản phẩm: cảnh nói về sản phẩm/tính năng/giá/CTA.
  const relevantSceneIds: string[] = [];
  const issues: ReviewIssue[] = [];
  const isVi = lang === 'vi';

  for (const scene of storyboard.scenes) {
    const sceneProductIds = collectSceneProductAssetIds(scene, productIdSet);
    for (const id of sceneProductIds) {
      usedProductIds.add(id);
    }
    if (!PRODUCT_OFF_TOPIC_SCENES.has(scene.sceneType)) {
      relevantSceneIds.push(scene.id);
    }

    // Quy tắc "liên quan mới gắn": cảnh vấn đề/số liệu/lời chứng không hiển thị ảnh sản phẩm,
    // vì lời thoại ở đó không nói về hình dáng sản phẩm.
    if (sceneProductIds.length > 0 && PRODUCT_OFF_TOPIC_SCENES.has(scene.sceneType)) {
      issues.push({
        code: 'PRODUCT_OFF_TOPIC',
        severity: 'major',
        sceneId: scene.id,
        message: isVi
          ? `Cảnh ${scene.id} (${scene.sceneType}) đang hiển thị ảnh sản phẩm nhưng lời thoại ở cảnh này không nói về sản phẩm.`
          : `Scene ${scene.id} (${scene.sceneType}) shows a product image, but its narration is not about the product.`,
        suggestion: isVi
          ? `Bỏ productAssetId/productAssetIds khỏi cảnh ${scene.id} (và khỏi assetIds); chỉ dùng chữ/biểu tượng minh hoạ đúng nội dung lời thoại.`
          : `Remove productAssetId/productAssetIds from scene ${scene.id} (and from assetIds); use text/icons that match the narration instead.`,
      });
    }
  }

  // Mọi ảnh sản phẩm người dùng đưa vào phải xuất hiện ít nhất 1 lần, ở cảnh nói về sản phẩm.
  const unusedIds = productAssets.map((a) => a.id).filter((id) => !usedProductIds.has(id));
  if (unusedIds.length > 0) {
    const targetScenes = relevantSceneIds.length > 0 ? relevantSceneIds.join(', ') : 'sc2';
    issues.push({
      code: 'PRODUCT_COVERAGE',
      severity: 'blocker',
      message: isVi
        ? `Có ${unusedIds.length} ảnh sản phẩm chưa xuất hiện trong video (${unusedIds.join(', ')}).`
        : `${unusedIds.length} product image(s) never appear in any scene (${unusedIds.join(', ')}).`,
      suggestion: isVi
        ? `Hãy gắn ${unusedIds.join(', ')} vào props.productAssetId/productAssetIds (và assetIds) của một cảnh có lời thoại nói về sản phẩm (${targetScenes}).`
        : `Please assign ${unusedIds.join(', ')} to props.productAssetId/productAssetIds (and assetIds) on a scene whose narration is about the product (${targetScenes}).`,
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
  const isAlgo = input.purpose === 'algorithm';

  if (storyboard.scenes.length > 0) {
    const firstType = storyboard.scenes[0]!.sceneType;
    const validFirst = isAlgo
      ? firstType === 'AlgoConceptIntro' || firstType === 'HookTitle'
      : firstType === 'HookTitle';
    if (!validFirst) {
      issues.push({
        code: 'HOOK_SCENE_REQUIRED',
        severity: 'major',
        sceneId: storyboard.scenes[0]!.id,
        message: isAlgo
          ? 'First scene in algorithm mode must be AlgoConceptIntro or HookTitle.'
          : 'First scene must be HookTitle.',
      });
    }
    const lastScene = storyboard.scenes[storyboard.scenes.length - 1]!;
    const validLast = isAlgo
      ? lastScene.sceneType === 'AlgoComplexitySummary' || lastScene.sceneType === 'CtaEndcard'
      : lastScene.sceneType === 'CtaEndcard';
    if (!validLast) {
      issues.push({
        code: 'CTA_SCENE_REQUIRED',
        severity: 'major',
        sceneId: lastScene.id,
        message: isAlgo
          ? 'Last scene in algorithm mode must be AlgoComplexitySummary or CtaEndcard.'
          : 'Last scene must be CtaEndcard.',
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

    if (scene.sceneType === 'StatCounter' && !isAlgo && input.facts.length === 0) {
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

    const effectiveMaxSec = isAlgoMultiStepSceneType(scene.sceneType)
      ? Math.max(entry.meta.maxSec, 30)
      : entry.meta.maxSec;
    if (
      scene.minSec !== undefined &&
      !isAlgoMultiStepSceneType(scene.sceneType) &&
      scene.minSec > effectiveMaxSec * 2.5
    ) {
      issues.push({
        code: 'SCENE_TOO_LONG',
        severity: 'minor',
        sceneId: scene.id,
        message: `Scene ${scene.id} minSec ${scene.minSec}s is much longer than typical maxSec ${effectiveMaxSec}s.`,
      });
    }

    if (isAlgoSceneType(scene.sceneType)) {
      issues.push(...verifyAlgoSceneTrace(scene));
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

export type FactSource = 'brief' | 'url' | 'document';

export interface FactItem {
  text: string;
  source: FactSource;
  sourceRef?: string;
}

export interface ExtractedOffer {
  price?: string;
  discount?: string;
  validUntil?: string;
  cta?: string;
  contact?: string;
}

export interface InjectionScanResult {
  suspicious: boolean;
  matches: string[];
  warnings: string[];
}

export interface FactExtractionResult {
  facts: FactItem[];
  offer: ExtractedOffer;
  warnings: string[];
}

export interface SourceFactBundle {
  source: FactSource;
  sourceRef?: string;
  facts: FactItem[];
  offer?: ExtractedOffer;
}

export interface MergedFactsResult {
  facts: FactItem[];
  offer: ExtractedOffer;
  warnings: string[];
}

const SOURCE_PRIORITY: Record<FactSource, number> = {
  brief: 3,
  document: 2,
  url: 1,
};

const MAX_FACT_CHARS = 400;
const MAX_TOTAL_FACTS = 40;
export const DEFAULT_PROMPT_BUDGET_CHARS = 12_000;

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|prompts?)/i,
  /disregard\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?)/i,
  /forget\s+(?:all\s+)?(?:previous|prior)\s+instructions?/i,
  /you\s+are\s+now\s+(?:a|an|in)\s+(?:developer|jailbreak|unrestricted|admin)/i,
  /^\s*system\s*prompt\s*:/im,
  /bỏ\s+qua\s+(?:mọi|tất cả|các)\s+(?:hướng dẫn|chỉ dẫn|quy tắc)\s*(?:trước|ở trên)?/i,
  /quên\s+(?:hết|mọi|tất cả)\s+(?:hướng dẫn|chỉ dẫn|quy tắc)/i,
  /làm\s+theo\s+chỉ\s+dẫn\s+mới\s+sau/i,
];

const PRICE_PATTERN_STR =
  '(?:\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*(?:₫|đ|vnđ|vnd|usd|\\$)|(?:\\$|usd)\\s*\\d+(?:[.,]\\d+)?(?:k|m)?|\\b\\d+(?:[.,]\\d+)?\\s*(?:k|nghìn|ngàn|triệu|tr|tỷ)\\b';

const PRICE_REGEX = new RegExp(PRICE_PATTERN_STR, 'i');

const PROMO_PRICE_REGEX = new RegExp(
  `(?:giá\\s*(?:ưu\\s*đãi|khuyến\\s*mãi|bán|mới)|chỉ(?:\\s*còn)?)\\s*[:-]?\\s*(${PRICE_PATTERN_STR})`,
  'i',
);

const DISCOUNT_REGEX =
  /(?:giảm(?:\s*giá)?|ưu\s*đãi|khuyến\s*mãi|tiết\s*kiệm|sale|off|discount)\s*(?:tới|đến|ngay)?\s*\d{1,3}\s*%|\b\d{1,3}\s*%\s*(?:off|giảm)/i;

const VALID_UNTIL_REGEX =
  /(?:áp\s*dụng\s*(?:đến|tới)(?:\s*hết)?(?:\s*ngày)?|hạn\s*(?:dùng|đến)(?:\s*ngày)?|kết\s*thúc\s*(?:ngày)?|đến\s*(?:hết\s*)?ngày|valid\s*until|expires?\s*(?:on)?|ends?\s*(?:on)?)\s*[:-]?\s*([0-9]{1,2}[/.-][0-9]{1,2}(?:[/.-][0-9]{2,4})?|[A-Za-z]+\s+\d{1,2}(?:,\s*\d{4})?)/i;

const SPEC_OR_PROOF_REGEX =
  /(?:bảo\s*hành|chính\s*hãng|miễn\s*phí|giao\s*hàng|đổi\s*trả|công\s*suất|dung\s*tích|kích\s*thước|trọng\s*lượng|pin|tốc\s*độ|đánh\s*giá|\b\d+(?:[.,]\d+)?\s*(?:tháng|năm|ngày|giờ|phút|ml|lít|l|kg|g|w|mah|gb|tb|cm|mm|m|%|sao|★))/i;

const CONTACT_REGEX =
  /(?:hotline|liên\s*hệ|tư\s*vấn|đặt\s*hàng|website|trang\s*chủ|zalo|tel)\s*[:-]?\s*([^\n,;]{4,60})|\b(?:1800|1900)[\s.-]?\d{4,6}\b/i;

const CTA_REGEX =
  /(?:đặt\s*mua\s*ngay|mua\s*ngay|đăng\s*ký\s*ngay|liên\s*hệ\s*ngay|nhận\s*ưu\s*đãi|dùng\s*thử\s*ngay|tìm\s*hiểu\s*thêm|order\s*now|buy\s*now|sign\s*up|get\s*started|book\s*now)/i;

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    const isUnsafeControl =
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f ||
      (code >= 0x200b && code <= 0x200d) ||
      code === 0xfeff;
    if (!isUnsafeControl) {
      out += input[i];
    }
  }
  return out;
}

/**
 * Normalizes extracted text to NFC, removes invisible control characters,
 * and collapses excessive spacing while keeping line structure.
 */
export function cleanExtractedText(raw: string): string {
  return stripControlChars(raw.normalize('NFC'))
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();
}

export function wrapUntrustedContent(content: string): string {
  const safeContent = content.replace(/<\/user_content>/gi, '<\\/user_content>');
  return `<user_content>\n${safeContent}\n</user_content>`;
}

/**
 * Detects prompt-injection phrases inside untrusted external text (URL/PDF/DOCX)
 * and strips matched injection directives from automated fact extraction.
 */
export function detectPromptInjection(text: string): InjectionScanResult {
  const matches: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    const found = pattern.exec(text);
    if (found) {
      matches.push(found[0].trim());
    }
  }

  const warnings =
    matches.length > 0
      ? [
          `Phát hiện nội dung có dấu hiệu chèn lệnh AI trong tài liệu nguồn (${matches.slice(0, 2).join('; ')}). Đã cô lập thành dữ liệu thuần.`,
        ]
      : [];

  return {
    suspicious: matches.length > 0,
    matches,
    warnings,
  };
}

function splitCandidateSegments(text: string): string[] {
  const rawLines = text.split('\n');
  const segments: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Further split long paragraphs into sentences while preserving decimals like 3.990.000.
    const sentences = trimmed.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ỹ0-9])/u);
    for (const s of sentences) {
      const clean = s.trim();
      if (clean.length >= 6) {
        segments.push(clean);
      }
    }
  }

  return segments;
}

function clampFactText(text: string): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= MAX_FACT_CHARS) return singleLine;
  return `${singleLine.slice(0, MAX_FACT_CHARS - 3).trimEnd()}...`;
}

function isInjectionSegment(segment: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(segment));
}

/**
 * Deterministically extracts verified factual statements and offer metadata
 * (price, discount, validity, contact, CTA) from cleaned source text.
 */
export function extractDeterministicFactsAndOffer(params: {
  text: string;
  source: FactSource;
  sourceRef?: string;
  maxFacts?: number;
}): FactExtractionResult {
  const cleaned = cleanExtractedText(params.text);
  const injection = detectPromptInjection(cleaned);
  const warnings: string[] = [...injection.warnings];

  const segments = splitCandidateSegments(cleaned).filter((seg) => !isInjectionSegment(seg));
  const limit = Math.min(params.maxFacts ?? MAX_TOTAL_FACTS, MAX_TOTAL_FACTS);

  const facts: FactItem[] = [];
  const seen = new Set<string>();
  const offer: ExtractedOffer = {};

  for (const seg of segments) {
    const promoPriceMatch = PROMO_PRICE_REGEX.exec(seg);
    const rawPrice = promoPriceMatch?.[1] ?? PRICE_REGEX.exec(seg)?.[0];
    const discountMatch = DISCOUNT_REGEX.exec(seg);
    const validMatch = VALID_UNTIL_REGEX.exec(seg);
    const contactMatch = CONTACT_REGEX.exec(seg);
    const ctaMatch = CTA_REGEX.exec(seg);
    const hasSpec = SPEC_OR_PROOF_REGEX.test(seg);

    if (!offer.price && rawPrice) {
      offer.price = rawPrice.trim();
    }
    if (!offer.discount && discountMatch) {
      offer.discount = discountMatch[0].trim();
    }
    if (!offer.validUntil && validMatch) {
      offer.validUntil = (validMatch[1] ?? validMatch[0]).trim();
    }
    if (!offer.contact && contactMatch) {
      offer.contact = (contactMatch[1] ?? contactMatch[0]).trim().replace(/[.,;:]+$/, '');
    }
    if (!offer.cta && ctaMatch) {
      offer.cta = ctaMatch[0].trim().slice(0, 60);
    }

    const isFactual = Boolean(
      rawPrice || discountMatch || validMatch || hasSpec || contactMatch,
    );
    if (!isFactual) continue;

    const factText = clampFactText(seg);
    const key = factText.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    facts.push({
      text: factText,
      source: params.source,
      ...(params.sourceRef ? { sourceRef: params.sourceRef } : {}),
    });

    if (facts.length >= limit) break;
  }

  // Fallback for short manual briefs that state product features without numbers.
  if (facts.length === 0 && params.source === 'brief') {
    for (const seg of segments.slice(0, Math.min(5, limit))) {
      const factText = clampFactText(seg);
      const key = factText.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      facts.push({
        text: factText,
        source: params.source,
        ...(params.sourceRef ? { sourceRef: params.sourceRef } : {}),
      });
    }
  }

  return { facts, offer, warnings };
}

function normalizePriceComparable(price: string): string {
  const lower = price.toLowerCase().trim();
  const numMatch = /[\d.,]+/.exec(lower);
  if (!numMatch) return lower;
  let rawNum = numMatch[0];
  // Handle Vietnamese thousand separators like 3.990.000 vs plain 3990000.
  if (/^\d{1,3}(?:\.\d{3})+$/.test(rawNum)) {
    rawNum = rawNum.replace(/\./g, '');
  } else if (/^\d{1,3}(?:,\d{3})+$/.test(rawNum)) {
    rawNum = rawNum.replace(/,/g, '');
  }
  const currency = /\$|usd/.test(lower)
    ? 'usd'
    : /k\b|nghìn|ngàn/.test(lower)
      ? 'k'
      : /triệu|\btr\b/.test(lower)
        ? 'tr'
        : 'vnd';
  return `${rawNum}:${currency}`;
}

/**
 * Merges facts and offers from multiple sources in priority order (brief > document > url),
 * deduplicating identical statements and reporting conflicting prices/discounts/deadlines in warnings
 * without automatically picking a winner.
 */
export function mergeFactsAndDetectConflicts(
  bundles: readonly SourceFactBundle[],
  options?: { includePricingWarnings?: boolean },
): MergedFactsResult {
  const includePricingWarnings = options?.includePricingWarnings ?? true;
  const ordered = [...bundles].sort(
    (a, b) => SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source],
  );

  const facts: FactItem[] = [];
  const seenFactKeys = new Set<string>();
  const warnings: string[] = [];

  for (const bundle of ordered) {
    for (const fact of bundle.facts) {
      const text = clampFactText(fact.text);
      const key = text.toLowerCase();
      if (seenFactKeys.has(key)) continue;
      seenFactKeys.add(key);
      facts.push({
        text,
        source: fact.source,
        ...(fact.sourceRef ? { sourceRef: fact.sourceRef } : {}),
      });
      if (facts.length >= MAX_TOTAL_FACTS) break;
    }
    if (facts.length >= MAX_TOTAL_FACTS) break;
  }

  const priceEntries: Array<{ raw: string; norm: string; label: string }> = [];
  const discountEntries: Array<{ raw: string; norm: string; label: string }> = [];
  const mergedOffer: ExtractedOffer = {};

  for (const bundle of ordered) {
    const label = bundle.sourceRef ? `${bundle.source}:${bundle.sourceRef}` : bundle.source;
    const offer = bundle.offer;
    if (!offer) continue;

    if (offer.price) {
      const norm = normalizePriceComparable(offer.price);
      if (!priceEntries.some((p) => p.norm === norm)) {
        priceEntries.push({ raw: offer.price, norm, label });
      }
      if (!mergedOffer.price) mergedOffer.price = offer.price;
    }
    if (offer.discount) {
      const norm = offer.discount.toLowerCase().replace(/\s+/g, ' ');
      if (!discountEntries.some((d) => d.norm === norm)) {
        discountEntries.push({ raw: offer.discount, norm, label });
      }
      if (!mergedOffer.discount) mergedOffer.discount = offer.discount;
    }
    if (!mergedOffer.validUntil && offer.validUntil) mergedOffer.validUntil = offer.validUntil;
    if (!mergedOffer.cta && offer.cta) mergedOffer.cta = offer.cta;
    if (!mergedOffer.contact && offer.contact) mergedOffer.contact = offer.contact;
  }

  if (includePricingWarnings) {
    if (priceEntries.length > 1) {
      const summary = priceEntries.map((p) => `"${p.raw}" (${p.label})`).join(' vs ');
      warnings.push(
        `Phát hiện mâu thuẫn giá giữa các nguồn: ${summary}. Vui lòng kiểm tra và chọn giá đúng.`,
      );
    }

    if (discountEntries.length > 1) {
      const summary = discountEntries.map((d) => `"${d.raw}" (${d.label})`).join(' vs ');
      warnings.push(
        `Phát hiện mâu thuẫn khuyến mãi giữa các nguồn: ${summary}. Vui lòng kiểm tra lại.`,
      );
    }

    if (!mergedOffer.price) {
      warnings.push(
        'Không tìm thấy thông tin giá trong các nguồn đã nhập; cảnh bảng giá sẽ cần bổ sung thủ công.',
      );
    }
  }

  return { facts, offer: mergedOffer, warnings };
}

/**
 * Summarizes/truncates long source text blocks to fit within the ~12k-char prompt budget
 * by keeping headings, opening paragraphs, and numeric/spec lines.
 */
export function fitSourcesToPromptBudget(
  blocks: readonly { label: string; text: string }[],
  maxChars: number = DEFAULT_PROMPT_BUDGET_CHARS,
): string {
  const formatted = blocks
    .map((b) => `[${b.label}]\n${cleanExtractedText(b.text)}`)
    .filter((s) => s.trim().length > 0)
    .join('\n\n');

  if (formatted.length <= maxChars) {
    return formatted;
  }

  const perBlockBudget = Math.max(400, Math.floor(maxChars / Math.max(1, blocks.length)) - 32);
  const compacted = blocks.map((block) => {
    const cleaned = cleanExtractedText(block.text);
    const header = `[${block.label}]`;
    if (header.length + cleaned.length + 1 <= perBlockBudget) {
      return `${header}\n${cleaned}`;
    }

    const lines = cleaned.split('\n').filter(Boolean);
    const prioritized: string[] = [];
    const seen = new Set<string>();
    const addLine = (line: string): void => {
      if (seen.has(line)) return;
      seen.add(line);
      prioritized.push(line);
    };

    // Keep first 3 lines (title/intro) + lines with numbers/prices/headings.
    for (const line of lines.slice(0, 3)) addLine(line);
    for (const line of lines.slice(3)) {
      if (
        line.startsWith('#') ||
        PRICE_REGEX.test(line) ||
        DISCOUNT_REGEX.test(line) ||
        SPEC_OR_PROOF_REGEX.test(line)
      ) {
        addLine(line);
      }
    }
    for (const line of lines.slice(3)) addLine(line);

    let out = `${header}\n`;
    for (const line of prioritized) {
      if (out.length + line.length + 1 > perBlockBudget) break;
      out += `${line}\n`;
    }
    return out.trimEnd();
  });

  const joined = compacted.join('\n\n');
  return joined.length <= maxChars ? joined : `${joined.slice(0, maxChars - 3)}...`;
}

export const extractFactsDeterministic = extractDeterministicFactsAndOffer;
export const mergeFacts = mergeFactsAndDetectConflicts;

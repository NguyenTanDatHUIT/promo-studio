import type { PiiFinding as IpcPiiFinding } from '@shared/ipc-contract';

export type PiiKind = 'national_id' | 'payment_card' | 'personal_email' | 'personal_phone';

export interface PiiFinding {
  kind: PiiKind;
  match: string;
  masked: string;
  index: number;
}

export interface PiiDetectionResult {
  hasPii: boolean;
  findings: PiiFinding[];
  warnings: string[];
}

const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.com.vn',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
]);

function maskValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= 4) return '***';
  if (trimmed.includes('@')) {
    const [local, domain] = trimmed.split('@');
    const prefix = (local ?? '').slice(0, 2);
    return `${prefix}***@${domain ?? ''}`;
  }
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (!Number.isInteger(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function collectMatches(
  text: string,
  regex: RegExp,
  kind: PiiKind,
  predicate?: (match: RegExpExecArray) => boolean,
): PiiFinding[] {
  const results: PiiFinding[] = [];
  regex.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (predicate && !predicate(m)) continue;
    const raw = m[1] ?? m[0];
    const offset = m[1] !== undefined ? m.index + m[0].indexOf(m[1]) : m.index;
    results.push({
      kind,
      match: raw,
      masked: maskValue(raw),
      index: offset,
    });
  }
  return results;
}

/**
 * Scans extracted text for personal/sensitive information (national IDs, payment cards,
 * personal emails, personal mobile numbers) before content is sent to AI CLIs.
 */
export function detectPii(text: string): PiiDetectionResult {
  if (!text.trim()) {
    return { hasPii: false, findings: [], warnings: [] };
  }

  const findings: PiiFinding[] = [];

  // 1. Vietnamese CCCD (12 digits) / CMND (9 digits) with context keyword, or standalone 12-digit CCCD (001..096).
  findings.push(
    ...collectMatches(
      text,
      /(?:cccd|cmnd|căn cước(?:\s*công dân)?|chứng minh(?:\s*nhân dân)?|số định danh)\s*[:#-]?\s*(\d{9}|\d{12})\b/gi,
      'national_id',
    ),
    ...collectMatches(
      text,
      /\b(0(?:0[1-9]|[1-8]\d|9[0-6])\d{9})\b/g,
      'national_id',
      (m) => {
        const val = m[1] ?? m[0];
        return !findings.some((f) => f.kind === 'national_id' && f.match === val);
      },
    ),
  );

  // 2. Payment card numbers (13-19 digits, Luhn-valid).
  findings.push(
    ...collectMatches(
      text,
      /\b(?:\d[ -]?){13,19}\b/g,
      'payment_card',
      (m) => {
        const digits = m[0].replace(/\D/g, '');
        return digits.length >= 13 && digits.length <= 19 && passesLuhn(digits);
      },
    ),
  );

  // 3. Personal email addresses (gmail/yahoo/outlook/icloud/...).
  findings.push(
    ...collectMatches(
      text,
      /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
      'personal_email',
      (m) => PERSONAL_EMAIL_DOMAINS.has((m[1] ?? '').toLowerCase()),
    ),
  );

  // 4. Personal mobile phone numbers (VN +84 / 03,05,07,08,09), excluding 1800/1900 hotlines.
  findings.push(
    ...collectMatches(
      text,
      /(?<!\d)(?:\+84|0)(?:3\d|5[2689]|7[06-9]|8[1-9]|9\d)(?:[\s.-]?\d){7}(?!\d)/g,
      'personal_phone',
    ),
  );

  findings.sort((a, b) => a.index - b.index);

  const warnings: string[] = [];
  if (findings.length > 0) {
    const kindLabels = Array.from(new Set(findings.map((f) => f.kind))).join(', ');
    warnings.push(
      `Tài liệu có vẻ chứa thông tin cá nhân (${kindLabels}: ${findings.slice(0, 3).map((f) => f.masked).join(', ')}). Bạn có muốn loại bỏ trước khi gửi cho AI?`,
    );
  }

  return {
    hasPii: findings.length > 0,
    findings,
    warnings,
  };
}

/**
 * Replaces detected PII occurrences with explicit placeholders so users can opt in
 * to strip personal data before passing text to AI CLIs.
 */
export function redactPii(
  text: string,
  kinds?: readonly PiiKind[],
): { sanitizedText: string; redactedCount: number } {
  const { findings } = detectPii(text);
  const allowedKinds = kinds ? new Set(kinds) : null;
  const targets = findings.filter((f) => !allowedKinds || allowedKinds.has(f.kind));

  if (targets.length === 0) {
    return { sanitizedText: text, redactedCount: 0 };
  }

  let sanitized = text;
  let count = 0;
  // Deduplicate exact match strings and replace longest-first to prevent partial masking.
  const uniqueMatches = Array.from(new Set(targets.map((t) => t.match))).sort(
    (a, b) => b.length - a.length,
  );

  for (const raw of uniqueMatches) {
    const finding = targets.find((t) => t.match === raw)!;
    const label =
      finding.kind === 'national_id'
        ? '[REDACTED_ID]'
        : finding.kind === 'payment_card'
          ? '[REDACTED_CARD]'
          : finding.kind === 'personal_email'
            ? '[REDACTED_EMAIL]'
            : '[REDACTED_PHONE]';
    const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    const before = sanitized;
    sanitized = sanitized.replace(re, label);
    if (sanitized !== before) count++;
  }

  return { sanitizedText: sanitized, redactedCount: count };
}

const PII_KIND_MAP: Record<PiiKind, IpcPiiFinding['kind']> = {
  national_id: 'id_number',
  payment_card: 'card',
  personal_email: 'email',
  personal_phone: 'phone',
};

export function toIpcPiiFindings(
  findings: readonly PiiFinding[],
  sourceRef?: string,
): IpcPiiFinding[] {
  return findings.map((f) => ({
    kind: PII_KIND_MAP[f.kind],
    sample: f.masked,
    ...(sourceRef ? { sourceRef } : {}),
  }));
}

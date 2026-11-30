import { describe, expect, it } from 'vitest';
import { detectPii, redactPii } from '../../../src/main/ingest/pii';

describe('PII detection & redaction', () => {
  it('detects Vietnamese CCCD, Luhn-valid card, personal email, and personal phone while ignoring 1800/1900 hotlines', () => {
    const sample = [
      'Liên hệ hotline 1800 6688 hoặc 1900-1234.',
      'Thông tin cá nhân: CCCD 001095012345, SĐT 0912345678.',
      'Email hỗ trợ cá nhân: nguyenvana@gmail.com, công ty: sales@company.vn.',
      'Thẻ thanh toán test: 4111 1111 1111 1111.',
    ].join('\n');

    const detected = detectPii(sample);
    expect(detected.hasPii).toBe(true);
    expect(detected.warnings.length).toBe(1);
    expect(detected.findings.map((f) => f.kind)).toEqual(
      expect.arrayContaining(['national_id', 'payment_card', 'personal_email', 'personal_phone']),
    );
    expect(detected.findings.some((f) => f.match.includes('1800'))).toBe(false);
    expect(detected.findings.some((f) => f.match.includes('sales@company.vn'))).toBe(false);

    const { sanitizedText, redactedCount } = redactPii(sample);
    expect(redactedCount).toBe(4);
    expect(sanitizedText).toContain('[REDACTED_ID]');
    expect(sanitizedText).toContain('[REDACTED_CARD]');
    expect(sanitizedText).toContain('[REDACTED_EMAIL]');
    expect(sanitizedText).toContain('[REDACTED_PHONE]');
    expect(sanitizedText).toContain('1800 6688');
    expect(sanitizedText).toContain('sales@company.vn');
  });

  it('returns empty findings on clean product copy', () => {
    const clean = 'Máy lọc nước UV Pro giá 3.990.000đ, bảo hành 24 tháng. Hotline 1900 9999.';
    const res = detectPii(clean);
    expect(res.hasPii).toBe(false);
    expect(res.findings).toEqual([]);
    expect(res.warnings).toEqual([]);
  });
});

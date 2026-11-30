import { AppError } from '../../shared/errors';
import type { IngestedSourceSummary, PiiFinding } from '../../shared/ipc-contract';
import { cleanExtractedText, extractDeterministicFactsAndOffer } from './facts';
import { detectPii, type PiiKind } from './pii';

const MAX_BRIEF_CHARS = 8000;

function mapPiiKind(kind: PiiKind): PiiFinding['kind'] {
  switch (kind) {
    case 'national_id':
      return 'id_number';
    case 'payment_card':
      return 'card';
    case 'personal_email':
      return 'email';
    case 'personal_phone':
      return 'phone';
  }
}

export function ingestBriefText(params: {
  inputId: string;
  rawText: string;
}): { cleanedText: string; summary: IngestedSourceSummary } {
  const normalized = cleanExtractedText(params.rawText);
  if (!normalized) {
    throw new AppError('INPUT_EMPTY');
  }
  if (normalized.length > MAX_BRIEF_CHARS) {
    throw new AppError('INPUT_TOO_LARGE', { max: '8.000 ký tự' });
  }

  const pii = detectPii(normalized);
  const extracted = extractDeterministicFactsAndOffer({
    text: normalized,
    source: 'brief',
    sourceRef: 'user-brief',
  });

  const piiFindings: PiiFinding[] = pii.findings.map((f) => ({
    kind: mapPiiKind(f.kind),
    sample: f.masked,
    sourceRef: 'user-brief',
  }));

  return {
    cleanedText: normalized,
    summary: {
      inputId: params.inputId,
      kind: 'brief',
      ref: 'user-brief',
      excerpt: normalized.slice(0, 280),
      facts: extracted.facts,
      warnings: [...extracted.warnings, ...pii.warnings],
      piiFindings,
      assets: [],
    },
  };
}

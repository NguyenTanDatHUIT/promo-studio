import { createHash } from 'node:crypto';
import type {
  InputBuildProjectInput,
  InputBuildProjectInputResult,
  PiiFinding,
  ProjectSummary,
} from '../../shared/ipc-contract';
import { SCHEMA_VERSION } from '../../shared/schemas/common';
import { ProjectInput, purposeUsesPricing } from '../../shared/schemas/input-brief';
import type { IngestRepo } from '../db/repos/ingestRepo';
import { generateUlid } from '../db/repos/projectsRepo';
import {
  extractDeterministicFactsAndOffer,
  mergeFactsAndDetectConflicts,
  type ExtractedOffer,
  type FactSource,
  type SourceFactBundle,
} from './facts';
import { redactPii } from './pii';

interface StoredInputMeta {
  warnings?: string[];
  piiFindings?: PiiFinding[];
  offer?: ExtractedOffer;
}

export function buildProjectInputFromRepo(params: {
  project: ProjectSummary;
  ingestRepo: IngestRepo;
  input: InputBuildProjectInput;
}): InputBuildProjectInputResult {
  const inputs = params.ingestRepo.listInputs(params.project.id);
  const assets = params.ingestRepo.listAssets(params.project.id);

  let userBrief = '';
  const bundles: SourceFactBundle[] = [];
  const allWarnings: string[] = [];
  const allPiiFindings: PiiFinding[] = [];

  for (const row of inputs) {
    const meta = row.meta_json ? (JSON.parse(row.meta_json) as StoredInputMeta) : {};
    if (meta.warnings) allWarnings.push(...meta.warnings);
    if (meta.piiFindings) allPiiFindings.push(...meta.piiFindings);

    if (row.kind === 'image') continue;

    let text = row.extracted_text ?? '';
    if (params.input.stripPii && text) {
      text = redactPii(text).sanitizedText;
    }

    if (row.kind === 'brief') {
      userBrief = userBrief ? `${userBrief}\n${text}` : text;
    }

    const factSource: FactSource = row.kind === 'brief' ? 'brief' : row.kind === 'url' ? 'url' : 'document';
    const extracted = extractDeterministicFactsAndOffer({
      text,
      source: factSource,
      sourceRef: row.ref ?? undefined,
    });
    bundles.push({
      source: factSource,
      sourceRef: row.ref ?? undefined,
      facts: extracted.facts,
      offer: meta.offer ?? extracted.offer,
    });
  }

  const usesPricing = purposeUsesPricing(params.input.purpose);
  const merged = mergeFactsAndDetectConflicts(bundles, {
    includePricingWarnings: usesPricing,
  });
  const filteredWarnings = usesPricing
    ? allWarnings
    : allWarnings.filter((w) => !w.startsWith('Không tìm thấy thông tin giá'));
  const dedupedWarnings = Array.from(new Set([...filteredWarnings, ...merged.warnings]));

  const mergedOfferWithInput = {
    ...merged.offer,
    ...(params.input.offer ?? {}),
  };
  const offer: ProjectInput['offer'] = usesPricing
    ? mergedOfferWithInput
    : {
        ...(mergedOfferWithInput.cta ? { cta: mergedOfferWithInput.cta } : {}),
        ...(mergedOfferWithInput.contact ? { contact: mergedOfferWithInput.contact } : {}),
      };

  const rawDuration = params.input.targetDurationSec ?? params.project.durationSec;
  const targetDurationSec: 15 | 30 | 60 | 90 | 120 | 180 =
    rawDuration === 15 ||
    rawDuration === 30 ||
    rawDuration === 60 ||
    rawDuration === 90 ||
    rawDuration === 120 ||
    rawDuration === 180
      ? rawDuration
      : 30;

  const projectInput = ProjectInput.parse({
    schemaVersion: SCHEMA_VERSION,
    projectId: params.project.id,
    title: params.project.name,
    language: params.input.language ?? params.project.language,
    formats: params.input.formats ?? params.project.formats,
    targetDurationSec,
    purpose: params.input.purpose,
    userBrief: userBrief.slice(0, 8000),
    facts: merged.facts,
    offer,
    ...(params.input.audience ? { audience: params.input.audience } : {}),
    tone: params.input.tone ?? (params.project.tone as ProjectInput['tone']),
    brand: params.input.brand ?? { primary: '#2563EB' },
    assets,
    warnings: dedupedWarnings,
  });

  const inputHash = createHash('sha256').update(JSON.stringify(projectInput)).digest('hex');
  params.ingestRepo.saveProjectInputArtifact({
    artifactId: generateUlid(),
    projectId: params.project.id,
    projectInput,
    inputHash,
  });

  return {
    projectInput,
    piiFindings: params.input.stripPii ? [] : allPiiFindings,
  };
}

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION, type NodeId } from '@shared/schemas';
import { withTransaction } from '../db/client';
import { ArtifactsRepo, type ArtifactKind, type StoredArtifact } from '../db/repos/artifactsRepo';

export function computeStepInputHash(parts: {
  input: unknown;
  promptVersion: number;
  cli?: string | null;
  model?: string | null;
  schemaVersion?: number;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        schemaVersion: parts.schemaVersion ?? SCHEMA_VERSION,
        promptVersion: parts.promptVersion,
        cli: parts.cli ?? null,
        model: parts.model ?? null,
        input: parts.input,
      }),
    )
    .digest('hex')
    .slice(0, 24);
}

export function readStepCache<T>(params: {
  db: DatabaseSync;
  projectId: string;
  projectFolder: string;
  kind: ArtifactKind;
  node: string;
  inputHash: string;
}): StoredArtifact<T> | null {
  const artifacts = new ArtifactsRepo(params.db);
  const fromDb = artifacts.getLatestByInputHash<T>(params.projectId, params.kind, params.inputHash);
  if (fromDb) {
    return fromDb;
  }

  const cacheFile = path.join(params.projectFolder, 'cache', params.node, `${params.inputHash}.json`);
  if (!existsSync(cacheFile)) {
    return null;
  }

  try {
    const parsed = JSON.parse(readFileSync(cacheFile, 'utf8')) as {
      data: T;
      producedBy?: string;
      status?: string | null;
    };
    return artifacts.saveNext({
      projectId: params.projectId,
      kind: params.kind,
      data: parsed.data,
      status: parsed.status ?? null,
      inputHash: params.inputHash,
      producedBy: parsed.producedBy ?? 'cache',
    });
  } catch {
    return null;
  }
}

export function writeStepCacheFile(params: {
  projectFolder: string;
  node: string;
  inputHash: string;
  data: unknown;
  producedBy: string;
  status?: string | null;
}): void {
  const dir = path.join(params.projectFolder, 'cache', params.node);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, `${params.inputHash}.json`),
    JSON.stringify(
      {
        data: params.data,
        producedBy: params.producedBy,
        status: params.status ?? null,
      },
      null,
      2,
    ),
    'utf8',
  );
}

const ORDERED_CACHE_NODES: readonly NodeId[] = [
  'strategy',
  'script',
  'script_review',
  'storyboard',
  'storyboard_review',
  'voice',
  'align',
  'compose',
  'render',
  'visual_qa',
];

const NODE_TO_ARTIFACT_KIND: Partial<Record<NodeId, ArtifactKind>> = {
  strategy: 'brief',
  script: 'script',
  storyboard: 'storyboard',
};

export function invalidateDownstreamCache(params: {
  db: DatabaseSync;
  projectId: string;
  projectFolder: string;
  fromNode: NodeId;
}): { clearedNodes: NodeId[] } {
  const startIdx = ORDERED_CACHE_NODES.indexOf(params.fromNode);
  if (startIdx === -1) return { clearedNodes: [] };

  const downstream = ORDERED_CACHE_NODES.slice(startIdx);
  for (const node of downstream) {
    const dir = path.join(params.projectFolder, 'cache', node);
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  withTransaction(params.db, () => {
    for (const node of downstream) {
      const kind = NODE_TO_ARTIFACT_KIND[node];
      if (kind) {
        // Clear input_hash on existing artifacts so cache lookup won't short-circuit while preserving version history
        params.db
          .prepare("UPDATE artifacts SET input_hash = input_hash || ':invalidated' WHERE project_id = ? AND kind = ? AND input_hash NOT LIKE '%:invalidated'")
          .run(params.projectId, kind);
      }
      if (node === 'voice') {
        params.db.prepare('DELETE FROM voice_clips WHERE project_id = ?').run(params.projectId);
      }
    }
  });

  return { clearedNodes: downstream };
}

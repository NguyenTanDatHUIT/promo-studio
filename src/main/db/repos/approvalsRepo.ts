import type { DatabaseSync } from 'node:sqlite';
import type { Approval } from '../../../shared/schemas/review';
import { withTransaction } from '../client';
import { generateUlid } from './projectsRepo';

export type ApprovalGate = 'script_approval' | 'storyboard_approval';

interface ApprovalRow {
  id: string;
  project_id: string;
  gate: ApprovalGate;
  version: number;
  decision: Approval['decision'];
  comment: string | null;
  at: number;
}

function rowToApproval(row: ApprovalRow): Approval {
  return {
    gate: row.gate,
    version: row.version,
    decision: row.decision,
    ...(row.comment !== null ? { comment: row.comment } : {}),
    at: row.at,
  };
}

export class ApprovalsRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  record(params: {
    projectId: string;
    gate: ApprovalGate;
    version: number;
    decision: Approval['decision'];
    comment?: string;
  }): Approval {
    const id = generateUlid();
    const at = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO approvals (id, project_id, gate, version, decision, comment, at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          params.projectId,
          params.gate,
          params.version,
          params.decision,
          params.comment ?? null,
          at,
        );
    });

    return {
      gate: params.gate,
      version: params.version,
      decision: params.decision,
      ...(params.comment !== undefined ? { comment: params.comment } : {}),
      at,
    };
  }

  getLatest(projectId: string, gate: ApprovalGate): Approval | null {
    const row = this.db
      .prepare('SELECT * FROM approvals WHERE project_id = ? AND gate = ? ORDER BY at DESC, rowid DESC LIMIT 1')
      .get(projectId, gate) as unknown as ApprovalRow | undefined;
    return row ? rowToApproval(row) : null;
  }

  getForVersion(projectId: string, gate: ApprovalGate, version: number): Approval | null {
    const row = this.db
      .prepare(
        'SELECT * FROM approvals WHERE project_id = ? AND gate = ? AND version = ? ORDER BY at DESC, rowid DESC LIMIT 1',
      )
      .get(projectId, gate, version) as unknown as ApprovalRow | undefined;
    return row ? rowToApproval(row) : null;
  }

  listForProject(projectId: string): Approval[] {
    const rows = this.db
      .prepare('SELECT * FROM approvals WHERE project_id = ? ORDER BY at ASC, rowid ASC')
      .all(projectId) as unknown as ApprovalRow[];
    return rows.map(rowToApproval);
  }
}

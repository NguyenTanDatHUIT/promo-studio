import type { DatabaseSync } from 'node:sqlite';
import type { ErrorCode } from '../../../shared/errors';
import type { PersistedWorkflowEvent } from '../../../shared/ipc-contract';
import type { NodeId, NodeState } from '../../../shared/schemas/common';
import type { WorkflowEvent } from '../../../shared/workflow';
import { withTransaction } from '../client';
import { generateUlid } from './projectsRepo';

interface EventRow {
  id: number;
  project_id: string;
  type: string;
  node: string | null;
  payload_json: string;
  at: number;
}

export interface NodeRunRecord {
  id: string;
  projectId: string;
  node: NodeId;
  attempt: number;
  state: NodeState;
  startedAt: number | null;
  endedAt: number | null;
  errorCode: string | null;
}

export class EventsRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  appendEvent(projectId: string, event: WorkflowEvent): PersistedWorkflowEvent {
    const at = Date.now();
    const node = 'node' in event ? event.node : 'from' in event ? event.to : null;

    const insertedId = withTransaction(this.db, () => {
      const res = this.db
        .prepare(
          'INSERT INTO events (project_id, type, node, payload_json, at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(projectId, event.type, node, JSON.stringify(event), at);
      return Number(res.lastInsertRowid);
    });

    return {
      id: insertedId,
      projectId,
      event,
      at,
    };
  }

  listEvents(projectId: string, afterId = 0): PersistedWorkflowEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM events WHERE project_id = ? AND id > ? ORDER BY id ASC')
      .all(projectId, afterId) as unknown as EventRow[];

    return rows.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      event: JSON.parse(row.payload_json) as WorkflowEvent,
      at: row.at,
    }));
  }

  startNodeRun(params: {
    projectId: string;
    node: NodeId;
    attempt: number;
    inputHash?: string;
  }): string {
    const id = generateUlid();
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO node_runs (id, project_id, node, attempt, state, started_at, input_hash)
           VALUES (?, ?, ?, ?, 'running', ?, ?)`,
        )
        .run(id, params.projectId, params.node, params.attempt, now, params.inputHash ?? null);
    });
    return id;
  }

  finishNodeRun(params: {
    id: string;
    state: NodeState;
    errorCode?: ErrorCode;
    errorParams?: Record<string, string | number>;
  }): void {
    const now = Date.now();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `UPDATE node_runs
           SET state = ?, ended_at = ?, error_code = ?, error_params_json = ?
           WHERE id = ?`,
        )
        .run(
          params.state,
          now,
          params.errorCode ?? null,
          params.errorParams ? JSON.stringify(params.errorParams) : null,
          params.id,
        );
    });
  }

  countAttempts(projectId: string, node: NodeId): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM node_runs WHERE project_id = ? AND node = ?')
      .get(projectId, node) as { cnt: number };
    return Number(row.cnt);
  }

  listNodeRuns(projectId: string): NodeRunRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, project_id, node, attempt, state, started_at, ended_at, error_code
         FROM node_runs WHERE project_id = ? ORDER BY rowid ASC`,
      )
      .all(projectId) as Array<{
      id: string;
      project_id: string;
      node: NodeId;
      attempt: number;
      state: NodeState;
      started_at: number | null;
      ended_at: number | null;
      error_code: string | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      node: r.node,
      attempt: r.attempt,
      state: r.state,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      errorCode: r.error_code,
    }));
  }
}

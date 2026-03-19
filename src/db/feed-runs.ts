// src/db/feed-runs.ts
// Data access functions for the feed_runs table.

import type Database from 'better-sqlite3';
import type { FeedRunRow } from '../types.js';

export interface FeedRunRowWithNames extends FeedRunRow {
  office_name?: string | null;
  office_slug?: string | null;
  service_name?: string | null;
  service_slug?: string | null;
}

function rowToFeedRun(row: Record<string, unknown>): FeedRunRow {
  return {
    id: row['id'] as number,
    office_id: row['office_id'] as number | null,
    service_id: row['service_id'] as number | null,
    started_at: row['started_at'] as string,
    completed_at: row['completed_at'] as string | null,
    total_items: row['total_items'] as number | null,
    status: row['status'] as 'running' | 'success' | 'error',
    error_message: row['error_message'] as string | null,
    created_at: row['created_at'] as string,
  };
}

function rowToFeedRunWithNames(row: Record<string, unknown>): FeedRunRowWithNames {
  return {
    ...rowToFeedRun(row),
    office_name: row['office_name'] as string | null | undefined,
    office_slug: row['office_slug'] as string | null | undefined,
    service_name: row['service_name'] as string | null | undefined,
    service_slug: row['service_slug'] as string | null | undefined,
  };
}

export function createRun(
  db: Database.Database,
  officeId: number | null,
  serviceId: number | null,
): FeedRunRow {
  const stmt = db.prepare(`
    INSERT INTO feed_runs (office_id, service_id, status)
    VALUES (:office_id, :service_id, 'running')
  `);
  const result = stmt.run({ office_id: officeId, service_id: serviceId });
  const created = getRunById(db, result.lastInsertRowid as number);
  if (!created) throw new Error('Failed to retrieve created feed run');
  return created;
}

export interface UpdateRunData {
  completed_at?: string;
  total_items?: number;
  status?: 'running' | 'success' | 'error';
  error_message?: string | null;
}

export function updateRun(db: Database.Database, id: number, data: UpdateRunData): FeedRunRow {
  const stmt = db.prepare(`
    UPDATE feed_runs
    SET
      completed_at  = COALESCE(:completed_at, completed_at),
      total_items   = COALESCE(:total_items, total_items),
      status        = COALESCE(:status, status),
      error_message = CASE WHEN :em_set = 1 THEN :error_message ELSE error_message END
    WHERE id = :id
  `);
  stmt.run({
    id,
    completed_at: data.completed_at ?? null,
    total_items: data.total_items ?? null,
    status: data.status ?? null,
    error_message: data.error_message ?? null,
    em_set: 'error_message' in data ? 1 : 0,
  });
  const updated = getRunById(db, id);
  if (!updated) throw new Error(`FeedRun with id ${id} not found`);
  return updated;
}

export interface FeedRunFilter {
  officeId?: number;
  serviceId?: number;
  limit?: number;
}

export function getRecentRuns(db: Database.Database, filter?: FeedRunFilter): FeedRunRowWithNames[] {
  const conditions: string[] = [];
  const params: Record<string, unknown> = {};

  if (filter?.officeId !== undefined) {
    conditions.push('fr.office_id = :officeId');
    params['officeId'] = filter.officeId;
  }
  if (filter?.serviceId !== undefined) {
    conditions.push('fr.service_id = :serviceId');
    params['serviceId'] = filter.serviceId;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limitClause = filter?.limit ? `LIMIT ${filter.limit}` : 'LIMIT 50';
  const stmt = db.prepare(`
    SELECT
      fr.*,
      o.name  AS office_name,
      o.slug  AS office_slug,
      s.name  AS service_name,
      s.slug  AS service_slug
    FROM feed_runs fr
    LEFT JOIN offices  o ON o.id = fr.office_id
    LEFT JOIN services s ON s.id = fr.service_id
    ${where}
    ORDER BY fr.started_at DESC
    ${limitClause}
  `);
  return (stmt.all(params) as Record<string, unknown>[]).map(rowToFeedRunWithNames);
}

export function getRunById(db: Database.Database, id: number): FeedRunRow | undefined {
  const stmt = db.prepare('SELECT * FROM feed_runs WHERE id = :id');
  const row = stmt.get({ id }) as Record<string, unknown> | undefined;
  return row ? rowToFeedRun(row) : undefined;
}

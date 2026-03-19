// src/source-resolver.ts
// Implements the source layering logic for multi-office feed resolution.
//
// Source precedence (lowest to highest specificity):
//   global → service → office → office-service
//
// All 4 scopes are UNIONED together for a given (officeId, serviceId) pair
// so that a feed gets all relevant sources, not just the most specific ones.

import type Database from 'better-sqlite3';
import type { SourceRow, StaticItemRow, SourceScope } from './types.js';

function rowToSource(row: Record<string, unknown>): SourceRow {
  return {
    id: row['id'] as number,
    slug: row['slug'] as string,
    label: row['label'] as string,
    type: row['type'] as string,
    category: row['category'] as string,
    scope: row['scope'] as SourceScope,
    office_id: row['office_id'] as number | null,
    service_id: row['service_id'] as number | null,
    url: row['url'] as string | null,
    channel_id: row['channel_id'] as string | null,
    playlist_id: row['playlist_id'] as string | null,
    soundcloud_user_id: row['soundcloud_user_id'] as string | null,
    active: (row['active'] as number) === 1,
    ttl_minutes: row['ttl_minutes'] as number,
    max_items: row['max_items'] as number | null,
    last_fetched_at: row['last_fetched_at'] as string | null,
    last_fetch_etag: row['last_fetch_etag'] as string | null,
    last_fetch_last_modified: row['last_fetch_last_modified'] as string | null,
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  };
}

function rowToStaticItem(row: Record<string, unknown>): StaticItemRow {
  return {
    id: row['id'] as number,
    slug: row['slug'] as string,
    title: row['title'] as string,
    url: row['url'] as string,
    author: row['author'] as string,
    pub_date: row['pub_date'] as string,
    description: row['description'] as string | null,
    categories: row['categories'] as string | null,
    thumbnail: row['thumbnail'] as string | null,
    status: row['status'] as 'active' | 'inactive',
    scope: row['scope'] as SourceScope,
    office_id: row['office_id'] as number | null,
    service_id: row['service_id'] as number | null,
    added_at: row['added_at'] as string,
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  };
}

/**
 * Resolve all active sources that apply to a given (officeId, serviceId) pair.
 *
 * Returns sources from all 4 scopes, unioned in a single SQL query:
 *   - global (scope='global', no office/service constraint)
 *   - service (scope='service', service_id matches)
 *   - office (scope='office', office_id matches)
 *   - office-service (scope='office-service', both match)
 */
export function resolveSourcesForFeed(
  db: Database.Database,
  officeId: number,
  serviceId: number,
): SourceRow[] {
  const stmt = db.prepare(`
    SELECT * FROM sources
    WHERE active = 1
      AND (
        -- Global: applies everywhere
        (scope = 'global')
        OR
        -- Service-specific: applies to all offices for this service
        (scope = 'service' AND service_id = :service_id)
        OR
        -- Office-specific: applies to all services for this office
        (scope = 'office' AND office_id = :office_id)
        OR
        -- Office+Service specific: the most targeted override
        (scope = 'office-service' AND office_id = :office_id AND service_id = :service_id)
      )
    ORDER BY
      CASE scope
        WHEN 'global'         THEN 1
        WHEN 'service'        THEN 2
        WHEN 'office'         THEN 3
        WHEN 'office-service' THEN 4
      END ASC,
      label ASC
  `);
  return (stmt.all({ office_id: officeId, service_id: serviceId }) as Record<string, unknown>[])
    .map(rowToSource);
}

/**
 * Resolve all active static items that apply to a given (officeId, serviceId) pair.
 *
 * Same layering logic as resolveSourcesForFeed — 4 scopes unioned in one query.
 */
export function resolveStaticItemsForFeed(
  db: Database.Database,
  officeId: number,
  serviceId: number,
): StaticItemRow[] {
  const stmt = db.prepare(`
    SELECT * FROM static_items
    WHERE status = 'active'
      AND (
        (scope = 'global')
        OR
        (scope = 'service' AND service_id = :service_id)
        OR
        (scope = 'office' AND office_id = :office_id)
        OR
        (scope = 'office-service' AND office_id = :office_id AND service_id = :service_id)
      )
    ORDER BY
      CASE scope
        WHEN 'global'         THEN 1
        WHEN 'service'        THEN 2
        WHEN 'office'         THEN 3
        WHEN 'office-service' THEN 4
      END ASC,
      pub_date DESC
  `);
  return (stmt.all({ office_id: officeId, service_id: serviceId }) as Record<string, unknown>[])
    .map(rowToStaticItem);
}

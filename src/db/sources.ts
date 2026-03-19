// src/db/sources.ts
// Data access functions for the sources table.

import type Database from 'better-sqlite3';
import type { SourceRow, SourceScope } from '../types.js';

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

export interface SourceFilter {
  scope?: SourceScope;
  officeId?: number;
  serviceId?: number;
}

export function getAllSources(db: Database.Database, filter?: SourceFilter): SourceRow[] {
  const conditions: string[] = [];
  const params: Record<string, unknown> = {};

  if (filter?.scope !== undefined) {
    conditions.push('scope = :scope');
    params['scope'] = filter.scope;
  }
  if (filter?.officeId !== undefined) {
    conditions.push('office_id = :officeId');
    params['officeId'] = filter.officeId;
  }
  if (filter?.serviceId !== undefined) {
    conditions.push('service_id = :serviceId');
    params['serviceId'] = filter.serviceId;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const stmt = db.prepare(`SELECT * FROM sources ${where} ORDER BY label ASC`);
  return (stmt.all(params) as Record<string, unknown>[]).map(rowToSource);
}

export function getSourceById(db: Database.Database, id: number): SourceRow | undefined {
  const stmt = db.prepare('SELECT * FROM sources WHERE id = :id');
  const row = stmt.get({ id }) as Record<string, unknown> | undefined;
  return row ? rowToSource(row) : undefined;
}

export function getSourceBySlug(db: Database.Database, slug: string): SourceRow | undefined {
  const stmt = db.prepare('SELECT * FROM sources WHERE slug = :slug');
  const row = stmt.get({ slug }) as Record<string, unknown> | undefined;
  return row ? rowToSource(row) : undefined;
}

export interface CreateSourceData {
  slug: string;
  label: string;
  type: string;
  category: string;
  scope?: SourceScope;
  office_id?: number | null;
  service_id?: number | null;
  url?: string | null;
  channel_id?: string | null;
  playlist_id?: string | null;
  soundcloud_user_id?: string | null;
  active?: boolean;
  ttl_minutes?: number;
  max_items?: number | null;
}

export function createSource(db: Database.Database, data: CreateSourceData): SourceRow {
  const stmt = db.prepare(`
    INSERT INTO sources (
      slug, label, type, category, scope,
      office_id, service_id,
      url, channel_id, playlist_id, soundcloud_user_id,
      active, ttl_minutes, max_items
    ) VALUES (
      :slug, :label, :type, :category, :scope,
      :office_id, :service_id,
      :url, :channel_id, :playlist_id, :soundcloud_user_id,
      :active, :ttl_minutes, :max_items
    )
  `);
  const result = stmt.run({
    slug: data.slug,
    label: data.label,
    type: data.type,
    category: data.category,
    scope: data.scope ?? 'global',
    office_id: data.office_id ?? null,
    service_id: data.service_id ?? null,
    url: data.url ?? null,
    channel_id: data.channel_id ?? null,
    playlist_id: data.playlist_id ?? null,
    soundcloud_user_id: data.soundcloud_user_id ?? null,
    active: data.active !== false ? 1 : 0,
    ttl_minutes: data.ttl_minutes ?? 60,
    max_items: data.max_items ?? null,
  });
  const created = getSourceById(db, result.lastInsertRowid as number);
  if (!created) throw new Error('Failed to retrieve created source');
  return created;
}

export interface UpdateSourceData {
  slug?: string;
  label?: string;
  type?: string;
  category?: string;
  scope?: SourceScope;
  office_id?: number | null;
  service_id?: number | null;
  url?: string | null;
  channel_id?: string | null;
  playlist_id?: string | null;
  soundcloud_user_id?: string | null;
  active?: boolean;
  ttl_minutes?: number;
  max_items?: number | null;
}

export function updateSource(db: Database.Database, id: number, data: UpdateSourceData): SourceRow {
  const stmt = db.prepare(`
    UPDATE sources
    SET
      slug                = COALESCE(:slug, slug),
      label               = COALESCE(:label, label),
      type                = COALESCE(:type, type),
      category            = COALESCE(:category, category),
      scope               = COALESCE(:scope, scope),
      office_id           = CASE WHEN :office_id_set = 1 THEN :office_id ELSE office_id END,
      service_id          = CASE WHEN :service_id_set = 1 THEN :service_id ELSE service_id END,
      url                 = CASE WHEN :url_set = 1 THEN :url ELSE url END,
      channel_id          = CASE WHEN :channel_id_set = 1 THEN :channel_id ELSE channel_id END,
      playlist_id         = CASE WHEN :playlist_id_set = 1 THEN :playlist_id ELSE playlist_id END,
      soundcloud_user_id  = CASE WHEN :sc_set = 1 THEN :soundcloud_user_id ELSE soundcloud_user_id END,
      active              = COALESCE(:active, active),
      ttl_minutes         = COALESCE(:ttl_minutes, ttl_minutes),
      max_items           = CASE WHEN :max_items_set = 1 THEN :max_items ELSE max_items END,
      updated_at          = datetime('now')
    WHERE id = :id
  `);
  stmt.run({
    id,
    slug: data.slug ?? null,
    label: data.label ?? null,
    type: data.type ?? null,
    category: data.category ?? null,
    scope: data.scope ?? null,
    office_id: data.office_id ?? null,
    office_id_set: 'office_id' in data ? 1 : 0,
    service_id: data.service_id ?? null,
    service_id_set: 'service_id' in data ? 1 : 0,
    url: data.url ?? null,
    url_set: 'url' in data ? 1 : 0,
    channel_id: data.channel_id ?? null,
    channel_id_set: 'channel_id' in data ? 1 : 0,
    playlist_id: data.playlist_id ?? null,
    playlist_id_set: 'playlist_id' in data ? 1 : 0,
    soundcloud_user_id: data.soundcloud_user_id ?? null,
    sc_set: 'soundcloud_user_id' in data ? 1 : 0,
    active: data.active !== undefined ? (data.active ? 1 : 0) : null,
    ttl_minutes: data.ttl_minutes ?? null,
    max_items: data.max_items ?? null,
    max_items_set: 'max_items' in data ? 1 : 0,
  });
  const updated = getSourceById(db, id);
  if (!updated) throw new Error(`Source with id ${id} not found`);
  return updated;
}

export function deleteSource(db: Database.Database, id: number): void {
  const stmt = db.prepare('DELETE FROM sources WHERE id = :id');
  stmt.run({ id });
}

export interface UpdateSourceCacheFields {
  last_fetched_at?: string | null;
  last_fetch_etag?: string | null;
  last_fetch_last_modified?: string | null;
}

export function updateSourceCacheFields(
  db: Database.Database,
  id: number,
  fields: UpdateSourceCacheFields,
): void {
  const stmt = db.prepare(`
    UPDATE sources
    SET
      last_fetched_at          = CASE WHEN :lfa_set = 1 THEN :last_fetched_at ELSE last_fetched_at END,
      last_fetch_etag          = CASE WHEN :etag_set = 1 THEN :last_fetch_etag ELSE last_fetch_etag END,
      last_fetch_last_modified = CASE WHEN :lm_set = 1 THEN :last_fetch_last_modified ELSE last_fetch_last_modified END,
      updated_at               = datetime('now')
    WHERE id = :id
  `);
  stmt.run({
    id,
    last_fetched_at: fields.last_fetched_at ?? null,
    lfa_set: 'last_fetched_at' in fields ? 1 : 0,
    last_fetch_etag: fields.last_fetch_etag ?? null,
    etag_set: 'last_fetch_etag' in fields ? 1 : 0,
    last_fetch_last_modified: fields.last_fetch_last_modified ?? null,
    lm_set: 'last_fetch_last_modified' in fields ? 1 : 0,
  });
}

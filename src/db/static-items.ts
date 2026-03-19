// src/db/static-items.ts
// Data access functions for the static_items table.

import type Database from 'better-sqlite3';
import type { StaticItemRow, SourceScope } from '../types.js';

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

export interface StaticItemFilter {
  scope?: SourceScope;
  officeId?: number;
  serviceId?: number;
}

export function getAllStaticItems(db: Database.Database, filter?: StaticItemFilter): StaticItemRow[] {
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
  const stmt = db.prepare(`SELECT * FROM static_items ${where} ORDER BY pub_date DESC`);
  return (stmt.all(params) as Record<string, unknown>[]).map(rowToStaticItem);
}

export function getStaticItemById(db: Database.Database, id: number): StaticItemRow | undefined {
  const stmt = db.prepare('SELECT * FROM static_items WHERE id = :id');
  const row = stmt.get({ id }) as Record<string, unknown> | undefined;
  return row ? rowToStaticItem(row) : undefined;
}

export function getStaticItemBySlug(db: Database.Database, slug: string): StaticItemRow | undefined {
  const stmt = db.prepare('SELECT * FROM static_items WHERE slug = :slug');
  const row = stmt.get({ slug }) as Record<string, unknown> | undefined;
  return row ? rowToStaticItem(row) : undefined;
}

export interface CreateStaticItemData {
  slug: string;
  title: string;
  url: string;
  author: string;
  pub_date: string;
  description?: string | null;
  categories?: string[] | null;
  thumbnail?: string | null;
  status?: 'active' | 'inactive';
  scope?: SourceScope;
  office_id?: number | null;
  service_id?: number | null;
  added_at?: string;
}

export function createStaticItem(db: Database.Database, data: CreateStaticItemData): StaticItemRow {
  const stmt = db.prepare(`
    INSERT INTO static_items (
      slug, title, url, author, pub_date,
      description, categories, thumbnail, status, scope,
      office_id, service_id, added_at
    ) VALUES (
      :slug, :title, :url, :author, :pub_date,
      :description, :categories, :thumbnail, :status, :scope,
      :office_id, :service_id, :added_at
    )
  `);
  const result = stmt.run({
    slug: data.slug,
    title: data.title,
    url: data.url,
    author: data.author,
    pub_date: data.pub_date,
    description: data.description ?? null,
    categories: data.categories ? JSON.stringify(data.categories) : null,
    thumbnail: data.thumbnail ?? null,
    status: data.status ?? 'active',
    scope: data.scope ?? 'global',
    office_id: data.office_id ?? null,
    service_id: data.service_id ?? null,
    added_at: data.added_at ?? new Date().toISOString(),
  });
  const created = getStaticItemById(db, result.lastInsertRowid as number);
  if (!created) throw new Error('Failed to retrieve created static item');
  return created;
}

export interface UpdateStaticItemData {
  slug?: string;
  title?: string;
  url?: string;
  author?: string;
  pub_date?: string;
  description?: string | null;
  categories?: string[] | null;
  thumbnail?: string | null;
  status?: 'active' | 'inactive';
  scope?: SourceScope;
  office_id?: number | null;
  service_id?: number | null;
}

export function updateStaticItem(db: Database.Database, id: number, data: UpdateStaticItemData): StaticItemRow {
  const stmt = db.prepare(`
    UPDATE static_items
    SET
      slug        = COALESCE(:slug, slug),
      title       = COALESCE(:title, title),
      url         = COALESCE(:url, url),
      author      = COALESCE(:author, author),
      pub_date    = COALESCE(:pub_date, pub_date),
      description = CASE WHEN :desc_set = 1 THEN :description ELSE description END,
      categories  = CASE WHEN :cats_set = 1 THEN :categories ELSE categories END,
      thumbnail   = CASE WHEN :thumb_set = 1 THEN :thumbnail ELSE thumbnail END,
      status      = COALESCE(:status, status),
      scope       = COALESCE(:scope, scope),
      office_id   = CASE WHEN :oid_set = 1 THEN :office_id ELSE office_id END,
      service_id  = CASE WHEN :sid_set = 1 THEN :service_id ELSE service_id END,
      updated_at  = datetime('now')
    WHERE id = :id
  `);
  stmt.run({
    id,
    slug: data.slug ?? null,
    title: data.title ?? null,
    url: data.url ?? null,
    author: data.author ?? null,
    pub_date: data.pub_date ?? null,
    description: data.description ?? null,
    desc_set: 'description' in data ? 1 : 0,
    categories: data.categories ? JSON.stringify(data.categories) : null,
    cats_set: 'categories' in data ? 1 : 0,
    thumbnail: data.thumbnail ?? null,
    thumb_set: 'thumbnail' in data ? 1 : 0,
    status: data.status ?? null,
    scope: data.scope ?? null,
    office_id: data.office_id ?? null,
    oid_set: 'office_id' in data ? 1 : 0,
    service_id: data.service_id ?? null,
    sid_set: 'service_id' in data ? 1 : 0,
  });
  const updated = getStaticItemById(db, id);
  if (!updated) throw new Error(`StaticItem with id ${id} not found`);
  return updated;
}

export function deleteStaticItem(db: Database.Database, id: number): void {
  const stmt = db.prepare('DELETE FROM static_items WHERE id = :id');
  stmt.run({ id });
}

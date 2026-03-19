// src/db/services.ts
// Data access functions for the services table.

import type Database from 'better-sqlite3';
import type { ServiceRow } from '../types.js';

function rowToService(row: Record<string, unknown>): ServiceRow {
  return {
    id: row['id'] as number,
    slug: row['slug'] as string,
    name: row['name'] as string,
    description: row['description'] as string | null,
    active: (row['active'] as number) === 1,
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  };
}

export function getAllServices(db: Database.Database): ServiceRow[] {
  const stmt = db.prepare('SELECT * FROM services ORDER BY name ASC');
  return (stmt.all() as Record<string, unknown>[]).map(rowToService);
}

export function getServiceById(db: Database.Database, id: number): ServiceRow | undefined {
  const stmt = db.prepare('SELECT * FROM services WHERE id = :id');
  const row = stmt.get({ id }) as Record<string, unknown> | undefined;
  return row ? rowToService(row) : undefined;
}

export function getServiceBySlug(db: Database.Database, slug: string): ServiceRow | undefined {
  const stmt = db.prepare('SELECT * FROM services WHERE slug = :slug');
  const row = stmt.get({ slug }) as Record<string, unknown> | undefined;
  return row ? rowToService(row) : undefined;
}

export interface UpdateServiceData {
  slug?: string;
  name?: string;
  description?: string | null;
  active?: boolean;
}

export function updateService(db: Database.Database, id: number, data: UpdateServiceData): ServiceRow {
  const stmt = db.prepare(`
    UPDATE services
    SET
      slug        = COALESCE(:slug, slug),
      name        = COALESCE(:name, name),
      description = CASE WHEN :desc_set = 1 THEN :description ELSE description END,
      active      = COALESCE(:active, active),
      updated_at  = datetime('now')
    WHERE id = :id
  `);
  stmt.run({
    id,
    slug: data.slug ?? null,
    name: data.name ?? null,
    description: data.description ?? null,
    desc_set: 'description' in data ? 1 : 0,
    active: data.active !== undefined ? (data.active ? 1 : 0) : null,
  });
  const updated = getServiceById(db, id);
  if (!updated) throw new Error(`Service with id ${id} not found`);
  return updated;
}

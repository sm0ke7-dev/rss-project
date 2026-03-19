// src/db/offices.ts
// Data access functions for the offices table.

import type Database from 'better-sqlite3';
import type { OfficeRow } from '../types.js';

// SQLite stores booleans as INTEGER — convert at the boundary
function rowToOffice(row: Record<string, unknown>): OfficeRow {
  return {
    id: row['id'] as number,
    slug: row['slug'] as string,
    name: row['name'] as string,
    city: row['city'] as string,
    state: row['state'] as string,
    phone: row['phone'] as string | null,
    active: (row['active'] as number) === 1,
    created_at: row['created_at'] as string,
    updated_at: row['updated_at'] as string,
  };
}

export function getAllOffices(db: Database.Database): OfficeRow[] {
  const stmt = db.prepare('SELECT * FROM offices ORDER BY name ASC');
  return (stmt.all() as Record<string, unknown>[]).map(rowToOffice);
}

export function getOfficeById(db: Database.Database, id: number): OfficeRow | undefined {
  const stmt = db.prepare('SELECT * FROM offices WHERE id = :id');
  const row = stmt.get({ id }) as Record<string, unknown> | undefined;
  return row ? rowToOffice(row) : undefined;
}

export function getOfficeBySlug(db: Database.Database, slug: string): OfficeRow | undefined {
  const stmt = db.prepare('SELECT * FROM offices WHERE slug = :slug');
  const row = stmt.get({ slug }) as Record<string, unknown> | undefined;
  return row ? rowToOffice(row) : undefined;
}

export interface CreateOfficeData {
  slug: string;
  name: string;
  city: string;
  state: string;
  phone?: string | null;
  active?: boolean;
}

export function createOffice(db: Database.Database, data: CreateOfficeData): OfficeRow {
  const stmt = db.prepare(`
    INSERT INTO offices (slug, name, city, state, phone, active)
    VALUES (:slug, :name, :city, :state, :phone, :active)
  `);
  const result = stmt.run({
    slug: data.slug,
    name: data.name,
    city: data.city,
    state: data.state,
    phone: data.phone ?? null,
    active: data.active !== false ? 1 : 0,
  });
  const created = getOfficeById(db, result.lastInsertRowid as number);
  if (!created) throw new Error('Failed to retrieve created office');
  return created;
}

export interface UpdateOfficeData {
  slug?: string;
  name?: string;
  city?: string;
  state?: string;
  phone?: string | null;
  active?: boolean;
}

export function updateOffice(db: Database.Database, id: number, data: UpdateOfficeData): OfficeRow {
  const stmt = db.prepare(`
    UPDATE offices
    SET
      slug       = COALESCE(:slug, slug),
      name       = COALESCE(:name, name),
      city       = COALESCE(:city, city),
      state      = COALESCE(:state, state),
      phone      = CASE WHEN :phone_set = 1 THEN :phone ELSE phone END,
      active     = COALESCE(:active, active),
      updated_at = datetime('now')
    WHERE id = :id
  `);
  stmt.run({
    id,
    slug: data.slug ?? null,
    name: data.name ?? null,
    city: data.city ?? null,
    state: data.state ?? null,
    phone: data.phone ?? null,
    phone_set: 'phone' in data ? 1 : 0,
    active: data.active !== undefined ? (data.active ? 1 : 0) : null,
  });
  const updated = getOfficeById(db, id);
  if (!updated) throw new Error(`Office with id ${id} not found`);
  return updated;
}

export function deleteOffice(db: Database.Database, id: number): void {
  const stmt = db.prepare('DELETE FROM offices WHERE id = :id');
  stmt.run({ id });
}

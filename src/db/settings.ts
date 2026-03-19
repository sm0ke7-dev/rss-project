// src/db/settings.ts
// Data access functions for the settings table.

import type Database from 'better-sqlite3';

export function getSetting(db: Database.Database, key: string): string | undefined {
  const stmt = db.prepare('SELECT value FROM settings WHERE key = :key');
  const row = stmt.get({ key }) as { value: string } | undefined;
  return row?.value;
}

export function setSetting(db: Database.Database, key: string, value: string): void {
  const stmt = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (:key, :value, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value      = excluded.value,
      updated_at = excluded.updated_at
  `);
  stmt.run({ key, value });
}

export function getAllSettings(db: Database.Database): Record<string, string> {
  const stmt = db.prepare('SELECT key, value FROM settings ORDER BY key ASC');
  const rows = stmt.all() as { key: string; value: string }[];
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

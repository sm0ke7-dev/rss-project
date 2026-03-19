// src/db/feed-items-cache.ts
// Data access functions for the feed_items_cache table.

import type Database from 'better-sqlite3';
import type { FeedItemCacheRow } from '../types.js';

function rowToCacheItem(row: Record<string, unknown>): FeedItemCacheRow {
  return {
    id: row['id'] as number,
    source_id: row['source_id'] as number,
    item_guid: row['item_guid'] as string,
    title: row['title'] as string | null,
    link: row['link'] as string | null,
    pub_date: row['pub_date'] as string | null,
    description: row['description'] as string | null,
    author: row['author'] as string | null,
    thumbnail: row['thumbnail'] as string | null,
    categories: row['categories'] as string | null,
    raw_json: row['raw_json'] as string | null,
    fetched_at: row['fetched_at'] as string,
  };
}

export function getCachedItems(db: Database.Database, sourceId: number): FeedItemCacheRow[] {
  const stmt = db.prepare(
    'SELECT * FROM feed_items_cache WHERE source_id = :source_id ORDER BY pub_date DESC',
  );
  return (stmt.all({ source_id: sourceId }) as Record<string, unknown>[]).map(rowToCacheItem);
}

export interface CacheItemData {
  item_guid: string;
  title?: string | null;
  link?: string | null;
  pub_date?: string | null;
  description?: string | null;
  author?: string | null;
  thumbnail?: string | null;
  categories?: string[] | null;
  raw_json?: Record<string, unknown> | null;
}

export function upsertCachedItem(db: Database.Database, sourceId: number, item: CacheItemData): void {
  const stmt = db.prepare(`
    INSERT INTO feed_items_cache (
      source_id, item_guid, title, link, pub_date,
      description, author, thumbnail, categories, raw_json, fetched_at
    ) VALUES (
      :source_id, :item_guid, :title, :link, :pub_date,
      :description, :author, :thumbnail, :categories, :raw_json, datetime('now')
    )
    ON CONFLICT(source_id, item_guid) DO UPDATE SET
      title       = excluded.title,
      link        = excluded.link,
      pub_date    = excluded.pub_date,
      description = excluded.description,
      author      = excluded.author,
      thumbnail   = excluded.thumbnail,
      categories  = excluded.categories,
      raw_json    = excluded.raw_json,
      fetched_at  = excluded.fetched_at
  `);
  stmt.run({
    source_id: sourceId,
    item_guid: item.item_guid,
    title: item.title ?? null,
    link: item.link ?? null,
    pub_date: item.pub_date ?? null,
    description: item.description ?? null,
    author: item.author ?? null,
    thumbnail: item.thumbnail ?? null,
    categories: item.categories ? JSON.stringify(item.categories) : null,
    raw_json: item.raw_json ? JSON.stringify(item.raw_json) : null,
  });
}

export function clearCacheForSource(db: Database.Database, sourceId: number): void {
  const stmt = db.prepare('DELETE FROM feed_items_cache WHERE source_id = :source_id');
  stmt.run({ source_id: sourceId });
}

export function isCacheValid(db: Database.Database, sourceId: number, ttlMinutes: number): boolean {
  const stmt = db.prepare(`
    SELECT fetched_at
    FROM feed_items_cache
    WHERE source_id = :source_id
    ORDER BY fetched_at DESC
    LIMIT 1
  `);
  const row = stmt.get({ source_id: sourceId }) as { fetched_at: string } | undefined;
  if (!row) return false;

  const fetchedAt = new Date(row.fetched_at).getTime();
  const now = Date.now();
  const ttlMs = ttlMinutes * 60 * 1000;

  return now - fetchedAt < ttlMs;
}

// src/fetchers/static-ingester.ts
// Converts StaticItem[] (from static-items.json) OR StaticItemRow[] (from DB) into FeedItem[].
// No network calls — these items are manually curated authority documents.

import type { StaticItem, StaticItemRow, FeedItem, FetchResult } from '../types.js';
import { log } from '../logger.js';

// Fallback thumbnail for PDF items without a specific thumbnail URL
const PDF_FALLBACK_THUMBNAIL = 'https://upload.wikimedia.org/wikipedia/commons/8/87/PDF_file_icon.svg';

/**
 * Map a StaticItem (PDF/document) to a FeedItem.
 * pubDate is the document's original publication date, not today.
 */
function mapStaticItem(item: StaticItem): FeedItem {
  const pubDate = new Date(item.pubDate);
  if (isNaN(pubDate.getTime())) {
    log('warn', `[static] Item "${item.id}" has invalid pubDate "${item.pubDate}" — using addedAt`);
  }

  return {
    id: `static:${item.id}`,
    title: item.title,
    link: item.url,
    pubDate: isNaN(pubDate.getTime()) ? new Date(item.addedAt) : pubDate,
    sourceId: 'static',
    sourceType: 'pdf',
    description: item.description,
    author: item.author,
    thumbnail: item.thumbnail ?? PDF_FALLBACK_THUMBNAIL,
    categories: item.categories,
    media: {
      type: 'document',
      url: item.url,
      mimeType: 'application/pdf',
    },
    ingestedAt: new Date(),
    isStatic: true,
  };
}

/**
 * Map a StaticItemRow (from DB) to a FeedItem.
 * Handles the snake_case DB fields and JSON-encoded categories.
 */
function mapStaticItemRow(row: StaticItemRow): FeedItem {
  const pubDate = new Date(row.pub_date);
  if (isNaN(pubDate.getTime())) {
    log('warn', `[static] DB item "${row.slug}" has invalid pub_date "${row.pub_date}" — using added_at`);
  }

  let categories: string[] | undefined;
  if (row.categories) {
    try {
      const parsed = JSON.parse(row.categories) as unknown;
      if (Array.isArray(parsed)) {
        categories = parsed.filter((c): c is string => typeof c === 'string');
      }
    } catch {
      // Invalid JSON — ignore
    }
  }

  return {
    id: `static:${row.slug}`,
    title: row.title,
    link: row.url,
    pubDate: isNaN(pubDate.getTime()) ? new Date(row.added_at) : pubDate,
    sourceId: 'static',
    sourceType: 'pdf',
    description: row.description ?? undefined,
    author: row.author,
    thumbnail: row.thumbnail ?? PDF_FALLBACK_THUMBNAIL,
    categories,
    media: {
      type: 'document',
      url: row.url,
      mimeType: 'application/pdf',
    },
    ingestedAt: new Date(),
    isStatic: true,
  };
}

/**
 * Convert all active static items to FeedItems.
 * Accepts either legacy StaticItem[] (from JSON file) or StaticItemRow[] (from DB).
 * Inactive items (status: 'inactive') are silently excluded.
 */
export function ingestStaticItems(staticItems: StaticItem[]): FetchResult;
export function ingestStaticItems(staticItems: StaticItemRow[], fromDb: true): FetchResult;
export function ingestStaticItems(
  staticItems: StaticItem[] | StaticItemRow[],
  fromDb?: true,
): FetchResult {
  const startTime = Date.now();

  if (staticItems.length === 0) {
    return {
      sourceId: 'static',
      status: 'success',
      items: [],
      durationMs: Date.now() - startTime,
    };
  }

  if (fromDb) {
    const rows = staticItems as StaticItemRow[];
    const activeRows = rows.filter(r => r.status === 'active');
    const skippedCount = rows.length - activeRows.length;
    if (skippedCount > 0) {
      log('info', `[static] Skipping ${skippedCount} inactive static item(s)`);
    }
    const items = activeRows.map(mapStaticItemRow);
    log('info', `[static] Loaded ${items.length} static item(s) from DB`);
    return {
      sourceId: 'static',
      status: 'success',
      items,
      durationMs: Date.now() - startTime,
    };
  }

  const legacyItems = staticItems as StaticItem[];
  const activeItems = legacyItems.filter(item => item.status === 'active');
  const skippedCount = legacyItems.length - activeItems.length;

  if (skippedCount > 0) {
    log('info', `[static] Skipping ${skippedCount} inactive static item(s)`);
  }

  const items = activeItems.map(mapStaticItem);

  log('info', `[static] Loaded ${items.length} static item(s)`);

  return {
    sourceId: 'static',
    status: 'success',
    items,
    durationMs: Date.now() - startTime,
  };
}

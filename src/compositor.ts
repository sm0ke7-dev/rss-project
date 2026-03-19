// src/compositor.ts
// Merges, deduplicates, sorts, and trims all FeedItem arrays into the final composite feed.
// The deduplication key is the normalized URL — strips UTM params and tracking cruft.

import { normalizeUrl } from './url-normalizer.js';
import { log } from './logger.js';
import type { FeedItem, SourceCategory } from './types.js';

// Priority order for dedup: when two sources have the same URL, the higher-priority one wins
const CATEGORY_PRIORITY: Record<SourceCategory, number> = {
  brand: 3,
  authority: 2,
  freshness: 1,
};

// Map sourceId to its category for priority lookups during dedup
type SourceCategoryMap = Map<string, SourceCategory>;

/**
 * Merge, deduplicate, sort, and trim FeedItem arrays from multiple sources.
 *
 * @param allItems - One FeedItem[] per source, in priority order (brand sources first)
 * @param maxItems - Maximum number of items in the output feed
 * @param sourceCategoryMap - Maps sourceId to its category for dedup priority
 */
export function composeFeed(
  allItems: FeedItem[][],
  maxItems: number,
  sourceCategoryMap: SourceCategoryMap,
): FeedItem[] {
  // Flatten all source arrays into one pool
  const pool = allItems.flat();

  if (pool.length === 0) {
    log('warn', '[compositor] No items to compose — all sources returned empty');
    return [];
  }

  // Deduplicate by normalized URL
  // When two items share a URL, keep the one from the higher-priority source category.
  const seen = new Map<string, FeedItem>();

  for (const item of pool) {
    let normalizedKey: string;
    try {
      normalizedKey = normalizeUrl(item.link);
    } catch {
      // If URL normalization fails, use the raw link as the key
      normalizedKey = item.link;
    }

    const existing = seen.get(normalizedKey);
    if (!existing) {
      seen.set(normalizedKey, item);
    } else {
      // Determine which item to keep based on source category priority
      const existingPriority = CATEGORY_PRIORITY[sourceCategoryMap.get(existing.sourceId) ?? 'freshness'] ?? 1;
      const incomingPriority = CATEGORY_PRIORITY[sourceCategoryMap.get(item.sourceId) ?? 'freshness'] ?? 1;

      if (incomingPriority > existingPriority) {
        seen.set(normalizedKey, item);
        log('info', `[compositor] Dedup: replaced "${existing.sourceId}" item with higher-priority "${item.sourceId}" item for ${normalizedKey}`);
      }
      // else keep existing — no log needed for common case
    }
  }

  const deduplicated = Array.from(seen.values());
  const duplicatesRemoved = pool.length - deduplicated.length;
  if (duplicatesRemoved > 0) {
    log('info', `[compositor] Removed ${duplicatesRemoved} duplicate item(s) across sources`);
  }

  // Sort by pubDate descending (newest first)
  // Items with future dates are sorted to the top (they'll be logged as warnings during ingestion)
  // Items with invalid/epoch dates are sorted to the bottom
  const sorted = deduplicated.sort((a, b) => {
    const timeA = a.pubDate.getTime();
    const timeB = b.pubDate.getTime();
    return timeB - timeA;
  });

  // Trim to the configured maximum
  const trimmed = sorted.slice(0, maxItems);

  log('info', `[compositor] Composed feed: ${pool.length} total → ${deduplicated.length} after dedup → ${trimmed.length} after trim (max: ${maxItems})`);

  return trimmed;
}

/**
 * Build a SourceCategoryMap from a list of sources for use in composeFeed().
 */
export function buildSourceCategoryMap(
  sources: Array<{ id: string; category: SourceCategory }>,
): SourceCategoryMap {
  const map = new Map<string, SourceCategory>();
  for (const source of sources) {
    map.set(source.id, source.category);
  }
  // Static items use 'authority' category
  map.set('static', 'authority');
  return map;
}

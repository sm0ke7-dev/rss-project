// src/fetchers/rss-fetcher.ts
// Fetches any RSS 2.0 or Atom feed URL, normalizes items, and handles errors gracefully.
// Implements conditional GET (ETag / Last-Modified) to avoid re-downloading unchanged feeds.

import got from 'got';
import RssParser from 'rss-parser';
import { log } from '../logger.js';
import { normalizeRssItem } from '../normalizers/item-normalizer.js';
import type { FeedSource, FeedItem, FetchResult, SourceCacheEntry } from '../types.js';

const USER_AGENT = 'RssSuperFeed/1.0 (+https://github.com/rss-super-feed)';
const REQUEST_TIMEOUT_MS = 10_000;
const REQUEST_RETRIES = 2;

// Single shared parser instance — thread-safe for concurrent use
const parser = new RssParser({
  timeout: REQUEST_TIMEOUT_MS,
  // Capture YouTube-specific and media namespace fields
  customFields: {
    item: [
      ['yt:videoId', 'ytVideoId'],
      ['yt:channelId', 'ytChannelId'],
      ['media:group', 'mediaGroup'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['media:description', 'mediaDescription'],
    ],
  },
});

export type RssParserItem = RssParser.Item & {
  ytVideoId?: string;
  ytChannelId?: string;
  mediaGroup?: Record<string, unknown>;
  mediaThumbnail?: Record<string, unknown> | Array<Record<string, unknown>>;
  mediaDescription?: string;
  // rss-parser maps dc:creator as 'creator', and some feeds include 'author'
  author?: string;
  [key: string]: unknown;
};

/**
 * Fetch an RSS/Atom feed and return normalized FeedItems.
 *
 * Never throws — all errors are caught and returned as error status.
 * Uses ETag/Last-Modified from the cache entry for conditional GET.
 */
export async function fetchRssFeed(
  source: FeedSource,
  cacheEntry: SourceCacheEntry | undefined,
): Promise<FetchResult> {
  const startTime = Date.now();

  if (!source.url) {
    return {
      sourceId: source.id,
      status: 'error',
      items: [],
      error: `Source "${source.id}" has no URL configured`,
      durationMs: Date.now() - startTime,
    };
  }

  try {
    // Build conditional GET headers from cache state
    const headers: Record<string, string> = {
      'User-Agent': USER_AGENT,
      'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    };

    if (cacheEntry?.etag) {
      headers['If-None-Match'] = cacheEntry.etag;
    }
    if (cacheEntry?.lastModified) {
      headers['If-Modified-Since'] = cacheEntry.lastModified;
    }

    const response = await got(source.url, {
      headers,
      timeout: { request: REQUEST_TIMEOUT_MS },
      retry: { limit: REQUEST_RETRIES, methods: ['GET'] },
      throwHttpErrors: false, // We handle non-2xx ourselves
    });

    // 304 Not Modified — return cached items unchanged
    if (response.statusCode === 304) {
      const cachedItems = cacheEntry?.items ?? [];
      log('info', `[${source.id}] 304 Not Modified — using ${cachedItems.length} cached items`);
      return {
        sourceId: source.id,
        status: 'cached',
        items: cachedItems,
        etag: cacheEntry?.etag,
        lastModified: cacheEntry?.lastModified,
        durationMs: Date.now() - startTime,
      };
    }

    // Non-200 HTTP error
    if (response.statusCode !== 200) {
      log('error', `[${source.id}] HTTP ${response.statusCode} fetching ${source.url}`);
      return {
        sourceId: source.id,
        status: 'error',
        items: cacheEntry?.items ?? [],
        error: `HTTP ${response.statusCode}`,
        durationMs: Date.now() - startTime,
      };
    }

    // Warn about non-UTF-8 encoding (full iconv-lite preprocessing is a Phase 2 enhancement)
    const contentType = response.headers['content-type'] ?? '';
    if (contentType && !contentType.toLowerCase().includes('utf-8') && contentType.toLowerCase().includes('charset')) {
      log('warn', `[${source.id}] Non-UTF-8 content-type: "${contentType}" — may have encoding issues`);
    }

    // Parse the feed XML
    const feed = await parser.parseString(response.body);
    const rawItems = (feed.items ?? []) as unknown as RssParserItem[];

    const items: FeedItem[] = [];
    for (const rawItem of rawItems) {
      const normalized = normalizeRssItem(rawItem, source);
      if (normalized !== null) {
        items.push(normalized);
      }
    }

    // Apply per-source item limit
    const limitedItems = source.maxItems ? items.slice(0, source.maxItems) : items;

    log('info', `[${source.id}] Fetched ${limitedItems.length} items from ${source.url}`);

    return {
      sourceId: source.id,
      status: 'success',
      items: limitedItems,
      etag: response.headers['etag'] as string | undefined,
      lastModified: response.headers['last-modified'] as string | undefined,
      durationMs: Date.now() - startTime,
    };

  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    log('error', `[${source.id}] Failed to fetch ${source.url}: ${errorMessage}`);

    // Return cached items if available so a transient error doesn't erase our feed
    return {
      sourceId: source.id,
      status: 'error',
      items: cacheEntry?.items ?? [],
      error: errorMessage,
      durationMs: Date.now() - startTime,
    };
  }
}

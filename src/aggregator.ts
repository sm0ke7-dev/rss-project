// src/aggregator.ts
// Main pipeline orchestrator. Wires all fetchers, compositor, and generators together.
// Phase B: DB-aware multi-office/service pipeline.

import fs from 'fs/promises';
import path from 'path';
import pLimit from 'p-limit';
import type Database from 'better-sqlite3';
import { fetchRssFeed } from './fetchers/rss-fetcher.js';
import { fetchYouTubeFeed } from './fetchers/youtube-fetcher.js';
import { ingestStaticItems } from './fetchers/static-ingester.js';
import { composeFeed, buildSourceCategoryMap } from './compositor.js';
import { generateRss } from './generators/rss-generator.js';
import { generateAtom } from './generators/atom-generator.js';
import { generateHtml } from './generators/html-generator.js';
import { pingWebSub } from './websub-pinger.js';
import { log, logRunResult } from './logger.js';
import { resolveSourcesForFeed, resolveStaticItemsForFeed } from './source-resolver.js';
import { isCacheValid, upsertCachedItem, getCachedItems } from './db/feed-items-cache.js';
import { updateSourceCacheFields } from './db/sources.js';
import { getOfficeById } from './db/offices.js';
import { getServiceById } from './db/services.js';
import type {
  AppConfig,
  FeedSource,
  StaticItem,
  RunResult,
  ScopedRunResult,
  SourceResult,
  FetchResult,
  SourceCacheEntry,
  SourceCache,
  SourceRow,
  FeedItem,
} from './types.js';

const CACHE_FILENAME = 'source-cache.json';

// ─── Cache helpers (legacy file-based cache for backward compatibility) ─────────

async function loadSourceCache(cacheDir: string): Promise<SourceCache> {
  const cachePath = path.join(cacheDir, CACHE_FILENAME);
  try {
    const content = await fs.readFile(cachePath, 'utf-8');
    return JSON.parse(content) as SourceCache;
  } catch {
    // Cache doesn't exist yet on first run — that's fine
    return {};
  }
}

async function saveSourceCache(cacheDir: string, cache: SourceCache): Promise<void> {
  const cachePath = path.join(cacheDir, CACHE_FILENAME);
  await fs.writeFile(cachePath, JSON.stringify(cache, null, 2), 'utf-8');
}

// ─── Convert SourceRow to FeedSource ──────────────────────────────────────────

function sourceRowToFeedSource(row: SourceRow): FeedSource {
  // Build URL for youtube sources if not explicitly set
  let url = row.url ?? undefined;
  if ((row.type === 'youtube-rss' || row.type === 'youtube-api') && !url) {
    if (row.channel_id) {
      url = `https://www.youtube.com/feeds/videos.xml?channel_id=${row.channel_id}`;
    } else if (row.playlist_id) {
      url = `https://www.youtube.com/feeds/videos.xml?playlist_id=${row.playlist_id}`;
    }
  }

  return {
    id: String(row.id), // Use numeric ID as string for DB-sourced sources
    type: row.type as FeedSource['type'],
    label: row.label,
    category: row.category as FeedSource['category'],
    url,
    channelId: row.channel_id ?? undefined,
    playlistId: row.playlist_id ?? undefined,
    soundcloudUserId: row.soundcloud_user_id ?? undefined,
    active: row.active,
    ttlMinutes: row.ttl_minutes,
    maxItems: row.max_items ?? undefined,
    lastFetchedAt: row.last_fetched_at ?? undefined,
    lastFetchEtag: row.last_fetch_etag ?? undefined,
    lastFetchLastModified: row.last_fetch_last_modified ?? undefined,
  };
}

// ─── Convert FeedItemCacheRow to FeedItem ─────────────────────────────────────

function cacheRowToFeedItem(row: import('./types.js').FeedItemCacheRow, source: FeedSource): FeedItem {
  let categories: string[] | undefined;
  if (row.categories) {
    try {
      const parsed = JSON.parse(row.categories) as unknown;
      if (Array.isArray(parsed)) {
        categories = parsed.filter((c): c is string => typeof c === 'string');
      }
    } catch { /* ignore */ }
  }

  return {
    id: row.item_guid,
    title: row.title ?? 'Untitled',
    link: row.link ?? '',
    pubDate: row.pub_date ? new Date(row.pub_date) : new Date(),
    sourceId: source.id,
    sourceType: source.type === 'youtube-rss' || source.type === 'youtube-api' ? 'youtube' : 'rss',
    description: row.description ?? undefined,
    author: row.author ?? undefined,
    thumbnail: row.thumbnail ?? undefined,
    categories,
    ingestedAt: new Date(row.fetched_at),
    isStatic: false,
  };
}

// ─── DB-aware aggregation pipeline ───────────────────────────────────────────

/**
 * Run the full aggregation pipeline for a specific office+service combination.
 *
 * 1. Resolve applicable sources and static items from DB
 * 2. For each source: check DB cache — skip fetch if TTL hasn't expired
 * 3. Fetch fresh sources in parallel (with concurrency limit)
 * 4. Store fetched items in feed_items_cache
 * 5. Build per-feed config (title, description, output path)
 * 6. Compose → generate RSS/Atom/HTML outputs
 * 7. Return ScopedRunResult
 */
export async function runFeedAggregation(
  db: Database.Database,
  config: AppConfig,
  officeId: number,
  serviceId: number,
): Promise<ScopedRunResult> {
  const startedAt = new Date();

  // Fetch office and service metadata
  const office = getOfficeById(db, officeId);
  if (!office) {
    throw new Error(`Office with id ${officeId} not found`);
  }
  const service = getServiceById(db, serviceId);
  if (!service) {
    throw new Error(`Service with id ${serviceId} not found`);
  }

  const officeSlug = office.slug;
  const serviceSlug = service.slug;
  const feedLabel = `${office.name} ${service.name}`;

  log('info', `[aggregator] Starting feed run: ${feedLabel} (office=${officeId}, service=${serviceId})`);

  // ── Build per-feed config ──────────────────────────────────────────────────
  const outputDir = path.join(config.outputDir, officeSlug, serviceSlug);
  const feedLink = `${config.feedLink}/${officeSlug}/${serviceSlug}`;
  const feedTitle = `${office.name} ${service.name}`;
  const feedDescription = `Latest ${service.name} news and resources for ${office.city}, ${office.state}`;

  const feedOverrides = { title: feedTitle, description: feedDescription, feedLink };

  // Ensure output and support directories exist
  await fs.mkdir(outputDir, { recursive: true });
  await fs.mkdir(config.cacheDir, { recursive: true });
  await fs.mkdir(config.logsDir, { recursive: true });

  // ── Resolve sources and static items ──────────────────────────────────────
  const sourceRows = resolveSourcesForFeed(db, officeId, serviceId);
  const staticItemRows = resolveStaticItemsForFeed(db, officeId, serviceId);

  const limit = pLimit(config.fetchConcurrency);
  const sourceResults: SourceResult[] = [];
  const allFetchResults: FetchResult[] = [];

  // ── Fetch phase — with DB cache check ─────────────────────────────────────
  const fetchPromises = sourceRows.map(sourceRow =>
    limit(async (): Promise<FetchResult> => {
      const source = sourceRowToFeedSource(sourceRow);
      const sourceDbId = sourceRow.id;

      // Check if DB cache is still fresh
      if (isCacheValid(db, sourceDbId, sourceRow.ttl_minutes)) {
        const cachedRows = getCachedItems(db, sourceDbId);
        const cachedItems = cachedRows.map(r => cacheRowToFeedItem(r, source));
        log('info', `[aggregator] Source "${source.id}" (${source.label}) — DB cache valid, ${cachedItems.length} items`);
        return {
          sourceId: source.id,
          status: 'cached',
          items: cachedItems,
          durationMs: 0,
        };
      }

      // Build SourceCacheEntry from DB row for conditional GET
      const cacheEntry: SourceCacheEntry | undefined = sourceRow.last_fetched_at
        ? {
            sourceId: source.id,
            lastFetchedAt: sourceRow.last_fetched_at,
            etag: sourceRow.last_fetch_etag ?? undefined,
            lastModified: sourceRow.last_fetch_last_modified ?? undefined,
            items: [],
          }
        : undefined;

      let result: FetchResult;
      if (source.type === 'youtube-rss' || source.type === 'youtube-api') {
        result = await fetchYouTubeFeed(source, cacheEntry);
      } else if (source.type === 'rss') {
        result = await fetchRssFeed(source, cacheEntry);
      } else {
        log('warn', `[aggregator] Source "${source.id}" type "${source.type}" is not yet implemented — skipping`);
        result = {
          sourceId: source.id,
          status: 'error',
          items: [],
          error: `Source type "${source.type}" not implemented`,
          durationMs: 0,
        };
      }

      // Store successfully fetched items in DB cache
      if (result.status === 'success') {
        for (const item of result.items) {
          upsertCachedItem(db, sourceDbId, {
            item_guid: item.id,
            title: item.title,
            link: item.link,
            pub_date: item.pubDate.toISOString(),
            description: item.description ?? null,
            author: item.author ?? null,
            thumbnail: item.thumbnail ?? null,
            categories: item.categories ?? null,
            raw_json: item.raw ? item.raw : null,
          });
        }
        // Update source cache timestamp/etag in DB
        updateSourceCacheFields(db, sourceDbId, {
          last_fetched_at: new Date().toISOString(),
          last_fetch_etag: result.etag ?? null,
          last_fetch_last_modified: result.lastModified ?? null,
        });
      }

      return result;
    })
  );

  const fetchResults = await Promise.all(fetchPromises);
  allFetchResults.push(...fetchResults);

  // Static items from DB — always fresh (no network fetch needed)
  const staticResult = ingestStaticItems(staticItemRows, true);
  allFetchResults.push(staticResult);

  // Collect source results for the run log
  for (const result of fetchResults) {
    sourceResults.push({
      sourceId: result.sourceId,
      status: result.status,
      itemCount: result.items.length,
      durationMs: result.durationMs,
      error: result.error,
    });
  }
  sourceResults.push({
    sourceId: 'static',
    status: staticResult.status,
    itemCount: staticResult.items.length,
    durationMs: staticResult.durationMs,
    error: staticResult.error,
  });

  // ── Compose the feed ───────────────────────────────────────────────────────
  const allItems = allFetchResults.map(r => r.items);
  const feedSources = sourceRows.map(r => ({
    id: String(r.id),
    category: r.category as FeedSource['category'],
  }));
  const sourceCategoryMap = buildSourceCategoryMap([...feedSources, { id: 'static', category: 'authority' }]);
  const composedItems = composeFeed(allItems, config.maxFeedItems, sourceCategoryMap);

  // ── Generate outputs in parallel ───────────────────────────────────────────
  const [rssPath, atomPath, htmlPath] = await Promise.all([
    generateRss(composedItems, config, outputDir, feedOverrides),
    generateAtom(composedItems, config, outputDir, feedOverrides),
    generateHtml(composedItems, config, outputDir, feedOverrides),
  ]);

  const outputFiles = [rssPath, atomPath, htmlPath];

  // ── Ping WebSub hub ────────────────────────────────────────────────────────
  const feedUrl = `${feedLink}/feed.xml`;
  await pingWebSub(config, feedUrl);

  // ── Build and return result ────────────────────────────────────────────────
  const completedAt = new Date();
  const runResult: ScopedRunResult = {
    startedAt,
    completedAt,
    totalItems: composedItems.length,
    sources: sourceResults,
    outputFiles,
    officeId,
    serviceId,
    officeSlug,
    serviceSlug,
    runId: 0, // will be set by scheduler after DB insert
  };

  logRunResult(runResult);
  log('info', `[aggregator] Completed feed run: ${feedLabel} — ${composedItems.length} items, ${outputFiles.length} files`);

  return runResult;
}

// ─── Legacy pipeline (non-DB mode, kept for backward compatibility) ───────────

/**
 * Run the full aggregation pipeline (original non-DB mode).
 * Preserved for backward compatibility — used by the legacy scheduler.
 */
export async function runAggregation(
  config: AppConfig,
  sources: FeedSource[],
  staticItems: StaticItem[],
): Promise<RunResult> {
  const startedAt = new Date();
  log('info', `[aggregator] Starting aggregation run at ${startedAt.toISOString()}`);

  // Ensure output and cache directories exist
  await fs.mkdir(config.outputDir, { recursive: true });
  await fs.mkdir(config.cacheDir, { recursive: true });
  await fs.mkdir(config.logsDir, { recursive: true });

  // Load last-run cache for conditional GET support
  const sourceCache = await loadSourceCache(config.cacheDir);

  const limit = pLimit(config.fetchConcurrency);
  const sourceResults: SourceResult[] = [];
  const allFetchResults: FetchResult[] = [];

  // ── Fetch phase ───────────────────────────────────────────────────────────
  const activeSources = sources.filter(s => s.active);

  const fetchPromises = activeSources.map(source =>
    limit(async (): Promise<FetchResult> => {
      const cacheEntry = sourceCache[source.id];

      let result: FetchResult;
      if (source.type === 'youtube-rss' || source.type === 'youtube-api') {
        result = await fetchYouTubeFeed(source, cacheEntry);
      } else if (source.type === 'rss') {
        result = await fetchRssFeed(source, cacheEntry);
      } else {
        log('warn', `[aggregator] Source "${source.id}" type "${source.type}" is not yet implemented — skipping`);
        result = {
          sourceId: source.id,
          status: 'error',
          items: [],
          error: `Source type "${source.type}" not implemented in Phase 1`,
          durationMs: 0,
        };
      }

      return result;
    })
  );

  const fetchResults = await Promise.all(fetchPromises);
  allFetchResults.push(...fetchResults);

  // Static items don't need concurrency limiting — they're synchronous JSON reads
  const staticResult = ingestStaticItems(staticItems);
  allFetchResults.push(staticResult);

  // Collect source results for the run log
  for (const result of fetchResults) {
    sourceResults.push({
      sourceId: result.sourceId,
      status: result.status,
      itemCount: result.items.length,
      durationMs: result.durationMs,
      error: result.error,
    });
  }
  sourceResults.push({
    sourceId: 'static',
    status: staticResult.status,
    itemCount: staticResult.items.length,
    durationMs: staticResult.durationMs,
    error: staticResult.error,
  });

  // ── Update cache with new ETags/timestamps ────────────────────────────────
  for (const result of fetchResults) {
    if (result.status === 'success') {
      sourceCache[result.sourceId] = {
        sourceId: result.sourceId,
        lastFetchedAt: new Date().toISOString(),
        etag: result.etag,
        lastModified: result.lastModified,
        items: result.items,
      };
    }
  }
  await saveSourceCache(config.cacheDir, sourceCache);

  // ── Compose the feed ──────────────────────────────────────────────────────
  const allItems = allFetchResults.map(r => r.items);
  const sourceCategoryMap = buildSourceCategoryMap([...activeSources, { id: 'static', category: 'authority' }]);
  const composedItems = composeFeed(allItems, config.maxFeedItems, sourceCategoryMap);

  // ── Generate outputs in parallel ──────────────────────────────────────────
  const [rssPath, atomPath, htmlPath] = await Promise.all([
    generateRss(composedItems, config),
    generateAtom(composedItems, config),
    generateHtml(composedItems, config),
  ]);

  const outputFiles = [rssPath, atomPath, htmlPath];

  // ── Ping WebSub hub ───────────────────────────────────────────────────────
  const feedUrl = `${config.feedLink}/feed.xml`;
  await pingWebSub(config, feedUrl);

  // ── Build and log run result ───────────────────────────────────────────────
  const completedAt = new Date();
  const runResult: RunResult = {
    startedAt,
    completedAt,
    totalItems: composedItems.length,
    sources: sourceResults,
    outputFiles,
  };

  logRunResult(runResult);

  return runResult;
}

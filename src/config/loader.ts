// src/config/loader.ts
// Loads and validates all configuration files into typed objects.
// This is the single entry point for all config — call loadConfig() once at startup.
// Phase B: DB settings take precedence over app.yaml values when passed in.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import type { AppConfig, FeedSource, StaticItem, FeedSourceType, SourceCategory } from '../types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

// ─── Raw YAML shapes (before validation) ──────────────────────────────────────

interface RawAppYaml {
  feed?: {
    title?: string;
    description?: string;
    link?: string;
    imageUrl?: string;
    language?: string;
  };
  aggregation?: {
    maxFeedItems?: number;
    fetchConcurrency?: number;
    cronSchedule?: string;
  };
  websub?: {
    ping?: boolean;
    hubUrl?: string;
  };
  server?: {
    port?: number;
  };
  paths?: {
    outputDir?: string;
    cacheDir?: string;
    logsDir?: string;
  };
}

interface RawSourcesYaml {
  sources?: unknown[];
}

interface RawStaticItemsJson {
  items?: unknown[];
}

// ─── Validation helpers ────────────────────────────────────────────────────────

function requireString(obj: Record<string, unknown>, key: string, context: string): string {
  const val = obj[key];
  if (typeof val !== 'string' || val.trim() === '') {
    throw new Error(`Config error in ${context}: "${key}" must be a non-empty string (got ${JSON.stringify(val)})`);
  }
  return val.trim();
}

function requireBoolean(obj: Record<string, unknown>, key: string, context: string): boolean {
  const val = obj[key];
  if (typeof val !== 'boolean') {
    throw new Error(`Config error in ${context}: "${key}" must be a boolean (got ${JSON.stringify(val)})`);
  }
  return val;
}

function requireNumber(obj: Record<string, unknown>, key: string, context: string): number {
  const val = obj[key];
  if (typeof val !== 'number' || isNaN(val)) {
    throw new Error(`Config error in ${context}: "${key}" must be a number (got ${JSON.stringify(val)})`);
  }
  return val;
}

const VALID_SOURCE_TYPES: FeedSourceType[] = ['youtube-rss', 'youtube-api', 'soundcloud-api', 'rss', 'static'];
const VALID_CATEGORIES: SourceCategory[] = ['brand', 'authority', 'freshness'];

function validateSource(raw: unknown, index: number): FeedSource {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`Config error: sources[${index}] must be an object`);
  }
  const obj = raw as Record<string, unknown>;
  const context = `sources[${index}]`;

  const id = requireString(obj, 'id', context);
  const typeRaw = requireString(obj, 'type', context);
  const label = requireString(obj, 'label', context);
  const categoryRaw = requireString(obj, 'category', context);
  const active = requireBoolean(obj, 'active', context);
  const ttlMinutes = requireNumber(obj, 'ttlMinutes', context);

  if (!VALID_SOURCE_TYPES.includes(typeRaw as FeedSourceType)) {
    throw new Error(`Config error in ${context}: "type" must be one of ${VALID_SOURCE_TYPES.join(', ')} (got "${typeRaw}")`);
  }
  if (!VALID_CATEGORIES.includes(categoryRaw as SourceCategory)) {
    throw new Error(`Config error in ${context}: "category" must be one of ${VALID_CATEGORIES.join(', ')} (got "${categoryRaw}")`);
  }

  const type = typeRaw as FeedSourceType;
  const category = categoryRaw as SourceCategory;

  const channelId = typeof obj['channelId'] === 'string' ? obj['channelId'] : undefined;
  const playlistId = typeof obj['playlistId'] === 'string' ? obj['playlistId'] : undefined;
  const soundcloudUserId = typeof obj['soundcloudUserId'] === 'string' ? obj['soundcloudUserId'] : undefined;
  const maxItems = typeof obj['maxItems'] === 'number' ? obj['maxItems'] : undefined;

  // Determine the feed URL
  let url = typeof obj['url'] === 'string' ? obj['url'] : undefined;

  if (type === 'youtube-rss' || type === 'youtube-api') {
    if (!url) {
      if (channelId) {
        url = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
      } else if (playlistId) {
        url = `https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`;
      } else if (active) {
        // Only error for active sources — inactive ones can be incomplete
        throw new Error(`Config error in ${context}: YouTube source requires "url", "channelId", or "playlistId"`);
      }
    }
  } else if (type === 'rss' && !url && active) {
    throw new Error(`Config error in ${context}: RSS source requires "url"`);
  }

  return {
    id,
    type,
    label,
    category,
    url,
    channelId,
    playlistId,
    soundcloudUserId,
    active,
    ttlMinutes,
    maxItems,
    lastFetchedAt: typeof obj['lastFetchedAt'] === 'string' ? obj['lastFetchedAt'] : undefined,
    lastFetchEtag: typeof obj['lastFetchEtag'] === 'string' ? obj['lastFetchEtag'] : undefined,
    lastFetchLastModified: typeof obj['lastFetchLastModified'] === 'string' ? obj['lastFetchLastModified'] : undefined,
  };
}

function validateStaticItem(raw: unknown, index: number): StaticItem {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`Config error: static-items.json items[${index}] must be an object`);
  }
  const obj = raw as Record<string, unknown>;
  const context = `static-items.json items[${index}]`;

  const id = requireString(obj, 'id', context);
  const title = requireString(obj, 'title', context);
  const url = requireString(obj, 'url', context);
  const author = requireString(obj, 'author', context);
  const pubDate = requireString(obj, 'pubDate', context);
  const addedAt = requireString(obj, 'addedAt', context);

  const statusRaw = obj['status'];
  if (statusRaw !== 'active' && statusRaw !== 'inactive') {
    throw new Error(`Config error in ${context}: "status" must be "active" or "inactive" (got ${JSON.stringify(statusRaw)})`);
  }

  return {
    id,
    title,
    url,
    author,
    pubDate,
    addedAt,
    status: statusRaw,
    description: typeof obj['description'] === 'string' ? obj['description'] : undefined,
    thumbnail: typeof obj['thumbnail'] === 'string' ? obj['thumbnail'] : undefined,
    categories: Array.isArray(obj['categories'])
      ? (obj['categories'] as unknown[]).filter((c): c is string => typeof c === 'string')
      : undefined,
  };
}

// ─── Main loader ───────────────────────────────────────────────────────────────

export interface LoadedConfig {
  appConfig: AppConfig;
  sources: FeedSource[];
  staticItems: StaticItem[];
}

/**
 * Load configuration from app.yaml, merging in any DB settings that override it.
 *
 * @param dbSettings - Optional Record<string, string> from the DB settings table.
 *                     DB values override app.yaml values for the same key.
 *                     Pass undefined (or omit) to use app.yaml values only.
 */
export function loadConfig(dbSettings?: Record<string, string>): LoadedConfig {
  // ── Load app.yaml ──────────────────────────────────────────────────────────
  const appYamlPath = path.join(PROJECT_ROOT, 'config', 'app.yaml');
  if (!fs.existsSync(appYamlPath)) {
    throw new Error(`Config file not found: ${appYamlPath}`);
  }
  const appRaw = yaml.load(fs.readFileSync(appYamlPath, 'utf-8')) as RawAppYaml;

  // Helper: DB setting overrides YAML value when present
  const db = dbSettings ?? {};
  const dbStr = (key: string): string | undefined => db[key];
  const dbNum = (key: string): number | undefined => {
    const v = db[key];
    if (v === undefined) return undefined;
    const n = Number(v);
    return isNaN(n) ? undefined : n;
  };
  const dbBool = (key: string): boolean | undefined => {
    const v = db[key];
    if (v === undefined) return undefined;
    return v === 'true';
  };

  const outputDirRel = appRaw.paths?.outputDir ?? './output';
  const cacheDirRel = appRaw.paths?.cacheDir ?? './cache';
  const logsDirRel = appRaw.paths?.logsDir ?? './logs';

  const appConfig: AppConfig = {
    feedTitle: dbStr('feed.title') ?? appRaw.feed?.title ?? 'RSS Super Feed',
    feedDescription: dbStr('feed.description') ?? appRaw.feed?.description ?? 'Aggregated content feed',
    feedLink: dbStr('feed.link') ?? appRaw.feed?.link ?? 'https://example.com',
    feedImageUrl: dbStr('feed.imageUrl') ?? appRaw.feed?.imageUrl,
    feedLanguage: dbStr('feed.language') ?? appRaw.feed?.language ?? 'en-us',
    maxFeedItems: parseInt(
      process.env['MAX_FEED_ITEMS'] ??
        String(dbNum('aggregation.maxFeedItems') ?? appRaw.aggregation?.maxFeedItems ?? 50),
      10,
    ),
    fetchConcurrency: dbNum('aggregation.fetchConcurrency') ?? appRaw.aggregation?.fetchConcurrency ?? 5,
    cronSchedule: dbStr('aggregation.cronSchedule') ?? appRaw.aggregation?.cronSchedule ?? '0 * * * *',
    websubHubUrl: dbStr('websub.hubUrl') ?? appRaw.websub?.hubUrl ?? 'https://pubsubhubbub.appspot.com/',
    pingWebsub: dbBool('websub.ping') ?? appRaw.websub?.ping ?? false,
    port: parseInt(
      process.env['PORT'] ?? String(dbNum('server.port') ?? appRaw.server?.port ?? 3000),
      10,
    ),
    outputDir: path.resolve(PROJECT_ROOT, outputDirRel),
    cacheDir: path.resolve(PROJECT_ROOT, cacheDirRel),
    logsDir: path.resolve(PROJECT_ROOT, logsDirRel),
  };

  // ── Load sources.yaml ──────────────────────────────────────────────────────
  const sourcesYamlPath = path.join(PROJECT_ROOT, 'config', 'sources.yaml');
  if (!fs.existsSync(sourcesYamlPath)) {
    throw new Error(`Config file not found: ${sourcesYamlPath}`);
  }
  const sourcesRaw = yaml.load(fs.readFileSync(sourcesYamlPath, 'utf-8')) as RawSourcesYaml;
  if (!Array.isArray(sourcesRaw?.sources)) {
    throw new Error(`Config error in sources.yaml: "sources" must be an array`);
  }
  const sources = sourcesRaw.sources.map((s, i) => validateSource(s, i));

  // ── Load static-items.json ────────────────────────────────────────────────
  const staticItemsPath = path.join(PROJECT_ROOT, 'config', 'static-items.json');
  let staticItems: StaticItem[] = [];
  if (fs.existsSync(staticItemsPath)) {
    const staticRaw = JSON.parse(fs.readFileSync(staticItemsPath, 'utf-8')) as RawStaticItemsJson;
    if (Array.isArray(staticRaw?.items)) {
      staticItems = staticRaw.items.map((item, i) => validateStaticItem(item, i));
    }
  }

  return { appConfig, sources, staticItems };
}

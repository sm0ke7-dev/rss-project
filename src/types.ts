// src/types.ts
// All TypeScript interfaces for the RSS Super Feed aggregation system.

// ─── Multi-Office DB Row Types ────────────────────────────────────────────────

export type SourceScope = 'global' | 'service' | 'office' | 'office-service';

export interface OfficeRow {
  id: number;
  slug: string;
  name: string;
  city: string;
  state: string;
  phone: string | null;
  active: boolean;          // stored as INTEGER 0/1, converted at boundary
  created_at: string;       // ISO 8601
  updated_at: string;       // ISO 8601
}

export interface ServiceRow {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  active: boolean;          // stored as INTEGER 0/1, converted at boundary
  created_at: string;
  updated_at: string;
}

export interface SourceRow {
  id: number;
  slug: string;
  label: string;
  type: string;             // FeedSourceType values
  category: string;         // SourceCategory values
  scope: SourceScope;
  office_id: number | null;
  service_id: number | null;
  url: string | null;
  channel_id: string | null;
  playlist_id: string | null;
  soundcloud_user_id: string | null;
  active: boolean;          // stored as INTEGER 0/1, converted at boundary
  ttl_minutes: number;
  max_items: number | null;
  last_fetched_at: string | null;
  last_fetch_etag: string | null;
  last_fetch_last_modified: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaticItemRow {
  id: number;
  slug: string;
  title: string;
  url: string;
  author: string;
  pub_date: string;         // ISO 8601
  description: string | null;
  categories: string | null; // JSON array stored as text, e.g. '["space","science"]'
  thumbnail: string | null;
  status: 'active' | 'inactive';
  scope: SourceScope;
  office_id: number | null;
  service_id: number | null;
  added_at: string;         // ISO 8601
  created_at: string;
  updated_at: string;
}

export interface FeedRunRow {
  id: number;
  office_id: number | null;
  service_id: number | null;
  started_at: string;       // ISO 8601
  completed_at: string | null;
  total_items: number | null;
  status: 'running' | 'success' | 'error';
  error_message: string | null;
  created_at: string;
}

export interface FeedItemCacheRow {
  id: number;
  source_id: number;
  item_guid: string;
  title: string | null;
  link: string | null;
  pub_date: string | null;
  description: string | null;
  author: string | null;
  thumbnail: string | null;
  categories: string | null; // JSON array stored as text
  raw_json: string | null;   // Full raw item serialized as JSON
  fetched_at: string;        // ISO 8601
}

// ─── Higher-level domain types ────────────────────────────────────────────────

export interface Office {
  id: number;
  slug: string;
  name: string;
  city: string;
  state: string;
  phone: string | null;
  active: boolean;
}

export interface Service {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  active: boolean;
}

export interface ScopedSource extends SourceRow {
  // Resolved display info (joined from offices/services when needed)
  officeName?: string;
  serviceName?: string;
}

export interface FeedTarget {
  officeId: number;
  serviceId: number;
  officeSlug: string;
  serviceSlug: string;
}

// ─── Core Feed Item ────────────────────────────────────────────────────────────

export type SourceType = 'youtube' | 'soundcloud' | 'pdf' | 'rss' | 'article';
export type MediaType = 'video' | 'audio' | 'document';

export interface MediaMetadata {
  type: MediaType;
  url?: string;          // Direct file/stream URL
  mimeType?: string;     // 'video/mp4' | 'audio/mpeg' | 'application/pdf'
  durationSeconds?: number;
  embedUrl?: string;     // YouTube embed URL, SoundCloud widget URL
  width?: number;
  height?: number;
}

export interface FeedItem {
  // ── Required ──────────────────────────────────────────────────────────────
  id: string;            // Globally unique. Format: "{sourceId}:{canonical-url}"
  title: string;
  link: string;          // Canonical URL to the original content
  pubDate: Date;         // Original publication date — NOT ingestion date
  sourceId: string;      // References FeedSource.id
  sourceType: SourceType;

  // ── Recommended ───────────────────────────────────────────────────────────
  description?: string;  // HTML-safe sanitized text (max ~500 chars)
  author?: string;       // Channel name, author, or institution
  thumbnail?: string;    // Image URL for HTML card display
  categories?: string[]; // Topic tags from source or manually assigned

  // ── Media (video, audio, PDF) ─────────────────────────────────────────────
  media?: MediaMetadata;

  // ── Internal tracking ────────────────────────────────────────────────────
  ingestedAt: Date;      // When this aggregator first saw this item
  isStatic: boolean;     // true for PDF/authority items (not from live feeds)

  // ── Debug (stripped from output) ─────────────────────────────────────────
  raw?: Record<string, unknown>; // Original parsed feed object
}

// ─── Feed Source Config ───────────────────────────────────────────────────────

export type SourceCategory = 'brand' | 'authority' | 'freshness';

export type FeedSourceType =
  | 'youtube-rss'     // Free Atom feed, no API key, max 15 videos
  | 'youtube-api'     // Data API v3, requires API key (Phase 2 upgrade path)
  | 'soundcloud-api'  // Client Credentials OAuth (Phase 2)
  | 'rss'             // Standard RSS 2.0 / Atom feed
  | 'static';         // Manual entries (PDFs, documents)

export interface FeedSource {
  id: string;                    // Unique slug, e.g. "acme-youtube"
  type: FeedSourceType;
  label: string;                 // Human-readable display name
  category: SourceCategory;      // brand | authority | freshness

  // ── Connection ────────────────────────────────────────────────────────────
  url?: string;                  // Feed URL (RSS/Atom) or API base URL
  channelId?: string;            // YouTube channel_id (for youtube-rss/youtube-api)
  playlistId?: string;           // YouTube playlist_id (alternative to channelId)
  soundcloudUserId?: string;     // SoundCloud user URN (Phase 2)

  // ── Behavior ──────────────────────────────────────────────────────────────
  active: boolean;               // Skip source entirely when false
  ttlMinutes: number;            // Minimum minutes between fetches (default: 60)
  maxItems?: number;             // Max items to take from this source per run

  // ── HTTP caching state (written by aggregator, read on next run) ──────────
  lastFetchedAt?: string;        // ISO 8601 string
  lastFetchEtag?: string;        // ETag header value for conditional GET
  lastFetchLastModified?: string; // Last-Modified header value
}

// ─── Static Item (PDF / authority document) ───────────────────────────────────

export interface StaticItem {
  id: string;            // Stable slug, e.g. "cdc-2024-report"
  title: string;
  url: string;           // Direct PDF URL
  author: string;        // Institution or author name
  pubDate: string;       // ISO 8601 — the document's original publication date
  description?: string;  // Abstract or first 300 chars extracted from PDF
  categories?: string[];
  thumbnail?: string;    // Institution logo or generic PDF icon URL
  status: 'active' | 'inactive'; // inactive = 404 or link-rotted
  addedAt: string;       // ISO 8601 — when you added it to static-items.json
}

// ─── Aggregator Run Result ────────────────────────────────────────────────────

export interface SourceResult {
  sourceId: string;
  status: 'success' | 'cached' | 'error';
  itemCount: number;
  durationMs: number;
  error?: string;
}

export interface RunResult {
  startedAt: Date;
  completedAt: Date;
  totalItems: number;
  sources: SourceResult[];
  outputFiles: string[];
}

export interface ScopedRunResult extends RunResult {
  officeId: number;
  serviceId: number;
  officeSlug: string;
  serviceSlug: string;
  runId: number;
}

// ─── App Config (loaded from environment + config files) ─────────────────────

export interface AppConfig {
  feedTitle: string;
  feedDescription: string;
  feedLink: string;           // Your website / landing page URL
  feedImageUrl?: string;      // Feed logo image
  feedLanguage: string;       // e.g. 'en-us'
  maxFeedItems: number;       // Default: 50
  fetchConcurrency: number;   // p-limit cap, default: 5
  cronSchedule: string;       // Cron expression, default: '0 * * * *'
  websubHubUrl: string;       // Default: 'https://pubsubhubbub.appspot.com/'
  pingWebsub: boolean;
  port: number;               // Express server port
  outputDir: string;          // Absolute path to output directory
  cacheDir: string;           // Absolute path to cache directory
  logsDir: string;            // Absolute path to logs directory
}

// ─── Source Cache (persisted between runs) ────────────────────────────────────

export interface SourceCacheEntry {
  sourceId: string;
  lastFetchedAt: string;      // ISO 8601
  etag?: string;
  lastModified?: string;
  items: FeedItem[];
}

export interface SourceCache {
  [sourceId: string]: SourceCacheEntry;
}

// ─── Fetch Result (internal, not persisted) ───────────────────────────────────

export interface FetchResult {
  sourceId: string;
  status: 'success' | 'cached' | 'error';
  items: FeedItem[];
  etag?: string;
  lastModified?: string;
  error?: string;
  durationMs: number;
}

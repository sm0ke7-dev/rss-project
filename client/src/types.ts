// client/src/types.ts
// Shared TypeScript interfaces matching the server-side types.

// ─── Legacy types (kept for compatibility) ────────────────────────────────────

export type SourceCategory = 'brand' | 'authority' | 'freshness';

export type FeedSourceType =
  | 'youtube-rss'
  | 'youtube-api'
  | 'soundcloud-api'
  | 'rss'
  | 'static';

export interface FeedSource {
  id: string;
  type: FeedSourceType;
  label: string;
  category: SourceCategory;
  url?: string;
  channelId?: string;
  playlistId?: string;
  soundcloudUserId?: string;
  active: boolean;
  ttlMinutes: number;
  maxItems?: number;
  lastFetchedAt?: string;
}

export interface SourceResult {
  sourceId: string;
  status: 'success' | 'cached' | 'error';
  itemCount: number;
  durationMs: number;
  error?: string;
}

export interface RunResult {
  startedAt: string;
  completedAt: string;
  totalItems: number;
  sources: SourceResult[];
  outputFiles: string[];
}

export interface StatusResponse {
  feedReady: boolean;
  isRunning: boolean;
  lastRun: string | null;
  lastRunResult: RunResult | null;
}

export interface FeedItem {
  title: string;
  link: string;
  pubDate: string;
  description: string;
  author: string;
  category: string[];
  sourceId: string;
}

// ─── Phase C types ─────────────────────────────────────────────────────────────

/** SourceType union for the scoped system */
export type SourceType = 'youtube-rss' | 'rss' | 'static' | 'soundcloud-api';

/**
 * Scope determines which feeds a source or static item applies to:
 * - global: all offices, all services
 * - service: one service, all offices
 * - office: one office, all services
 * - office-service: one specific office + service combination
 */
export type SourceScope = 'global' | 'service' | 'office' | 'office-service';

export interface Office {
  id: number;
  name: string;
  slug: string;
  city: string;
  state: string;
  active: boolean;
  createdAt?: string;
}

export interface Service {
  id: number;
  name: string;
  slug: string;
  active: boolean;
  sortOrder: number;
}

export interface ScopedSource {
  id: number;
  label: string;
  type: SourceType;
  category: SourceCategory;
  scope: SourceScope;
  officeId?: number | null;
  serviceId?: number | null;
  url?: string | null;
  channelId?: string | null;
  maxItems?: number | null;
  ttlMinutes: number;
  active: boolean;
  lastFetchedAt?: string | null;
  createdAt?: string;
  // populated join fields (optional, returned from resolve endpoint)
  officeName?: string;
  serviceName?: string;
}

export interface StaticItem {
  id: string;
  title: string;
  url: string;
  author: string;
  pubDate: string;
  description?: string;
  categories?: string[];
  thumbnail?: string;
  status: 'active' | 'inactive';
  addedAt: string;
  // scoping fields (Phase C)
  scope?: SourceScope;
  officeId?: number | null;
  serviceId?: number | null;
}

export type RunStatus = 'pending' | 'running' | 'success' | 'error';

export interface FeedRun {
  id: number;
  officeId: number;
  serviceId: number;
  officeName?: string;
  serviceSlug?: string;
  officeSlug?: string;
  serviceName?: string;
  status: RunStatus;
  itemCount?: number | null;
  durationMs?: number | null;
  error?: string | null;
  startedAt: string;
  completedAt?: string | null;
}

/** A cell in the status grid — one per office×service combination */
export interface FeedStatusCell {
  officeId: number;
  serviceId: number;
  lastRun?: FeedRun | null;
  /** Derived status for display */
  cellStatus: 'ok' | 'stale' | 'error' | 'never';
}

/** The full offices×services status matrix */
export type FeedStatusGrid = FeedStatusCell[][];

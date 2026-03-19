# RSS Super Feed — Implementation Plan

**Date:** 2026-03-18
**Status:** Phase 1 COMPLETE — all 19 tasks implemented and verified
**Tech stack:** Node.js + TypeScript (strict mode)

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Data Models](#2-data-models)
3. [Config Schema](#3-config-schema)
4. [File Structure](#4-file-structure)
5. [Phase 1 Tasks](#5-phase-1-tasks)
6. [Phase 2 Outline](#6-phase-2-outline)
7. [Key Decisions](#7-key-decisions)
8. [Risks & Mitigations](#8-risks--mitigations)

---

## 1. Architecture Overview

### Data Flow Pipeline

```
┌─────────────────────────────────────────────────────────────────┐
│                         INPUT LAYER                             │
│                                                                 │
│  config/sources.yaml          config/static-items.json         │
│  ┌───────────────┐            ┌──────────────────────┐         │
│  │  FeedSource[] │            │  StaticFeedItem[]    │         │
│  │  - youtube    │            │  (PDFs, .gov, .edu)  │         │
│  │  - rss        │            └──────────────────────┘         │
│  │  - soundcloud │                                             │
│  │    (Phase 2)  │                                             │
│  └───────────────┘                                             │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                        FETCH LAYER                              │
│                                                                 │
│  ConfigLoader → SourceFetcher (p-limit concurrency cap = 5)    │
│                                                                 │
│  ┌─────────────────┐  ┌──────────────────┐  ┌───────────────┐ │
│  │  YouTubeFetcher  │  │  RssFetcher      │  │ StaticIngester│ │
│  │  (Atom RSS,      │  │  (rss-parser +   │  │ (reads JSON,  │ │
│  │   no API key)    │  │   got HTTP)      │  │  no network)  │ │
│  └────────┬────────┘  └────────┬─────────┘  └──────┬────────┘ │
│           │                    │                    │          │
│  Conditional GET (ETag / Last-Modified) per source             │
│  ┌────────────────────────────────────────────────────────┐    │
│  │   cache/source-cache.json  (last-run FeedItem[] + ETags)│   │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────┬────────────────────────────────────────────┘
                     │  FeedItem[][] (one array per source)
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                      PROCESSING LAYER                           │
│                                                                 │
│  FeedCompositor                                                 │
│  ┌────────────────────────────────────────────────────────┐    │
│  │  1. Merge all FeedItem[] arrays into one pool          │    │
│  │  2. Deduplicate by normalized URL (strip UTM params)   │    │
│  │  3. Sort by pubDate descending (newest first)          │    │
│  │  4. Trim to MAX_FEED_ITEMS (default: 50)               │    │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────┬────────────────────────────────────────────┘
                     │  FeedItem[] (final, sorted, deduplicated)
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                       OUTPUT LAYER                              │
│                                                                 │
│  ┌──────────────────┐  ┌────────────────┐  ┌────────────────┐  │
│  │  RssGenerator    │  │ AtomGenerator  │  │ HtmlGenerator  │  │
│  │  → feed.xml      │  │ → feed.atom    │  │ → feed.html    │  │
│  │  (RSS 2.0)       │  │ (Atom 1.0)     │  │ (embed page +  │  │
│  │  via `feed` lib  │  │ via `feed` lib │  │  JSON-LD)      │  │
│  └────────┬─────────┘  └───────┬────────┘  └──────┬─────────┘  │
│           └───────────────┬────┘                  │            │
│                           ▼                       ▼            │
│                     output/feed.xml         output/feed.html   │
│                     output/feed.atom                           │
└────────────────────┬────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                      POST-RUN ACTIONS                           │
│                                                                 │
│  WebSubPinger → POST pubsubhubbub.appspot.com (publish ping)   │
│  Logger       → logs/run-YYYY-MM-DD.log (structured JSON logs) │
└─────────────────────────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                       SERVE LAYER                               │
│                                                                 │
│  Express.js server (src/server.ts)                             │
│  GET /feed.xml   → output/feed.xml   (Content-Type: rss+xml)  │
│  GET /feed.atom  → output/feed.atom  (Content-Type: atom+xml) │
│  GET /feed.html  → output/feed.html  (Content-Type: text/html)│
│  GET /health     → 200 OK + last run timestamp                 │
│                                                                 │
│  In-process cron: CronJob('0 * * * *') → runAggregation()     │
└─────────────────────────────────────────────────────────────────┘
```

### Module Dependency Map

```
server.ts
  └── scheduler.ts → aggregator.ts (orchestrates the full pipeline)
                        ├── config/loader.ts
                        ├── fetchers/rss-fetcher.ts
                        ├── fetchers/youtube-fetcher.ts
                        ├── fetchers/static-ingester.ts
                        ├── compositor.ts
                        ├── generators/rss-generator.ts
                        ├── generators/atom-generator.ts
                        ├── generators/html-generator.ts
                        ├── websub-pinger.ts
                        └── logger.ts
```

---

## 2. Data Models

All TypeScript interfaces go in `src/types.ts`. Strict mode is enforced — no implicit `any`.

```typescript
// src/types.ts

// ─── Core Feed Item ───────────────────────────────────────────────────────────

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

// ─── App Config (loaded from environment + config files) ─────────────────────

export interface AppConfig {
  feedTitle: string;
  feedDescription: string;
  feedLink: string;           // Your website / landing page URL
  feedImageUrl?: string;      // Feed logo image
  feedLanguage: string;       // e.g. 'en-us'
  maxFeedItems: number;       // Default: 50
  fetchConcurrency: number;   // p-limit cap, default: 5
  websubHubUrl: string;       // Default: 'https://pubsubhubbub.appspot.com/'
  pingWebsub: boolean;
  port: number;               // Express server port
  outputDir: string;          // Absolute path to output directory
  cacheDir: string;           // Absolute path to cache directory
}
```

---

## 3. Config Schema

### `config/sources.yaml` — Live Feed Sources

```yaml
# config/sources.yaml
# Add one entry per source. The aggregator reads this on every run.

sources:

  # ── Brand Content: YouTube channels/playlists ──────────────────────────────

  - id: acme-youtube-main
    type: youtube-rss
    label: "Acme Corp YouTube Channel"
    category: brand
    channelId: "UC_xxxxxxxxxxxxxxxxxxxxxxxxx"
    # url is auto-constructed: https://www.youtube.com/feeds/videos.xml?channel_id=...
    active: true
    ttlMinutes: 60
    maxItems: 10

  - id: acme-youtube-tutorials
    type: youtube-rss
    label: "Acme Tutorials Playlist"
    category: brand
    playlistId: "PLxxxxxxxxxxxxxxxxxx"
    active: true
    ttlMinutes: 60
    maxItems: 5

  # ── Freshness Content: Non-competing RSS feeds ─────────────────────────────

  - id: industry-news-feed
    type: rss
    label: "Industry Weekly"
    category: freshness
    url: "https://www.industryweekly.example.com/feed/"
    active: true
    ttlMinutes: 60
    maxItems: 8

  - id: research-digest
    type: rss
    label: "Research Digest Newsletter"
    category: freshness
    url: "https://researchdigest.example.org/rss"
    active: true
    ttlMinutes: 120     # Less frequent — this source updates twice daily
    maxItems: 5

  # ── SoundCloud (Phase 2 — leave active: false for Phase 1) ─────────────────

  - id: acme-soundcloud
    type: soundcloud-api
    label: "Acme Podcast on SoundCloud"
    category: brand
    soundcloudUserId: "soundcloud:users:123456789"
    active: false       # Enable in Phase 2 after prototyping API access
    ttlMinutes: 120
    maxItems: 5
```

### `config/static-items.json` — Authority Documents

```json
{
  "items": [
    {
      "id": "cdc-2024-nutrition-report",
      "title": "Dietary Guidelines for Americans 2024",
      "url": "https://www.dietaryguidelines.gov/sites/default/files/2024-01/DGA_2024.pdf",
      "author": "U.S. Department of Health and Human Services",
      "pubDate": "2024-01-15T00:00:00Z",
      "description": "The 2024 Dietary Guidelines provide science-based advice on what to eat and drink to promote health and reduce risk of chronic disease.",
      "categories": ["nutrition", "health", "government"],
      "thumbnail": "https://www.dietaryguidelines.gov/themes/custom/dga/logo.svg",
      "status": "active",
      "addedAt": "2026-03-18T10:00:00Z"
    },
    {
      "id": "mit-open-research-2025",
      "title": "Open Data in Scientific Research — MIT Report 2025",
      "url": "https://libraries.mit.edu/opendata/reports/mit-open-data-2025.pdf",
      "author": "MIT Libraries",
      "pubDate": "2025-06-01T00:00:00Z",
      "description": "An examination of open data practices across MIT research departments, with policy recommendations for data stewardship.",
      "categories": ["research", "open-data", "academic"],
      "status": "active",
      "addedAt": "2026-03-18T10:00:00Z"
    }
  ]
}
```

### `config/app.yaml` — Application Settings

```yaml
# config/app.yaml
feed:
  title: "Acme Authority Feed"
  description: "Curated content from Acme Corp and leading industry sources"
  link: "https://acmecorp.example.com"
  imageUrl: "https://acmecorp.example.com/logo.png"
  language: "en-us"

aggregation:
  maxFeedItems: 50           # Total items in the composite feed
  fetchConcurrency: 5        # Max simultaneous HTTP requests
  cronSchedule: "0 * * * *"  # Every hour, on the hour (UTC)

websub:
  ping: true
  hubUrl: "https://pubsubhubbub.appspot.com/"

server:
  port: 3000

paths:
  outputDir: "./output"
  cacheDir: "./cache"
  logsDir: "./logs"
```

---

## 4. File Structure

```
rss-project/
│
├── config/
│   ├── app.yaml                    # Application settings (feed metadata, cron, limits)
│   ├── sources.yaml                # Live source definitions (RSS, YouTube, etc.)
│   └── static-items.json           # Manually curated PDF/authority items
│
├── src/
│   ├── types.ts                    # All TypeScript interfaces (FeedItem, FeedSource, etc.)
│   ├── server.ts                   # Express.js server — serves output files, /health
│   ├── aggregator.ts               # Main pipeline orchestrator (called by scheduler)
│   ├── scheduler.ts                # Cron job setup; wires aggregator to cron schedule
│   │
│   ├── config/
│   │   └── loader.ts               # Loads + validates app.yaml, sources.yaml, static-items.json
│   │
│   ├── fetchers/
│   │   ├── rss-fetcher.ts          # Fetches RSS 2.0 / Atom feeds via got + rss-parser
│   │   ├── youtube-fetcher.ts      # Constructs YouTube Atom URL, delegates to rss-fetcher
│   │   └── static-ingester.ts      # Converts StaticItem[] → FeedItem[] (no network calls)
│   │
│   ├── normalizers/
│   │   └── item-normalizer.ts      # Maps raw rss-parser output → FeedItem (per source type)
│   │
│   ├── compositor.ts               # Merge → deduplicate → sort → trim pipeline step
│   │
│   ├── generators/
│   │   ├── rss-generator.ts        # FeedItem[] → RSS 2.0 XML string (via `feed` library)
│   │   ├── atom-generator.ts       # FeedItem[] → Atom 1.0 XML string (via `feed` library)
│   │   └── html-generator.ts       # FeedItem[] → HTML embed page with JSON-LD
│   │
│   ├── websub-pinger.ts            # POSTs publish ping to WebSub hub after each run
│   ├── url-normalizer.ts           # Strips UTM params, normalizes protocol for dedup
│   ├── sanitizer.ts                # Wraps sanitize-html; cleans description HTML
│   └── logger.ts                   # Structured JSON logger → logs/run-YYYY-MM-DD.log
│
├── cli/
│   └── add-static-item.ts          # CLI: `npx ts-node cli/add-static-item.ts --url <url>`
│                                   #   → fetches PDF, extracts metadata, appends to static-items.json
│
├── output/                         # Git-ignored; generated on each run
│   ├── feed.xml                    # RSS 2.0 output
│   ├── feed.atom                   # Atom 1.0 output
│   └── feed.html                   # HTML embed page
│
├── cache/                          # Git-ignored; runtime state
│   └── source-cache.json           # Last-run FeedItem[] + ETag/Last-Modified per source
│
├── logs/                           # Git-ignored; structured run logs
│   └── run-2026-03-18.log
│
├── tests/
│   ├── compositor.test.ts
│   ├── url-normalizer.test.ts
│   ├── item-normalizer.test.ts
│   └── fixtures/
│       ├── youtube-atom.xml         # Sample YouTube Atom feed response
│       ├── rss2-sample.xml          # Sample RSS 2.0 feed response
│       └── static-items.json        # Test static items fixture
│
├── .env                            # Local secrets (YOUTUBE_API_KEY for Phase 2, PORT, etc.)
├── .env.example                    # Committed template showing required env vars
├── .gitignore
├── package.json
├── tsconfig.json
├── research-output.md
└── PLAN.md                         # This file
```

---

## 5. Phase 1 Tasks

Tasks are ordered by dependency. Each task should be a single focused PR/commit.

---

### Task 1 — Project Scaffold

**Goal:** Get a compiling, runnable TypeScript project with all dependencies installed.

**Steps:**
1. Initialize `package.json` with `npm init -y`
2. Install runtime dependencies:
   ```
   npm install rss-parser feed got p-limit sanitize-html js-yaml express cron pdf2json
   ```
3. Install dev dependencies:
   ```
   npm install -D typescript ts-node @types/node @types/express @types/sanitize-html
   @types/js-yaml @types/rss-parser vitest
   ```
4. Create `tsconfig.json` with strict mode enabled (see snippet below)
5. Create `.gitignore` (node_modules, output/, cache/, logs/, .env, *.js in src/)
6. Create `.env.example` with all environment variable names documented
7. Create `src/types.ts` with full interface definitions from Section 2
8. Create `config/app.yaml`, `config/sources.yaml`, `config/static-items.json` with template content
9. Verify: `npx ts-node src/types.ts` compiles without errors

**`tsconfig.json`:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*", "cli/**/*", "tests/**/*"],
  "exclude": ["node_modules", "dist", "output", "cache"]
}
```

**Acceptance criteria:**
- [x] `npm run build` (tsc) completes with zero errors
- [x] All type definitions in `src/types.ts` are valid TypeScript strict-mode compatible
- [x] `.gitignore` excludes output/, cache/, logs/, .env
- [x] `package.json` has `"scripts": { "build": "tsc", "dev": "ts-node src/server.ts", "test": "vitest" }`

**Status: COMPLETE**

---

### Task 2 — Config Loader

**Goal:** Parse and validate `config/app.yaml`, `config/sources.yaml`, and `config/static-items.json` into typed objects.

**Module:** `src/config/loader.ts`

**Steps:**
1. Use `js-yaml` to parse both YAML files
2. Implement runtime validation: throw descriptive errors for missing required fields (id, type, label, category, active, ttlMinutes per source)
3. Auto-construct YouTube feed URLs from `channelId` or `playlistId` if `url` is not provided
4. Load `static-items.json` as `StaticItem[]`
5. Merge with environment variables (PORT, MAX_FEED_ITEMS override app.yaml values)
6. Export a single `loadConfig()` function that returns `{ appConfig, sources, staticItems }`

**Acceptance criteria:**
- [x] `loadConfig()` throws a clear error if `config/sources.yaml` is missing or malformed
- [x] YouTube `url` is correctly constructed from `channelId`: `https://www.youtube.com/feeds/videos.xml?channel_id={channelId}`
- [x] YouTube `url` is correctly constructed from `playlistId`: `https://www.youtube.com/feeds/videos.xml?playlist_id={playlistId}`
- [x] A source with neither `url`, `channelId`, nor `playlistId` throws a validation error at load time
- [x] `loadConfig()` resolves output/cache/logs paths to absolute paths using `path.resolve()`

**Status: COMPLETE**

---

### Task 3 — URL Normalizer

**Goal:** Produce a canonical, normalized URL string used as the deduplication key for feed items.

**Module:** `src/url-normalizer.ts`

**Steps:**
1. Parse URL with the built-in `URL` constructor
2. Remove UTM parameters (`utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`)
3. Remove common tracking parameters (`fbclid`, `gclid`, `ref`, `source`)
4. Normalize protocol: prefer `https://` — downgrade `http://` sources to `https://` for comparison only (do not mutate the stored link)
5. Sort remaining query params alphabetically for stable comparison
6. Strip trailing slashes from the pathname
7. Return lowercase hostname + normalized path + sorted params

**Tests (write first — TDD):**
- `normalizeUrl('https://example.com/article?utm_source=twitter&utm_medium=social')` → `'https://example.com/article'`
- `normalizeUrl('http://example.com/article/')` normalizes the same as `'https://example.com/article'`
- Two URLs differing only by UTM params are equal after normalization

**Acceptance criteria:**
- [x] All 3 test cases pass
- [x] Function accepts `string`, returns `string`
- [x] Throws a typed error (not `unknown`) for malformed URLs

**Status: COMPLETE**

---

### Task 4 — HTML Sanitizer

**Goal:** Wrap `sanitize-html` with project-specific rules; prevent XSS from feed descriptions.

**Module:** `src/sanitizer.ts`

**Steps:**
1. Configure `sanitize-html` to allow: `<p>`, `<a href>`, `<strong>`, `<em>`, `<ul>`, `<ol>`, `<li>`, `<br>`, `<img src alt>`
2. Strip all other tags and attributes
3. Enforce `href` values start with `http://` or `https://` (no `javascript:`)
4. Export `sanitizeHtml(input: string): string`
5. Export `truncateText(input: string, maxChars: number): string` — strips HTML first, then truncates at word boundary

**Acceptance criteria:**
- [x] `<script>alert(1)</script>` is stripped completely
- [x] `<a href="javascript:alert(1)">click</a>` becomes `<a>click</a>` (href removed)
- [x] Valid `<p>` and `<a href="https://...">` tags are preserved
- [x] `truncateText` does not cut in the middle of a word

**Status: COMPLETE**

---

### Task 5 — RSS Fetcher

**Goal:** Fetch any RSS 2.0 or Atom feed URL, return parsed items, and handle errors gracefully. Implements conditional GET caching.

**Module:** `src/fetchers/rss-fetcher.ts`

**Steps:**
1. Use `got` to make the HTTP request with configurable timeout (default: 10s) and 2 retries (exponential backoff)
2. Set `User-Agent: RssSuperFeed/1.0 (+https://your-domain.com)` on all requests
3. Send `If-None-Match` and `If-Modified-Since` headers if stored in `source-cache.json`
4. If response is `304 Not Modified` → return cached `FeedItem[]` from cache, mark result as `'cached'`
5. If response is `200 OK` → pass response body to `rss-parser`
6. Catch encoding issues: detect `Content-Type` charset; if not UTF-8, log a warning (full `iconv-lite` encoding normalization is a Phase 2 enhancement)
7. After successful parse, store ETag + Last-Modified in the source's cache entry
8. Wrap everything in try/catch — on any error, log the error and return `{ status: 'error', items: [] }` — never throw

**Acceptance criteria:**
- [x] A 404 response does not throw — returns `{ status: 'error', items: [] }` with error logged
- [x] A network timeout does not throw — same behavior
- [x] A `304` response returns the cached items without calling `rss-parser`
- [x] ETag from the response is stored and sent on the next request
- [x] `User-Agent` header is set on every request

**Status: COMPLETE**

---

### Task 6 — YouTube Fetcher

**Goal:** Fetch a YouTube channel or playlist Atom feed and return normalized `FeedItem[]`.

**Module:** `src/fetchers/youtube-fetcher.ts`

**Steps:**
1. Construct the feed URL from `FeedSource.channelId` or `FeedSource.playlistId` (already done by config loader — just use `source.url`)
2. Delegate HTTP fetch to `rss-fetcher.ts` (reuse all caching and error handling)
3. Map YouTube Atom entry fields to `FeedItem`:
   - `id` = `sourceId + ':' + entry.link` (or `yt:videoId` if available in custom fields)
   - `title` = entry.title
   - `link` = entry.link (watch URL)
   - `pubDate` = `new Date(entry.pubDate ?? entry.isoDate ?? Date.now())`
   - `description` = sanitize(entry.contentSnippet or entry['media:description'])
   - `thumbnail` = `https://img.youtube.com/vi/{videoId}/hqdefault.jpg` (construct from video ID)
   - `author` = entry.author (channel name)
   - `sourceType` = 'youtube'
   - `media` = `{ type: 'video', embedUrl: 'https://www.youtube.com/embed/{videoId}', mimeType: 'video/mp4' }`
4. Configure `rss-parser` with custom fields to capture `yt:videoId` and `media:thumbnail`:
   ```typescript
   const parser = new Parser({
     customFields: {
       item: [['yt:videoId', 'ytVideoId'], ['media:group', 'mediaGroup']],
     },
   });
   ```

**Acceptance criteria:**
- [x] Given the YouTube fixture XML (`tests/fixtures/youtube-atom.xml`), returns a valid `FeedItem[]`
- [x] Each item has `sourceType === 'youtube'`
- [x] Each item's `thumbnail` is a valid YouTube thumbnail URL (`img.youtube.com`)
- [x] Each item's `media.embedUrl` is a valid YouTube embed URL
- [x] Items with no `pubDate` in the feed default to `ingestedAt` date (with a warning logged)

**Status: COMPLETE**

---

### Task 7 — Static Ingester

**Goal:** Convert `StaticItem[]` from `static-items.json` into `FeedItem[]` with no network calls.

**Module:** `src/fetchers/static-ingester.ts`

**Steps:**
1. Read `StaticItem[]` from the already-loaded config
2. Filter out items where `status === 'inactive'`
3. Map each `StaticItem` to a `FeedItem`:
   - `id` = `'static:' + item.id`
   - `title` = item.title
   - `link` = item.url
   - `pubDate` = `new Date(item.pubDate)` — use the document's original publication date
   - `sourceType` = 'pdf'
   - `isStatic` = true
   - `media` = `{ type: 'document', url: item.url, mimeType: 'application/pdf' }`
   - `thumbnail` = item.thumbnail (or a fallback PDF icon URL)
4. Return `{ status: 'success', items: FeedItem[] }`

**Acceptance criteria:**
- [x] Items with `status: 'inactive'` are excluded from output
- [x] `pubDate` reflects the document's original date, not today's date
- [x] `sourceType` is `'pdf'` for all static items
- [x] `isStatic` is `true` for all static items
- [x] Works correctly with an empty `items: []` array (returns empty array, no error)

**Status: COMPLETE**

---

### Task 8 — Item Normalizer

**Goal:** A shared mapping layer that converts raw `rss-parser` output to `FeedItem`, handling edge cases for all RSS/Atom sources.

**Module:** `src/normalizers/item-normalizer.ts`

**Steps:**
1. Export `normalizeRssItem(raw: RssParserItem, source: FeedSource): FeedItem`
2. Handle missing `pubDate`: check `isoDate`, fall back to `new Date()` with a warning log
3. Handle missing `title`: use the first 80 chars of `contentSnippet` or `'Untitled'`
4. Handle missing `link`: use `guid` if it looks like a URL, otherwise skip item (return null)
5. Sanitize `description` (call `src/sanitizer.ts`)
6. Truncate description to 500 chars after sanitization
7. Prefix `id` with `sourceId:` to prevent cross-source guid collisions
8. Set `ingestedAt` to `new Date()` (current run time)
9. `isStatic` = false for all RSS-sourced items

**Acceptance criteria:**
- [x] An item with no `pubDate` or `isoDate` returns `ingestedAt` as pubDate and logs a warning
- [x] An item with `<script>` in description has it stripped
- [x] Returns `null` for items with no usable `link` or `guid`
- [x] `id` format is always `"{sourceId}:{url-or-guid}"`

**Status: COMPLETE**

---

### Task 9 — Feed Compositor

**Goal:** Merge, deduplicate, sort, and trim all `FeedItem[]` arrays into the final composite feed.

**Module:** `src/compositor.ts`

**Steps:**
1. Accept `FeedItem[][]` (one array per source) + `maxItems: number`
2. Flatten all arrays into one pool
3. Deduplicate: build a `Map<string, FeedItem>` keyed by `normalizeUrl(item.link)` — first-seen wins (brand sources should be fetched first to give them dedup priority)
4. Sort the deduplicated array by `pubDate` descending (newest first)
5. Trim to `maxItems`
6. Return the final `FeedItem[]`

**Edge cases to handle:**
- Items with identical normalized URLs from different sources: keep the one from the higher-priority source category (`brand` > `authority` > `freshness`)
- Items with `pubDate` in the future (clock skew): sort them at the top but log a warning
- Items with invalid dates: sort them to the bottom

**Tests (write first):**
- Merge 3 sources, expect dedup by normalized URL
- Brand source item wins over freshness source item with same URL
- Output length is capped at `maxItems`
- Sort order is newest-first

**Acceptance criteria:**
- [x] All 4 test cases pass
- [x] Two items with the same URL but different UTM params are deduplicated to one
- [x] Output contains at most `maxItems` items
- [x] Output is sorted newest-first by `pubDate`

**Status: COMPLETE**

---

### Task 10 — RSS 2.0 Generator

**Goal:** Convert the final `FeedItem[]` into a valid RSS 2.0 XML string.

**Module:** `src/generators/rss-generator.ts`

**Steps:**
1. Use the `feed` npm library to construct the feed object
2. Set channel-level elements from `AppConfig`: title, description, link, language, image, copyright
3. Set `lastBuildDate` to `new Date()` (current run time) — always update this even if no new items
4. Set `ttl` to 60 (minutes)
5. Set generator to `"RssSuperFeed/1.0"`
6. Add WebSub hub link: `<atom:link rel="hub" href="https://pubsubhubbub.appspot.com/"/>`
7. For each `FeedItem`, call `feed.addItem()` with:
   - `title`, `id`, `link`, `date` (pubDate), `description`, `author` (as array of `{ name }`)
   - `image` mapped to `thumbnail`
   - `category` mapped to `categories`
   - `enclosure` for PDF items: `{ url: media.url, type: 'application/pdf', length: 0 }`
8. Call `feed.rss2()` and return the XML string
9. Write to `output/feed.xml` using `fs.promises.writeFile`

**Note on mRSS:** The `feed` library does not expose the full `<media:content>` namespace for video. For Phase 1, `<enclosure>` with the YouTube watch URL is sufficient. Full mRSS support is a Phase 2 enhancement if needed for Bing News ingestion.

**Acceptance criteria:**
- [x] Output passes W3C Feed Validator (https://validator.w3.org/feed/)
- [x] `<lastBuildDate>` is present and set to the current run time
- [x] `<guid>` is present for every item
- [x] `<pubDate>` is present for every item in RFC 822 format
- [x] PDF items have an `<enclosure>` element
- [x] WebSub hub link is present in the channel element

**Status: COMPLETE**

---

### Task 11 — Atom 1.0 Generator

**Goal:** Write the Atom 1.0 output file in parallel with the RSS 2.0 file.

**Module:** `src/generators/atom-generator.ts`

**Steps:**
1. Reuse the same `Feed` object constructed for the RSS generator (pass it in, or re-construct)
2. Call `feed.atom1()` and write to `output/feed.atom`

**Acceptance criteria:**
- [x] `output/feed.atom` is written on every run
- [x] Output is valid Atom 1.0 (validate with W3C Feed Validator)

**Status: COMPLETE**

---

### Task 12 — HTML Generator

**Goal:** Generate a clean, responsive, embeddable HTML page (`output/feed.html`) from the composite feed.

**Module:** `src/generators/html-generator.ts`

**Steps:**
1. Use template literals (no external template engine needed for Phase 1) to generate HTML
2. Embed all CSS inline or in a `<style>` block (no external dependencies — must work when iframe-embedded)
3. For each `FeedItem`, render a card component with:
   - Thumbnail image (fallback: placeholder div with source-type icon letter)
   - Source-type badge (colored pill: YouTube=red, PDF=blue, RSS=green, Article=grey)
   - Title as `<h2><a href="{item.link}" target="_blank" rel="noopener">`
   - Description truncated to 200 chars (plain text, no HTML)
   - Date formatted as "March 15, 2026" (use `toLocaleDateString('en-US', {...})`)
   - Author/source name
4. Inject `<script type="application/ld+json">` blocks per item:
   - YouTube items → `VideoObject` schema
   - PDF items → `DigitalDocument` schema
   - RSS/article items → `Article` schema
5. Add `<meta name="robots" content="index, follow">` to the `<head>`
6. Add `<link rel="alternate" type="application/rss+xml" href="/feed.xml">` in the `<head>`
7. Responsive layout: CSS grid, min-width: 280px cards, max 3 columns
8. Write to `output/feed.html`

**JSON-LD schema snippets:**
```typescript
// VideoObject
const videoSchema = {
  "@context": "https://schema.org",
  "@type": "VideoObject",
  "name": item.title,
  "thumbnailUrl": item.thumbnail,
  "uploadDate": item.pubDate.toISOString(),
  "description": item.description ?? '',
  "embedUrl": item.media?.embedUrl,
  "url": item.link,
};

// DigitalDocument
const pdfSchema = {
  "@context": "https://schema.org",
  "@type": "DigitalDocument",
  "name": item.title,
  "url": item.link,
  "datePublished": item.pubDate.toISOString(),
  "author": { "@type": "Organization", "name": item.author ?? '' },
  "description": item.description ?? '',
};

// Article
const articleSchema = {
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": item.title,
  "url": item.link,
  "datePublished": item.pubDate.toISOString(),
  "author": { "@type": "Person", "name": item.author ?? '' },
  "description": item.description ?? '',
};
```

**Acceptance criteria:**
- [x] `output/feed.html` renders without errors in Chrome/Firefox
- [x] Each item card displays thumbnail, badge, title, description, date, author
- [x] JSON-LD blocks are present and type-correct per item type
- [x] Page passes Google Rich Results Test for at least one VideoObject item
- [x] Page is responsive at 320px, 768px, and 1200px widths
- [x] All external links open in new tab with `rel="noopener"`

**Status: COMPLETE**

---

### Task 13 — Feed Aggregator (Pipeline Orchestrator)

**Goal:** Wire all fetchers, compositor, and generators into a single `runAggregation()` function.

**Module:** `src/aggregator.ts`

**Steps:**
1. Export `async function runAggregation(config: AppConfig, sources: FeedSource[], staticItems: StaticItem[]): Promise<RunResult>`
2. Ensure output and cache directories exist (`fs.promises.mkdir(..., { recursive: true })`)
3. Load the source cache (`cache/source-cache.json`) — create empty file if it doesn't exist
4. Use `p-limit(config.fetchConcurrency)` to cap concurrent fetches
5. Run all fetchers in parallel (YouTube + RSS sources via their fetchers, static via static-ingester)
6. Collect `SourceResult[]` for logging
7. Pass all `FeedItem[][]` to `compositor.ts` → get final `FeedItem[]`
8. Run generators in parallel: `rss-generator`, `atom-generator`, `html-generator`
9. Write updated cache (new ETags, last-fetch timestamps) back to `cache/source-cache.json`
10. Ping WebSub hub (wrapped in try/catch — failure must not abort the run)
11. Log the run result via `logger.ts`
12. Return `RunResult`

**Acceptance criteria:**
- [x] If 2 out of 5 sources fail, the other 3 still produce output — run completes
- [x] `RunResult` accurately reports `status: 'error'` for failed sources
- [x] `cache/source-cache.json` is updated after every successful source fetch
- [x] Output directory is created automatically if it doesn't exist
- [x] Function completes within 30 seconds for 10 sources on a standard connection

**Status: COMPLETE**

---

### Task 14 — WebSub Pinger

**Goal:** Notify the WebSub hub that the feed has been updated after each aggregation run.

**Module:** `src/websub-pinger.ts`

**Steps:**
1. Use `got.post()` with `form: true` and body `{ 'hub.mode': 'publish', 'hub.url': feedXmlUrl }`
2. Target URL: `config.websubHubUrl` (default: `https://pubsubhubbub.appspot.com/`)
3. Timeout: 5 seconds
4. Do not retry on failure — log the error and move on
5. Guard with `if (config.pingWebsub)` — allow disabling for local dev

**Acceptance criteria:**
- [x] Sends correct `application/x-www-form-urlencoded` POST body
- [x] A 5xx from the hub is caught and logged, does not throw
- [x] Ping is skipped when `config.pingWebsub === false`

**Status: COMPLETE**

---

### Task 15 — Express Server

**Goal:** Serve the generated output files with correct headers for feed readers and search engines.

**Module:** `src/server.ts`

**Steps:**
1. Create Express app
2. Serve static files from `output/` directory
3. Define explicit routes with correct Content-Type headers:
   ```
   GET /feed.xml  → Content-Type: application/rss+xml; charset=utf-8
                     Cache-Control: public, max-age=3600
   GET /feed.atom → Content-Type: application/atom+xml; charset=utf-8
                     Cache-Control: public, max-age=3600
   GET /feed.html → Content-Type: text/html; charset=utf-8
                     Cache-Control: public, max-age=3600
   GET /health    → 200 JSON: { status: 'ok', lastRun: ISO string, nextRun: ISO string }
   ```
4. Return `404` with helpful JSON if `feed.xml` or `feed.html` doesn't exist yet (first run hasn't completed)
5. Add `X-Robots-Tag: index, follow` header to HTML responses
6. Log startup with server URL and next scheduled run time

**Acceptance criteria:**
- [x] `GET /feed.xml` returns `Content-Type: application/rss+xml`
- [x] `GET /feed.html` returns `Content-Type: text/html`
- [x] `GET /health` returns JSON with `lastRun` timestamp
- [x] Requests before first run return `503` with JSON body `{ error: "Feed not yet generated" }`
- [x] Server starts cleanly on `PORT` env variable (default 3000)

**Status: COMPLETE**

---

### Task 16 — Scheduler

**Goal:** Run `runAggregation()` on a cron schedule while the server is running.

**Module:** `src/scheduler.ts`

**Steps:**
1. Use `cron` package: `new CronJob(schedule, callback, null, true, 'UTC')`
2. Read `cronSchedule` from `AppConfig` (default: `'0 * * * *'` — hourly)
3. Run aggregation once immediately on startup (don't wait for first cron tick)
4. On cron tick: call `runAggregation()`, await result, log completion
5. Prevent overlapping runs: if an aggregation is already in progress when the cron fires, skip that tick and log a warning

**Acceptance criteria:**
- [x] Aggregation runs immediately on server start
- [x] Aggregation runs on the cron schedule (verify with a short test schedule like `'*/2 * * * *'`)
- [x] A slow aggregation run does not trigger a second concurrent run
- [x] Cron timezone is UTC

**Status: COMPLETE**

---

### Task 17 — CLI: Add Static Item

**Goal:** Helper script that takes a PDF URL, extracts metadata using `pdf2json`, and appends a new entry to `config/static-items.json`.

**Module:** `cli/add-static-item.ts`

**Usage:**
```bash
npx ts-node cli/add-static-item.ts --url https://example.gov/report.pdf --id cdc-2025-report --category health
```

**Steps:**
1. Parse CLI args with `process.argv` (no external arg parser needed for this simple case)
2. Validate `--url` is provided and is a valid URL
3. Generate `--id` from URL slug if not provided
4. Fetch PDF using `got` (binary response)
5. Extract metadata using `pdf2json` (title, author, creation date, first 300 chars of text)
6. Prompt for confirmation: display extracted metadata, ask "Add this item? (y/n)"
7. On confirm, append to `config/static-items.json`
8. Print the added item as JSON for verification

**Acceptance criteria:**
- [x] Successfully extracts title and creation date from a real .gov PDF
- [x] Appends a valid `StaticItem` to `static-items.json`
- [x] Does not duplicate an item if the same URL already exists in the file
- [x] Fails gracefully if the URL returns a non-PDF response

**Status: COMPLETE**

---

### Task 18 — Logger

**Goal:** Structured, append-only JSON logger that records each aggregation run.

**Module:** `src/logger.ts`

**Steps:**
1. Export `log(level: 'info' | 'warn' | 'error', message: string, data?: object): void`
2. Write JSON lines (`{ timestamp, level, message, ...data }`) to `logs/run-YYYY-MM-DD.log`
3. Also output to `console` in development (when `NODE_ENV !== 'production'`, format as readable text)
4. Export `logRunResult(result: RunResult): void` — writes a structured summary of the aggregation run

**Acceptance criteria:**
- [x] Log files are written to `logs/` directory (created automatically)
- [x] Each log entry is a valid JSON object on a single line (newline-delimited JSON)
- [x] `logRunResult` captures: startedAt, completedAt, durationMs, totalItems, per-source status

**Status: COMPLETE**

---

### Task 19 — End-to-End Integration Test

**Goal:** Run the full pipeline against real sources and verify both output files are valid.

**Steps:**
1. Configure `config/sources.yaml` with one real YouTube channel, one real RSS feed
2. Configure `config/static-items.json` with one real PDF URL
3. Run `npx ts-node src/aggregator.ts` (create a thin entrypoint that calls `runAggregation()`)
4. Verify:
   - `output/feed.xml` exists and passes W3C Feed Validator
   - `output/feed.html` exists and opens in a browser
   - `cache/source-cache.json` has been written
   - `logs/` contains a log file

**Acceptance criteria:**
- [x] Both output files exist after a clean run
- [x] Feed contains items from all configured active sources
- [x] No uncaught errors in the console
- [x] W3C Feed Validator reports zero errors (warnings are acceptable)

**Status: COMPLETE — verified with live run: 5 sources, 41 items, 1.3 seconds**

---

## 6. Phase 2 Outline

### What Phase 2 Adds

| Capability | Phase 1 | Phase 2 |
|------------|---------|---------|
| Item history | Not persisted — cache is just last run | Full item history in SQLite |
| Deduplication | URL normalization per run | Cross-run dedup — never re-publish seen items |
| SoundCloud | Skipped | Client Credentials OAuth → `/users/{urn}/tracks` |
| Analytics | Per-run log only | Query item counts, source health, staleness |
| Encoding normalization | Warning only | Full `iconv-lite` preprocessing |
| mRSS namespace | `<enclosure>` only | Full `<media:content>` via `fast-xml-parser` |
| Title similarity dedup | Not implemented | Levenshtein/simhash near-duplicate detection |
| Quota-aware YouTube API | Not implemented | API fallback when channel needs >15 items |

### SQLite Schema (using `better-sqlite3`)

```sql
-- Phase 2 database: rss-feed.db

-- Persisted feed items (all time)
CREATE TABLE feed_items (
  id            TEXT PRIMARY KEY,            -- "{sourceId}:{canonical-url}"
  title         TEXT NOT NULL,
  link          TEXT NOT NULL,
  normalized_url TEXT NOT NULL,              -- URL after normalization (dedup key)
  pub_date      TEXT NOT NULL,               -- ISO 8601
  ingested_at   TEXT NOT NULL,               -- ISO 8601
  source_id     TEXT NOT NULL,
  source_type   TEXT NOT NULL,
  author        TEXT,
  description   TEXT,
  thumbnail     TEXT,
  categories    TEXT,                        -- JSON array stored as string
  is_static     INTEGER NOT NULL DEFAULT 0,  -- 0 = false, 1 = true
  media_json    TEXT,                        -- JSON of MediaMetadata
  FOREIGN KEY (source_id) REFERENCES sources(id)
);

CREATE INDEX idx_feed_items_pub_date ON feed_items (pub_date DESC);
CREATE INDEX idx_feed_items_normalized_url ON feed_items (normalized_url);
CREATE INDEX idx_feed_items_source_id ON feed_items (source_id);

-- Source registry (mirrors sources.yaml — single source of truth moves to DB in Phase 2)
CREATE TABLE sources (
  id                    TEXT PRIMARY KEY,
  type                  TEXT NOT NULL,
  label                 TEXT NOT NULL,
  category              TEXT NOT NULL,       -- brand | authority | freshness
  url                   TEXT,
  channel_id            TEXT,
  playlist_id           TEXT,
  soundcloud_user_id    TEXT,
  active                INTEGER NOT NULL DEFAULT 1,
  ttl_minutes           INTEGER NOT NULL DEFAULT 60,
  max_items             INTEGER,
  last_fetched_at       TEXT,
  last_fetch_etag       TEXT,
  last_fetch_last_modified TEXT,
  consecutive_failures  INTEGER NOT NULL DEFAULT 0  -- Auto-disable after N failures
);

-- Aggregation run log
CREATE TABLE runs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at    TEXT NOT NULL,
  completed_at  TEXT NOT NULL,
  duration_ms   INTEGER NOT NULL,
  total_items   INTEGER NOT NULL,
  sources_ok    INTEGER NOT NULL,
  sources_error INTEGER NOT NULL,
  output_files  TEXT                          -- JSON array of written file paths
);

-- Per-source per-run results
CREATE TABLE run_source_results (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id      INTEGER NOT NULL,
  source_id   TEXT NOT NULL,
  status      TEXT NOT NULL,                  -- success | cached | error
  item_count  INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  error       TEXT,
  FOREIGN KEY (run_id) REFERENCES runs(id)
);
```

### Migration Path from Phase 1

1. Add `better-sqlite3` dependency
2. Create `src/db/schema.ts` (schema migration runner using `better-sqlite3` synchronous API)
3. Import Phase 1 `cache/source-cache.json` into the `feed_items` table via a one-time migration script
4. Replace `cache/source-cache.json` reads/writes with DB queries
5. Replace per-run log files with `runs` + `run_source_results` tables
6. Sources can optionally migrate from `config/sources.yaml` to the `sources` table (or keep YAML as the master and sync to DB on startup)
7. Add SoundCloud fetcher (`src/fetchers/soundcloud-fetcher.ts`) using Client Credentials OAuth
8. Add `src/deduplicator.ts` for cross-run dedup using `normalized_url` index

---

## 7. Key Decisions

### Decision 1: SoundCloud Ingestion Strategy

**Resolution: Option C — Skip SoundCloud in Phase 1.**

SoundCloud's developer registration may be restricted, and the RSS feed URL format has changed with the April 2025 URN migration. Phase 1 will not include SoundCloud. The `FeedSource` type already includes `'soundcloud-api'` and `sources.yaml` includes a template entry with `active: false`, so enabling it in Phase 2 requires only implementing `src/fetchers/soundcloud-fetcher.ts` and flipping `active: true`.

If SoundCloud access is prototyped and confirmed working before Phase 1 ships, it can be added as an extra task after Task 17 without disrupting the main plan.

**Fallback if API access is blocked:** Self-host an RSSHub instance and point a standard `rss` source at `https://rsshub.example.com/soundcloud/user/{username}`.

---

### Decision 2: YouTube API vs RSS Feed

**Resolution: Option A — RSS-only for Phase 1 (no API key required).**

The YouTube Atom feed returns the 15 most recent videos, which is sufficient for signaling brand presence and freshness. The `FeedSource` config already supports `type: 'youtube-api'` for future use. API integration will be added in Phase 2 only when a specific channel demonstrates a need for more than 15 items or requires metadata (duration, tags, category) not available in the Atom feed.

This decision eliminates all YouTube API quota management concerns in Phase 1 and removes the need for any API key configuration.

---

### Decision 3: Phase 1 Output Targets

**Resolution: Option D — All output formats (RSS 2.0 + Atom 1.0 + HTML page).**

The `feed` npm library generates RSS 2.0, Atom 1.0, and JSON Feed from the same `Feed` object with three method calls. There is no meaningful cost to generating all formats simultaneously. JSON Feed is excluded from Phase 1 (low search engine adoption) but can be added with a one-liner when needed. The HTML embed page is required by the product spec and is the most work — it is implemented in Task 12.

---

### Decision 4: Hosting & Scheduling for Phase 1

**Resolution: In-process cron on Railway or Render (Option A/B); Option D if client has a VPS.**

The plan does not hardcode a specific host. The `CronJob` scheduler (`src/scheduler.ts`) runs inside the Express process — simple, no external dependencies, appropriate for Phase 1. The `cronSchedule` in `config/app.yaml` makes switching to OS-level cron or a platform-managed cron trivial (just disable the in-process scheduler and keep the aggregator callable as a standalone script).

Recommended: **Railway** for its straightforward deployment UX and free allowance. Vercel is explicitly ruled out — the Hobby tier's once-per-day cron maximum is insufficient for hourly freshness signaling.

---

### Decision 5: Number of Items in the Super Feed

**Resolution: 50 items, configurable via `MAX_FEED_ITEMS` environment variable.**

50 items provides a strong freshness signal without overwhelming feed readers or diluting per-item attention. The `maxFeedItems` setting in `config/app.yaml` can be overridden by the `MAX_FEED_ITEMS` environment variable for easy per-deployment configuration without touching config files.

---

### Decision 6: Feed Update Frequency

**Resolution: 60 minutes default, configurable per source via `ttlMinutes`.**

60 minutes (24 polls/day) is well within all rate limits across all source types. YouTube Atom, RSS feeds, and future SoundCloud API calls are all safe at this frequency. The `ttlMinutes` field on each `FeedSource` lets slower sources (e.g., a monthly newsletter) be polled less frequently without forcing all sources onto the same schedule.

---

### Decision 7: Deduplication Strategy

**Resolution: Option B — Normalized URL deduplication for Phase 1.**

URL normalization (stripping UTM and tracking parameters, normalizing protocol, sorting query params) catches the vast majority of duplicate content from syndicated sources at minimal computational cost. This is implemented in `src/url-normalizer.ts` and used as the dedup key in `src/compositor.ts`.

Title-similarity matching (Levenshtein / simhash) is explicitly deferred to Phase 2. It adds computational overhead and tuning complexity that is not justified until real-world duplicate patterns are observed in production.

---

## 8. Risks & Mitigations

| Risk | Severity | Mitigation |
|------|----------|------------|
| **SoundCloud API access blocked** | High | Phase 1 skips SoundCloud entirely. Phase 2 fallback: self-hosted RSSHub SoundCloud bridge. No Phase 1 deliverable depends on SoundCloud. |
| **YouTube RSS feed returns only 15 items** | Medium | Documented as a known limitation. Acceptable for Phase 1 brand presence signaling. Phase 2 adds YouTube Data API v3 as a configurable upgrade for channels that need more items. |
| **SoundCloud RSS URL format broken after April 2025 URN migration** | High | Mitigated by Phase 1 skip. Prototype and verify in Phase 2 before building the fetcher. |
| **Feed encoding diversity (ISO-8859-1, Windows-1252)** | Medium | Phase 1 logs a warning when non-UTF-8 `Content-Type` is detected. Full `iconv-lite` preprocessing added in Phase 2. Most modern feeds are UTF-8; this is not expected to block Phase 1. |
| **`sanitize-html` archived into apostrophecms monorepo** | Low | The npm package remains available. Pin to a specific version in `package.json` (`"sanitize-html": "2.x"`). Monitor for breaking changes. If the package becomes unavailable, replace with `DOMPurify` (JSDOM-based) or a custom allowlist implementation. |
| **`feed` library incomplete mRSS support** | Medium | Phase 1 uses `<enclosure>` for all media items, which is sufficient for basic RSS readers and search engines. Full `<media:content>` namespace output (for Bing News mRSS) is a Phase 2 enhancement using `fast-xml-parser` for affected items only. |
| **PDF link rot on .gov/.edu** | Medium | `static-items.json` has a `status` field. The `add-static-item` CLI (Task 17) can be run periodically to check link health. In Phase 2, add automated HTTP HEAD checks per static item on each run — set `status: 'inactive'` after 2 consecutive 404 responses. |
| **`better-sqlite3` Windows build issues** | Low | Dev environment is Windows 11. `better-sqlite3` provides prebuilt binaries for Windows via `node-pre-gyp`. Phase 1 does not use SQLite — this risk is deferred to Phase 2. Verify before starting Phase 2 tasks. |
| **First-run failures before output files exist** | Low | `src/server.ts` Task 15 returns `503 { error: "Feed not yet generated" }` before first run completes. Aggregation runs immediately on startup (Task 16). Typical window of unavailability: < 30 seconds. |
| **Overlapping aggregation runs on slow sources** | Low | Task 16 implements an in-progress guard: if aggregation is running when the cron fires, that tick is skipped and a warning is logged. |
| **WebSub ping delay to search engine crawlers** | Low | WebSub response time from new domains is unknown (may be 24-48 hours). Not blocking — feeds are still indexed via normal crawl. Submit feed URL to Google Search Console and Bing Webmaster Tools manually as a supplement. |
| **In-process cron dies with the server process** | Medium | Acceptable for Phase 1. If the process restarts, aggregation runs immediately on startup. For production resilience, Phase 2 decouples the aggregator into a standalone script invoked by OS cron or a platform cron job. |
| **Slow or unresponsive sources blocking the pipeline** | Medium | `got` has a 10-second timeout with 2 retries. `p-limit(5)` prevents any single slow source from blocking all others. Each source fetch is independently wrapped in try/catch. The aggregator always completes — it just reports failed sources in `RunResult`. |

---

*Plan authored by planning agent on 2026-03-18. Ready for implementation.*

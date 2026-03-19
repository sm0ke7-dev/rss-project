# RSS Super Feed

A unified RSS aggregation system that merges YouTube channels, RSS/Atom feeds, and static authority documents (PDFs, .gov/.edu resources) into a single composite feed. Outputs valid RSS 2.0 XML, Atom 1.0 XML, and an embeddable HTML page with JSON-LD structured data.

## Features

- **Config-driven**: All sources defined in `config/sources.yaml` — add a feed with one YAML entry, zero code changes
- **YouTube via free Atom RSS**: No API key required — uses YouTube's native `feeds/videos.xml` endpoint
- **Resilient**: Each source is isolated in try/catch — one failing feed never crashes the aggregation run
- **Smart deduplication**: Strips UTM params and tracking query strings before comparing URLs
- **Dual output**: RSS 2.0 XML for feed readers + clean HTML embed page with schema.org JSON-LD
- **Conditional GET caching**: Sends ETag/Last-Modified headers to avoid re-downloading unchanged feeds
- **Hourly refresh**: In-process cron scheduler, overlap-protected
- **Structured logging**: Newline-delimited JSON log files in `logs/`

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Build TypeScript
npm run build

# 3. Run one aggregation pass (writes to output/)
npm run aggregate

# 4. Start the server (runs aggregation on startup, then hourly)
npm start
```

The server runs on `http://localhost:3000` by default.

## Endpoints

| Path | Content-Type | Description |
|------|-------------|-------------|
| `/feed.xml` | `application/rss+xml` | RSS 2.0 composite feed |
| `/feed.atom` | `application/atom+xml` | Atom 1.0 composite feed |
| `/feed.html` | `text/html` | Embeddable HTML page with JSON-LD |
| `/health` | `application/json` | Run status and last aggregation timestamp |

## Configuration

### `config/sources.yaml` — Feed sources

```yaml
sources:
  - id: my-youtube-channel
    type: youtube-rss          # Free Atom feed, no API key
    label: "My YouTube Channel"
    category: brand            # brand | authority | freshness
    channelId: "UCxxxxxxxxxxxxxxxxxx"
    active: true
    ttlMinutes: 60
    maxItems: 10

  - id: industry-blog
    type: rss
    label: "Industry Blog"
    category: freshness
    url: "https://example.com/feed.xml"
    active: true
    ttlMinutes: 60
    maxItems: 8
```

**Source types:**
- `youtube-rss` — YouTube channel or playlist via free Atom feed (construct URL from `channelId` or `playlistId`)
- `rss` — Any RSS 2.0 or Atom feed URL
- `static` — Reads from `config/static-items.json` (PDFs, documents)
- `soundcloud-api` — Phase 2 (set `active: false` for now)

**Categories affect deduplication priority:** `brand` wins over `authority` wins over `freshness` when two sources have the same article.

### `config/static-items.json` — Authority documents

Manually curated PDF / .gov / .edu items that appear in the feed alongside live content:

```json
{
  "items": [
    {
      "id": "my-gov-report-2024",
      "title": "Important Government Report 2024",
      "url": "https://example.gov/report.pdf",
      "author": "Government Agency",
      "pubDate": "2024-06-01T00:00:00Z",
      "description": "Summary of the report...",
      "categories": ["health", "government"],
      "status": "active",
      "addedAt": "2026-03-18T10:00:00Z"
    }
  ]
}
```

Use the CLI helper to add items:

```bash
# Fetches URL, prompts for confirmation, appends to static-items.json
npx ts-node --esm cli/add-static-item.ts --url https://example.gov/report.pdf --id my-report --category health
```

### `config/app.yaml` — Application settings

```yaml
feed:
  title: "My Authority Feed"
  description: "Curated content"
  link: "https://yourdomain.com"

aggregation:
  maxFeedItems: 50
  fetchConcurrency: 5
  cronSchedule: "0 * * * *"   # Hourly

websub:
  ping: true                   # Set true in production with a real public URL
  hubUrl: "https://pubsubhubbub.appspot.com/"

server:
  port: 3000
```

### Environment variables

Copy `.env.example` to `.env`:

```bash
PORT=3000
MAX_FEED_ITEMS=50
NODE_ENV=development
FEED_URL=https://yourdomain.com/feed.xml
```

## Development

```bash
# TypeScript watch mode (compile on save)
npx tsc --watch

# Run aggregation without starting the server
npm run aggregate

# Run tests
npm test
```

## File Structure

```
rss-project/
├── config/
│   ├── app.yaml              # App settings (feed metadata, cron, limits)
│   ├── sources.yaml          # Source definitions
│   └── static-items.json     # Manually curated PDF/document items
├── src/
│   ├── types.ts              # All TypeScript interfaces
│   ├── server.ts             # Express server
│   ├── aggregator.ts         # Pipeline orchestrator
│   ├── scheduler.ts          # Cron job setup
│   ├── compositor.ts         # Merge, dedup, sort, trim
│   ├── url-normalizer.ts     # UTM stripping for deduplication
│   ├── sanitizer.ts          # HTML sanitization
│   ├── websub-pinger.ts      # WebSub publish notifications
│   ├── logger.ts             # Structured JSON logger
│   ├── config/loader.ts      # Config file parser + validator
│   ├── fetchers/
│   │   ├── rss-fetcher.ts    # RSS/Atom HTTP fetcher
│   │   ├── youtube-fetcher.ts # YouTube Atom feed fetcher
│   │   └── static-ingester.ts # Static items → FeedItems
│   ├── normalizers/
│   │   └── item-normalizer.ts # rss-parser output → FeedItem
│   └── generators/
│       ├── rss-generator.ts  # FeedItem[] → RSS 2.0 XML
│       ├── atom-generator.ts # FeedItem[] → Atom 1.0 XML
│       └── html-generator.ts # FeedItem[] → HTML + JSON-LD
├── cli/
│   └── add-static-item.ts   # CLI helper for adding PDF items
├── output/                   # Generated files (git-ignored)
├── cache/                    # ETag cache (git-ignored)
├── logs/                     # Run logs (git-ignored)
└── tests/
    └── fixtures/             # Sample XML feeds for testing
```

## SEO Notes

- The RSS feed includes `<lastBuildDate>` (updated on every run) and `<atom:link rel="hub">` for WebSub
- The HTML page includes `<link rel="alternate">` pointing to both RSS and Atom feeds
- Each HTML item includes a `<script type="application/ld+json">` with the appropriate schema:
  - YouTube → `VideoObject`
  - PDFs → `DigitalDocument`
  - RSS/article → `Article`
- Submit `/feed.xml` to Google Search Console and Bing Webmaster Tools as a sitemap

## Phase 2 (Planned)

- SoundCloud via Client Credentials OAuth
- SQLite item history for cross-run deduplication
- Full `iconv-lite` encoding normalization
- Media RSS (`<media:content>`) namespace for Bing News ingestion
- Title similarity deduplication (Levenshtein/simhash)

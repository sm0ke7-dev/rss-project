# RSS Masher — Technical Research Document

**Date:** 2026-03-18
**Purpose:** Feed this document into the planning agent to produce an implementation plan for the RSS Super Feed aggregation system.

---

## Table of Contents

1. [RSS/Feed Parsing](#1-rssfeed-parsing)
2. [Platform-Specific Content Ingestion](#2-platform-specific-content-ingestion)
3. [Feed Generation & Output](#3-feed-generation--output)
4. [SEO Considerations](#4-seo-considerations)
5. [Architecture Patterns](#5-architecture-patterns)
6. [Tech Stack Evaluation](#6-tech-stack-evaluation)
7. [Recommendations](#7-recommendations)
8. [Risks & Unknowns](#8-risks--unknowns)
9. [Key Decisions Needed](#9-key-decisions-needed)

---

## 1. RSS/Feed Parsing

### Top Node.js Libraries

#### `rss-parser` (rbren/rss-parser)
- **Stars:** ~1,500 | **License:** MIT | **Last commit:** Active (363 commits)
- **What it does:** Converts RSS 2.0 and Atom XML feeds into JavaScript objects. Works in both Node.js and browser.
- **API:** `parseURL(url)` and `parseString(xmlString)`, both return Promises.
- **Custom fields:** Supports defining custom namespace fields beyond the standard RSS elements.
- **Malformed feed handling:** Has built-in tolerance for imperfect XML — this is its primary appeal over raw XML parsers.
- **TypeScript:** Full type definitions included.
- **Assessment:** Best choice for straightforward feed parsing. Highest-level API, least boilerplate.

```js
const Parser = require('rss-parser');
const parser = new Parser();
const feed = await parser.parseURL('https://example.com/feed.xml');
// feed.title, feed.items[].title, feed.items[].link, feed.items[].pubDate, etc.
```

#### `feedparser` (danmactough/node-feedparser)
- **Stars:** ~2,000 | **License:** MIT | **Last commit:** Active (411 commits)
- **What it does:** Streaming RSS/Atom/RDF parser using a Transform stream in object mode.
- **Architecture:** Emits `meta` and `readable` events; each item is a normalized JavaScript object.
- **Normalization:** All feed formats (RSS 2.0, Atom, RDF) normalize to a generic RSS-2.0-patterned output.
- **Namespace handling:** Properly handles non-standard XML namespace declarations.
- **Relative URL resolution:** Automatically resolves relative URLs in feed items.
- **Malformed feeds:** `resume_saxerror: true` option enables automatic SAX error recovery.
- **Assessment:** Better for streaming large feeds or when you need streaming pipeline integration. Heavier API than rss-parser.

#### `fast-xml-parser` (NaturalIntelligence)
- **Stars:** 3,100 | **Dependents:** 1.9M repos | **Weekly downloads:** Millions
- **What it does:** Pure-JS XML parsing, validation, and building. Bidirectional XML/JSON conversion.
- **Performance:** Benchmarked fastest among pure-JS implementations.
- **Use case for this project:** Best choice if you need to generate RSS XML (build direction) rather than just parse it. Also useful for parsing if you need raw XML control.
- **Major users:** Microsoft, IBM, AWS, NASA, Google.

### Common Feed Formats to Handle

| Format | Notes |
|--------|-------|
| RSS 2.0 | Most common; standard for most blogs, news sites, YouTube |
| Atom 1.0 | YouTube's native format; used by many modern CMSes |
| RDF/RSS 1.0 | Older; rare but still found on .gov/.edu sites |
| Media RSS (mRSS) | RSS 2.0 extension for rich media (video, audio, images) |
| Podcast RSS | iTunes-extended RSS; used by SoundCloud embed feeds |

### Malformed Feed Handling Strategy

1. **Primary approach:** Use `rss-parser` with its built-in tolerance.
2. **Fallback:** If `rss-parser` throws, attempt parse with `fast-xml-parser` directly and map fields manually.
3. **Encoding issues:** Many feeds use ISO-8859-1 or Windows-1252 instead of UTF-8. Pre-process with `iconv-lite` to normalize encoding before parsing.
4. **HTTP errors:** Implement per-feed error isolation — a single bad feed must never crash the aggregation run. Log and skip; don't throw.
5. **Empty/dead feeds:** Track consecutive failure count; after N failures, mark feed as "inactive" in config.

### Edge Cases

- Relative URLs in `<link>` elements (feedparser resolves automatically; rss-parser needs manual resolution)
- Missing `<pubDate>` (default to `new Date()` or `lastBuildDate` at feed level)
- Duplicate `<guid>` values across different sources (prefix with source ID)
- CDATA-wrapped descriptions containing HTML (sanitize before output)
- Feeds behind basic auth or requiring cookies (requires custom fetch layer)
- Feeds served with wrong `Content-Type` (e.g., `text/html`) — strip BOM and parse anyway

---

## 2. Platform-Specific Content Ingestion

### 2.1 YouTube

#### RSS Feed (No API Key Required)
YouTube exposes native Atom feeds for channels and playlists — no API key needed:

```
Channel feed:  https://www.youtube.com/feeds/videos.xml?channel_id=UC_x5XG1OV2P6uZZ5FSM9Ttw
Playlist feed: https://www.youtube.com/feeds/videos.xml?playlist_id=PLxxxxxxxxxxxxxxxx
```

**Feed XML structure (Atom):**
- `<feed>` root with YouTube (`yt:`), media (`media:`), and Atom namespaces
- Per-video `<entry>` elements containing:
  - `<yt:videoId>` — video ID
  - `<yt:channelId>` — channel ID
  - `<title>` — video title
  - `<link>` — watch URL
  - `<published>` and `<updated>` — timestamps
  - `<author>` — channel name and URI
  - `<media:group>` — container with thumbnail, description, content URL, rating, view statistics

**Assessment for this project:** Use the RSS feed directly. It returns the 15 most recent videos, is free, requires no authentication, and is fast. Only upgrade to the API if you need more than 15 videos or need extended metadata (duration, tags, category).

#### YouTube Data API v3 (When RSS Is Insufficient)
- **Daily quota:** 10,000 units/day (default, free)
- **Cost per operation:**
  - Playlist items list: 1 unit
  - Channels list (to get uploads playlist ID): 1 unit
  - Videos list (extended metadata): 1 unit
  - Search: 100 units (avoid for regular polling)

**To get a channel's full uploads playlist:**
1. Call `GET /channels?part=contentDetails&forHandle=@ChannelHandle` → get `contentDetails.uploads` playlist ID (costs 1 unit)
2. Call `GET /playlistItems?part=snippet&playlistId=UU...&maxResults=50` → paginate as needed (costs 1 unit per page)
3. Optionally enrich with `GET /videos?part=snippet,contentDetails,statistics&id=id1,id2,...` (batch up to 50 per call, 1 unit)

**Rate limit math for this project:** If polling 5 YouTube channels hourly (144 polls/day × 3 calls each = 432 units/day). Well within 10,000 unit limit.

**Quota increase:** Requires a formal audit/compliance review. Approval is not guaranteed. Plan around 10,000 units/day as hard ceiling unless increase is pre-approved.

#### YouTube WebSub/PubSubHubbub
YouTube supports push notifications for new videos via the WebSub protocol. The hub is `https://pubsubhubbub.appspot.com/`. You subscribe with the channel's Atom feed URL and receive a POST webhook when a new video is published. This eliminates the need for polling but requires a publicly accessible webhook endpoint.

### 2.2 SoundCloud

SoundCloud's API situation is complicated and fragmented. Key findings:

#### API Status (as of 2026)
- The original public API was partially closed; new developer applications are limited.
- The current API uses OAuth 2.1 with two flows:
  - **Client Credentials:** Access public resources (tracks, playlists, user profiles). No user login required.
  - **Authorization Code:** Full user access (upload, manage). Requires user login.
- **Rate limits:** 15,000 stream requests per 24-hour window per client ID. General request limits: up to 200 items per collection.
- **April 2025 change:** Numeric IDs deprecated in favor of string URNs.
- **June 2025 change:** `downloadCounts` deprecated.

#### SoundCloud RSS Feeds
SoundCloud does provide RSS feeds for public podcasts/tracks at:
```
https://feeds.soundcloud.com/users/soundcloud:users:{USER_ID}/sounds.rss
```
However, this feed URL format requires knowing the numeric User ID (not handle), and the format changed with the URN migration. **This needs prototyping to verify.**

#### Recommended Approach for SoundCloud
1. **Primary:** Use Client Credentials OAuth to call `/users/{urn}/tracks` API endpoint. Returns track metadata including permalink URLs, artwork, duration, creation date, tags, and playback counts.
2. **Fallback/Alternative:** Use RSSHub (self-hosted) which has a SoundCloud bridge that generates RSS feeds from SoundCloud user pages. This avoids direct API dependency.
3. **Track representation in feed:** Use `<enclosure>` with the track's `stream_url` or embed permalink as `<link>`. Use `<media:content>` for the audio file metadata.

**Risk:** SoundCloud may require app approval for API access. The developer registration process is not fully open. Prototype this first.

#### RSSHub as a Fallback Layer
RSSHub is an open-source Node.js/TypeScript project ("Everything is RSSible") that generates RSS feeds for platforms lacking native feeds. It supports 5,000+ global instances and has bridges for SoundCloud, YouTube (extended), Spotify, and hundreds more.

**Strategy:** Self-host a RSSHub instance (Docker) alongside your aggregator as a "feed normalization proxy." This decouples your aggregation logic from platform-specific API code.

### 2.3 PDF / Static Authority Assets (.edu / .gov)

These are not feeds — they are one-time static items. The approach is to create synthetic feed items from known document URLs.

#### Metadata to Capture Per PDF Item
- `title` — Document title (from PDF metadata or filename)
- `link` — Direct URL to the PDF
- `description` — Abstract or first 300 characters of extracted text
- `pubDate` — Document creation date from PDF metadata, or date of manual addition
- `author` — Institution name (from PDF metadata or URL domain)
- `category` — Manually tagged topic/subject
- `guid` — Stable URL of the PDF (URLs for .gov/.edu documents are typically stable)
- `enclosure` — The PDF URL with `type="application/pdf"`

#### PDF Metadata Extraction (for auto-population)
- **`pdf2json`:** Pure Node.js, zero dependencies (as of v3.1.6). Extracts text, form fields, and metadata (author, subject, creator, producer, creation date, modification date, XMP metadata). Supports file loading, buffer parsing, and streams.
- **`pdfjs-dist`:** Mozilla's PDF.js distributed for Node.js. More comprehensive but heavier. Overkill for metadata-only extraction.

**Recommended approach:** Use `pdf2json` to auto-extract metadata when a new PDF URL is added to the config. Store extracted metadata in the static item store. Only re-fetch if the URL changes. This avoids repeated PDF downloads during regular aggregation runs.

#### Static Item Storage
PDF/authority items change rarely. Store them as a JSON file (`static-items.json`) checked into the project config, or in the Phase 2 database. Each item has a `manuallyAdded: true` flag and a static `pubDate` set to the date of document creation/addition.

**SEO note:** Assign these items a `pubDate` equal to their original publication date, not your ingestion date. This signals the item's actual authoritativeness, not just recency.

---

## 3. Feed Generation & Output

### 3.1 RSS 2.0 XML Output

#### Recommended Library: `feed` (jpmonette/feed)
- **Stars:** 1,400 | **Last updated:** January 2026 | **TypeScript-native**
- **Outputs:** RSS 2.0, Atom 1.0, JSON Feed 1.0 (same data model, multiple format targets)
- **Item-level properties:** title, link, date, content, authors, categories, media attachments (image, audio, video), contributors
- **Feed-level properties:** title, description, id, link, author, language, copyright, image/favicon, format-specific links

```js
import { Feed } from 'feed';

const feed = new Feed({
  title: 'My Super Feed',
  description: 'Aggregated authority content',
  id: 'https://example.com/feed',
  link: 'https://example.com',
  language: 'en',
  image: 'https://example.com/logo.png',
  copyright: `All rights reserved ${new Date().getFullYear()}`,
  updated: new Date(),
});

feed.addItem({
  title: 'Video: How to do X',
  id: 'https://youtube.com/watch?v=abc123',
  link: 'https://youtube.com/watch?v=abc123',
  description: 'Description text here',
  date: new Date('2026-03-15'),
  image: 'https://img.youtube.com/vi/abc123/hqdefault.jpg',
});

const rssXml = feed.rss2();    // → XML string
const atomXml = feed.atom1();  // → XML string
const jsonFeed = feed.json1(); // → JSON string
```

**Why `feed` over raw `fast-xml-parser`:** The `feed` library handles all the RSS 2.0 spec details, escaping, and namespace declarations automatically. Only drop to raw XML building if you need highly custom namespaces (like `<podcast:>` or `<media:>`) that `feed` doesn't expose.

#### Required RSS 2.0 Channel Elements
| Element | Required | Notes |
|---------|----------|-------|
| `<title>` | Yes | Feed name |
| `<link>` | Yes | Corresponding website URL |
| `<description>` | Yes | Feed description |

#### Strongly Recommended Channel Elements (SEO & compatibility)
| Element | Notes |
|---------|-------|
| `<lastBuildDate>` | Timestamp of most recent update — critical for freshness signaling |
| `<pubDate>` | Initial publication date of feed |
| `<language>` | e.g., `en-us` |
| `<image>` | Logo/thumbnail for the feed |
| `<ttl>` | Minutes before stale (suggest 60 for hourly refresh) |
| `<generator>` | Software that created the feed |
| `<copyright>` | Rights statement |

#### Required/Recommended Item Elements
| Element | Required | Notes |
|---------|----------|-------|
| `<title>` OR `<description>` | At least one | Both recommended |
| `<link>` | Recommended | Canonical URL for the item |
| `<guid isPermaLink="true">` | Strongly recommended | Unique item ID; use the canonical URL |
| `<pubDate>` | Strongly recommended | RFC 822 format; critical for freshness ordering |
| `<description>` | Recommended | HTML-allowed; sanitize to prevent XSS in readers |
| `<author>` | Recommended | Email address format per spec; can use `<dc:creator>` instead |
| `<category>` | Recommended | Topical classification |
| `<enclosure>` | For media | Audio/video/PDF file reference with url, length, type |

#### Media RSS Namespace Extension
For video and audio items, add the `media:` namespace for richer metadata:
```xml
<media:content url="..." medium="video" type="video/mp4" duration="300">
  <media:title>Video Title</media:title>
  <media:thumbnail url="https://img.youtube.com/vi/id/hqdefault.jpg"/>
  <media:description>Description text</media:description>
</media:content>
```
The `feed` library supports media attachments but may not expose all mRSS properties. Consider generating raw XML with `fast-xml-parser` for items that need full mRSS support.

### 3.2 HTML Page Output

The HTML output is a styled embed page generated from the same composite feed data model. Key approach:

1. **Template engine:** Use `ejs` or plain JavaScript template literals (no framework needed).
2. **Structure per item:**
   - Thumbnail (video: YouTube thumbnail URL; audio: SoundCloud artwork; PDF: institution logo or generic icon; article: Open Graph image or placeholder)
   - Source badge (YouTube / SoundCloud / PDF / Article)
   - Title (linked to original URL)
   - Description (truncated to 200 chars)
   - Date (relative: "3 days ago")
   - Author/source name

3. **Schema.org JSON-LD injection:** Embed structured data per item type:
   - Video: `VideoObject` with `name`, `thumbnailUrl`, `uploadDate`, `description`, `embedUrl`
   - Audio: `AudioObject` with `name`, `contentUrl`, `encodingFormat`, `duration`
   - Article/PDF: `Article` or `DigitalDocument` with `headline`, `url`, `datePublished`, `author`

4. **Output strategy:** Write a static `feed.html` file that can be iframe-embedded or served directly. Regenerate on each aggregation run.

### 3.3 Serving the Outputs

Use Express.js to serve both outputs:

```js
app.get('/feed.xml', (req, res) => {
  res.set('Content-Type', 'application/rss+xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600'); // 1 hour
  res.set('ETag', computedEtag);
  res.sendFile(path.join(__dirname, 'output/feed.xml'));
});

app.get('/feed.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'output/feed.html'));
});
```

Cache-Control and ETag headers are critical: they let search engines and RSS readers use conditional GET (`If-None-Match`) to avoid re-downloading the full feed on every poll.

---

## 4. SEO Considerations

### 4.1 Feed Registration with Search Engines

#### Google
- **Primary:** Submit via Google Search Console → Sitemaps report using the full feed URL (e.g., `https://yourdomain.com/feed.xml`)
- **robots.txt:** Add `Sitemap: https://yourdomain.com/feed.xml` — search engines of all types pick this up automatically
- **Google uses RSS/Atom as sitemap format:** Google explicitly documents RSS/Atom as an accepted sitemap format; it reads `<link>` for URL and `<pubDate>` for modification date
- **Caveat:** Google ignores `<priority>` and `<changefreq>` sitemap tags

#### Bing
- Submit via Bing Webmaster Tools — Bing explicitly accepts RSS 2.0, mRSS (Media RSS), and Atom 0.3/1.0 as sitemap formats
- Also supports PubHub (Bing's version of WebSub) for RSS-based news content push notifications

#### WebSub (formerly PubSubHubbub)
- Add `<atom:link rel="hub" href="https://pubsubhubbub.appspot.com/"/>` to your feed — search engines and feed readers that support WebSub will subscribe for push updates
- When the feed is regenerated, ping the hub: `POST https://pubsubhubbub.appspot.com/` with `hub.mode=publish&hub.url=https://yourdomain.com/feed.xml`

### 4.2 Signals That Matter for Search Engine Crawlers

| Signal | Implementation |
|--------|---------------|
| `<lastBuildDate>` freshness | Update this timestamp on every regeneration run, even if no new items |
| `<pubDate>` per item | Use original publication date (not ingestion date) for authority items; use actual pub date for RSS items |
| Item ordering | Most recent first (descending by `pubDate`). Search engines index the top items first |
| Unique `<guid>` | Prevents duplicate content signals; always use canonical URL as guid |
| Canonical URLs | `<link>` should point to the original content, not your aggregated page |
| HTTPS everywhere | All URLs in the feed must be HTTPS |
| `<description>` quality | Non-empty, unique per item. Avoid truncating at arbitrary character limits that cut words |

### 4.3 Feed Item Ordering for Freshness

**Rule:** Sort all items by `pubDate` descending (newest first). The composite feed should interleave items from all sources in true chronological order.

**Strategy for static PDF/authority items:** These items should be assigned their original publication date, then placed in the stream accordingly. A 2024 .gov report that you added today should appear at its 2024 position in the feed, not at the top — unless it truly was published recently.

**Feed size:** Aim for 20–50 items in the feed. Too few signals low activity; too many dilutes per-item attention. Trim to the N most recent items across all sources.

### 4.4 Schema.org Structured Data (HTML Page)

Embed JSON-LD structured data in the HTML output page to help Google understand each content type:

- **VideoObject:** Required properties: `name`, `thumbnailUrl`, `uploadDate`. Recommended: `description`, `contentUrl` or `embedUrl`, `duration`, `interactionStatistic` (view count).
- **AudioObject:** `name`, `contentUrl`, `encodingFormat`, `duration`, `uploadDate`.
- **DigitalDocument (PDF):** `name`, `url`, `datePublished`, `author`, `publisher`, `description`.

Rich results eligibility (video carousels, audio playback in search) requires `contentUrl` or `embedUrl`. YouTube videos embedded via YouTube's `embedUrl` are eligible.

---

## 5. Architecture Patterns

### 5.1 How RSS Masher / Similar Tools Aggregate

Based on research into RSS Masher and RSS-Bridge:

**RSS Masher architecture:**
- Maintains a list of source feed URLs + source metadata (name, type, niche)
- Polls feeds on a schedule; downloads and parses XML
- Applies keyword filtering, content manipulation, and deduplication
- Injects affiliate links, ads, and custom HTML tokens
- Posts to WordPress via XML-RPC or REST API
- Uses Google Sheets as a "virtual feed" source for custom content without native RSS

**RSS-Bridge (PHP reference implementation):**
- Bridge-per-platform modular architecture (447+ bridges)
- SQLite for caching scraped content with TTL
- Generates RSS, Atom, JSON Feed, and HTML from any source
- SoundCloud bridge: scrapes user profile page to extract track list

**Takeaway for this project:** The pipeline pattern is universal:
```
Source → Fetch → Parse → Normalize → Merge → Sort → Trim → Generate Output → Serve/Save
```

### 5.2 Composite Feed Item Data Model

Each item in the normalized pool, regardless of source type, should conform to this schema:

```typescript
interface FeedItem {
  // Required
  id: string;            // Globally unique — use canonical URL or source-prefixed ID
  title: string;
  link: string;          // Canonical URL to the original content
  pubDate: Date;         // Original publication date (NOT ingestion date)
  sourceId: string;      // References the source config entry
  sourceType: 'youtube' | 'soundcloud' | 'pdf' | 'rss' | 'article';

  // Recommended
  description?: string;  // HTML-safe text; sanitize before storage
  author?: string;       // Author or channel name
  thumbnail?: string;    // Image URL for HTML display
  categories?: string[]; // Topic tags

  // Media metadata (when applicable)
  media?: {
    type: 'video' | 'audio' | 'document';
    url?: string;        // Direct file URL (stream URL, PDF URL)
    mimeType?: string;   // 'video/mp4', 'audio/mpeg', 'application/pdf'
    durationSeconds?: number;
    embedUrl?: string;   // YouTube embed URL, SoundCloud widget URL
    width?: number;
    height?: number;
  };

  // Internal tracking
  ingestedAt: Date;      // When this item was first seen by the aggregator
  isStatic: boolean;     // True for PDF/authority items (not from live feeds)
  raw?: object;          // Original parsed feed item for debugging
}
```

### 5.3 Source Configuration Schema

```typescript
interface FeedSource {
  id: string;              // Unique slug for this source
  type: 'youtube-rss' | 'youtube-api' | 'soundcloud-api' | 'rss' | 'static';
  url?: string;            // Feed URL or API endpoint base
  channelId?: string;      // YouTube channel ID
  playlistId?: string;     // YouTube playlist ID
  soundcloudUserId?: string;
  label: string;           // Human-readable name
  category: 'brand' | 'authority' | 'freshness'; // The three source tiers
  active: boolean;
  ttlMinutes: number;      // How often to re-poll (e.g., 60 for hourly)
  maxItems?: number;       // Max items to take from this source per run
  lastFetchedAt?: Date;
  lastFetchEtag?: string;  // For conditional GET optimization
  lastFetchLastModified?: string;
}
```

### 5.4 Aggregation Pipeline

```
1. SCHEDULE (cron job, e.g., every 60 minutes)
      ↓
2. LOAD CONFIG (sources.json + static-items.json)
      ↓
3. FETCH PHASE (parallel, with concurrency limit)
   ├── For each active RSS/YouTube/SoundCloud source:
   │   ├── Send conditional GET (If-None-Match + If-Modified-Since)
   │   ├── If 304 Not Modified → use cached items from last run
   │   └── If 200 OK → parse, normalize to FeedItem[], update cache
   └── For static sources → return stored FeedItem[] unchanged
      ↓
4. MERGE & DEDUPLICATE
   ├── Combine all FeedItem[] arrays
   ├── Deduplicate by item.id
   └── Deduplicate by normalized title (fuzzy match for near-duplicates)
      ↓
5. SORT by pubDate descending
      ↓
6. TRIM to N items (e.g., top 50)
      ↓
7. GENERATE OUTPUTS (parallel)
   ├── RSS 2.0 XML → write to output/feed.xml
   ├── Atom XML → write to output/feed.atom (optional)
   └── HTML page → write to output/feed.html
      ↓
8. PING WebSub hub (pubsubhubbub.appspot.com) with feed URL
      ↓
9. LOG run result (items fetched, sources succeeded/failed, duration)
```

### 5.5 Caching Strategy

| Layer | Mechanism | Notes |
|-------|-----------|-------|
| HTTP conditional GET | ETag + Last-Modified headers stored per source | Avoids re-downloading unchanged feeds |
| In-process item cache | Last successful FeedItem[] per source in memory or JSON file | Used when source returns 304 or errors |
| Output file cache | Generated XML/HTML files | Served from disk; only regenerated on each run |
| Static item store | `static-items.json` in config | PDF/authority items; updated manually or via CLI tool |

**Concurrency:** Use `p-limit` to cap simultaneous HTTP fetches (e.g., max 5 concurrent). This prevents overwhelming sources and avoids rate limit issues.

```js
import pLimit from 'p-limit';
const limit = pLimit(5);
const results = await Promise.all(sources.map(s => limit(() => fetchSource(s))));
```

---

## 6. Tech Stack Evaluation

### 6.1 Node.js vs Python

| Dimension | Node.js | Python |
|-----------|---------|--------|
| Async I/O | Native, excellent (Promise, async/await) | Good (asyncio), but historically secondary |
| RSS parsing libraries | `rss-parser`, `feedparser` — excellent | `feedparser` (Python) — mature and robust; "bozo detection" for malformed feeds |
| Feed generation | `feed` library — excellent | `feedgen` library — functional but less polished |
| XML handling | `fast-xml-parser` — extremely fast and widely used | `lxml` — battle-hardened, very fast C library |
| HTTP client | `got` (14.9k stars, 7M monthly DLs, TypeScript) or `axios` | `httpx` or `aiohttp` — both excellent |
| Scheduling | `node-cron` (8.9k stars) | `APScheduler` or OS cron |
| Deployment | Express.js servers, serverless functions | Flask/FastAPI, serverless functions |
| TypeScript | First-class | Via type stubs (secondary) |
| Ecosystem fit | Better if embedding in existing Node project | Better if data science / ML integration needed |
| PDF parsing | `pdf2json`, `pdfjs-dist` | `PyPDF2`, `pdfminer.six` — Python's PDF ecosystem is arguably stronger |

**Verdict: Node.js.** The RSS/feed toolchain in Node.js is more active, better typed, and more naturally async. Python's `feedparser` is excellent but the overall ecosystem for this specific use case (feed aggregation + web serving) favors Node.js. Stick with Node.js unless the team has a strong Python preference.

### 6.2 HTTP Client Recommendation

**`got` (sindresorhus/got):**
- 14.9k stars, ~7M monthly downloads, used by 10,000+ packages
- Built-in retry with configurable `limit` and backoff
- Granular timeout control (connect timeout, response timeout, etc.)
- RFC-compliant caching support
- Full TypeScript support
- Pagination API (useful for API responses)

Prefer `got` over `axios` for server-side Node.js. `axios` is better for browser/isomorphic contexts.

### 6.3 Database Options (Phase 2)

| Option | Use Case | Verdict |
|--------|----------|---------|
| **None (JSON files)** | Phase 1: sources config + static items in JSON, last-run cache in JSON | Start here. No overhead. |
| **SQLite (better-sqlite3)** | Phase 2: item history, dedup tracking, run logs | Best fit. Single-file, synchronous API (great for scripted jobs), handles <100K hits/day easily. SQLite explicitly calls out "caching" as a primary use case. |
| **PostgreSQL** | Phase 3: if multi-user, multi-instance, or need full-text search on items | Overkill for Phase 1-2. Introduce only if scaling requires it. |
| **MongoDB** | Only if document schema evolves constantly | No advantage here; relational fits the item model better. |

**SQLite recommendation:** Use `better-sqlite3` (not the async `sqlite3` package). The synchronous API is faster for this single-writer workload and eliminates callback complexity in a scheduled script context.

### 6.4 Scheduling Options

#### Option A: In-process cron (simplest)
```js
import { CronJob } from 'cron';
const job = new CronJob('0 * * * *', runAggregation, null, true, 'UTC');
```
Use `cron` (node-cron) — 8,900 stars, active maintenance, 6-field cron syntax (includes seconds). Runs inside your Express.js server process. Simple, no external dependencies.

**Risk:** If the process dies, no aggregation runs until restart. Suitable for Phase 1.

#### Option B: OS cron + standalone script
Separate the aggregation script from the web server. OS cron calls `node aggregate.js` on schedule. Web server just serves pre-generated files.

**Advantage:** Decoupled — server and aggregator can fail independently. Better for production.

#### Option C: Platform-managed cron
- **Vercel Cron Jobs:** Free (Hobby: once/day max; Pro: per-minute precision). Triggers serverless functions via HTTP. Good if deploying to Vercel.
- **Render Cron Jobs:** $1/month minimum. Standard cron expressions, min 5-minute frequency. Good for persistent server deployments.
- **Railway Cron Jobs:** Built into service settings. Min 5-minute interval. Good developer UX.
- **Google Cloud Run Jobs:** Scale-to-zero pricing (pay per execution). Ideal for containerized workloads that run on schedule and terminate.

### 6.5 Deployment Recommendation for Phase 1

**Simplest viable path:**
- Host on **Railway** or **Render** as a single Node.js service
- Express server serves `feed.xml` and `feed.html` from disk
- In-process cron job regenerates every N minutes
- Cost: ~$5-7/month on Render's starter plan or Railway's free allowance

**Phase 2 upgrade path:**
- Decouple aggregation into a scheduled Cloud Run job
- Store generated files in Cloud Storage
- Serve via CDN with cache headers
- Move to SQLite for item history

---

## 7. Recommendations

### Library Stack (Opinionated Picks)

| Role | Library | Why |
|------|---------|-----|
| RSS/Atom parsing | `rss-parser` | Simplest API, good tolerance, TypeScript support |
| XML generation | `feed` | Handles RSS 2.0, Atom, JSON Feed from same model; TypeScript-native |
| Raw XML (fallback/mRSS) | `fast-xml-parser` | Fastest pure-JS option; needed for custom namespace output |
| HTTP client | `got` | Best retry/timeout/TypeScript support in Node.js |
| Concurrency control | `p-limit` | Simple, widely used, prevents rate limit issues |
| PDF metadata extraction | `pdf2json` | Zero dependencies, handles text+metadata, streams API |
| HTML sanitization | `sanitize-html` (now in `apostrophecms` monorepo) | Prevents XSS in description fields |
| Scheduling | `cron` (node-cron) | 8.9k stars, reliable, 6-field syntax |
| Web server | `express` | Standard, well-understood, minimal overhead |
| Phase 2 DB | `better-sqlite3` | Synchronous, fast, single-file, no infra required |

### Architecture Recommendation

1. **Monorepo, single service** for Phase 1: `src/aggregator.js` (pipeline) + `src/server.js` (Express).
2. **Config-driven:** All sources defined in `config/sources.json`. Adding a new feed = adding one JSON entry.
3. **Output-first design:** The system's job is to produce `output/feed.xml` and `output/feed.html` on each run. Everything else is supporting that.
4. **Fail-safe per source:** Each source fetch is wrapped in try/catch. One bad source does not abort the run.
5. **Static items as first-class citizens:** `config/static-items.json` is a manually curated list of PDF/authority items. Provide a small CLI helper (`node add-static-item.js --url https://...`) to auto-extract PDF metadata and add to this file.

---

## 8. Risks & Unknowns

### HIGH RISK

| Risk | Detail | Mitigation |
|------|--------|------------|
| **SoundCloud API access** | New developer app registration may be restricted or require approval. The API is not fully open. | Prototype registration immediately. If blocked, use RSSHub's SoundCloud bridge as fallback. |
| **YouTube API quota for large-scale use** | 10,000 units/day is the hard default. Quota increases require compliance audit with no guaranteed approval. | Use the free RSS feed (no quota) for basic use. Only use the API for features RSS can't provide. |
| **SoundCloud RSS feed URL format** | The `feeds.soundcloud.com` RSS URL format may have changed or been restricted with the URN migration (April 2025). | Prototype and verify before building the ingestion layer. |

### MEDIUM RISK

| Risk | Detail | Mitigation |
|------|--------|------------|
| **Feed encoding diversity** | Many feeds use ISO-8859-1, Windows-1252, or malformed UTF-8. | Add `iconv-lite` as a preprocessing step; detect encoding from HTTP headers and XML declaration. |
| **`guid` uniqueness across sources** | Two sources could theoretically use the same `guid`. | Prefix each guid with `sourceId:` before storing. Use URL as guid fallback. |
| **`feed` library mRSS support** | The `feed` library may not expose all Media RSS namespace properties needed for rich media items. | Test with video items. If insufficient, switch YouTube/SoundCloud items to raw `fast-xml-parser` output. |
| **Vercel/serverless cold starts** | If using serverless cron, the aggregation function must complete within execution time limits. | Vercel function timeout: 10s (Hobby) / 15s (Pro). For many sources, this may not be enough. Use Railway/Render or Cloud Run Jobs instead. |
| **PDF link rot on .gov/.edu** | Government and university URLs are moved or removed. | Track HTTP status per static item. Notify on 404. Allow `status: 'inactive'` flag in static-items.json. |

### LOW RISK / UNKNOWNS TO PROTOTYPE

| Item | Notes |
|------|-------|
| YouTube RSS feed completeness | The free Atom feed returns only 15 videos. If a client needs "all" videos (e.g., for an archive feed), the API is required. |
| WebSub ping timing | How quickly Google's crawler responds to a WebSub ping is unknown for new domains. May need to wait 24-48 hours before seeing crawl evidence. |
| `sanitize-html` availability | The library has been archived into the `apostrophecms` monorepo. The npm package should still be available but monitor for breaking changes. |
| `better-sqlite3` Windows compatibility | Since dev environment is Windows 11, ensure `better-sqlite3` prebuilt binaries are available (they typically are via npm). |

---

## 9. Key Decisions Needed

The planning agent must resolve the following before producing an implementation plan:

### Decision 1: SoundCloud ingestion strategy
**Options:**
- A) Native SoundCloud API (Client Credentials OAuth) — direct but risky for access
- B) Self-hosted RSSHub instance as a feed proxy — decoupled but adds infrastructure
- C) Skip SoundCloud in Phase 1; add in Phase 2 after prototyping API access

**Recommendation:** Option C for Phase 1. Prioritize YouTube + RSS feeds. Prototype SoundCloud access in parallel.

### Decision 2: YouTube API vs RSS feed
**Options:**
- A) RSS-only (no API key needed, max 15 videos per channel)
- B) API for all YouTube sources (requires API key, uses quota)
- C) RSS as primary, API as fallback for channels needing >15 videos

**Recommendation:** Option A for Phase 1 (RSS-only). Introduce API only when a specific channel needs more than 15 items or needs metadata unavailable in the feed (e.g., duration, tags).

### Decision 3: Phase 1 output targets
**The system can output:**
- A) RSS 2.0 XML only
- B) RSS 2.0 XML + Atom XML
- C) RSS 2.0 XML + Atom XML + JSON Feed
- D) All of the above + HTML page

**Recommendation:** Option D. The `feed` library generates all four from the same data model. No reason not to output all formats from the first version. The HTML page is essential for the "website embedding" requirement.

### Decision 4: Hosting & scheduling for Phase 1
**Options:**
- A) Render.com — $7/month starter plan, in-process cron, no cold starts
- B) Railway.app — similar pricing, good DX, min 5-min cron interval
- C) Vercel (Hobby) — free tier but cron is once/day max; insufficient for hourly freshness
- D) Local server (existing infrastructure) — zero cost, depends on always-on availability

**Recommendation:** Option A or B for a cloud-hosted Phase 1. Option D if the client already has a VPS.

### Decision 5: Number of items in the Super Feed
How many total items should the composite feed contain? Considerations:
- 20 items: Light, fast, very focused
- 50 items: Standard; good balance of freshness and depth
- 100 items: Comprehensive; some RSS readers may be slow; some search engines may not read all

**Recommendation:** 50 items, configurable via `MAX_FEED_ITEMS` environment variable.

### Decision 6: Feed update frequency
- Every 15 minutes: Freshest signal; more API calls; may hit rate limits
- Every 60 minutes: Good balance; 24 polls/day per source; well within all rate limits
- Every 6 hours: Minimal; appropriate only if sources update rarely

**Recommendation:** 60 minutes default. Make configurable per-source via `ttlMinutes` in source config.

### Decision 7: Deduplication strategy for near-duplicate titles
Content syndication means the same article may appear in multiple RSS feeds with slightly different titles. Options:
- A) Exact `guid` deduplication only (simple, some duplicates slip through)
- B) Normalized URL deduplication (strip UTM params, normalize protocol)
- C) Title similarity matching (Levenshtein distance or simhash)

**Recommendation:** Option B for Phase 1 (URL normalization is cheap and catches most cases). Add Option C in Phase 2 if near-duplicates are a real problem.

---

## Appendix: Reference URLs

| Resource | URL |
|----------|-----|
| YouTube channel RSS feed | `https://www.youtube.com/feeds/videos.xml?channel_id=CHANNEL_ID` |
| YouTube playlist RSS feed | `https://www.youtube.com/feeds/videos.xml?playlist_id=PLAYLIST_ID` |
| YouTube Data API v3 | `https://developers.googleapis.com/youtube/v3/` |
| YouTube quota console | `https://console.developers.google.com/` |
| SoundCloud API releases | `https://github.com/soundcloud/api/releases` |
| SoundCloud OAuth guide | `https://developers.soundcloud.com/docs/api/guide` |
| RSSHub (self-hostable feed proxy) | `https://github.com/DIYgod/RSSHub` |
| RSS-Bridge (PHP reference) | `https://github.com/rss-bridge/rss-bridge` |
| RSS 2.0 specification | `https://www.rssboard.org/rss-specification` |
| Bing sitemap submission | `https://www.bing.com/webmaster/` |
| Google Search Console | `https://search.google.com/search-console/` |
| WebSub hub (Google) | `https://pubsubhubbub.appspot.com/` |
| Podcast Index namespace | `https://github.com/Podcastindex-org/podcast-namespace` |
| Schema.org VideoObject | `https://schema.org/VideoObject` |
| Schema.org AudioObject | `https://schema.org/AudioObject` |
| Feed validator | `https://validator.w3.org/feed/` |
| crontab guru | `https://crontab.guru/` |

---

*Document generated by technical research agent on 2026-03-18. All library star counts and download figures are approximate as of research date.*

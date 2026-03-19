// src/normalizers/item-normalizer.ts
// Maps raw rss-parser output to the canonical FeedItem shape.
// Handles edge cases: missing pubDate, missing title, missing link, XSS in descriptions.

import { sanitizeHtml, truncateText } from '../sanitizer.js';
import { log } from '../logger.js';
import type { FeedItem, FeedSource, SourceType } from '../types.js';
import type { RssParserItem } from '../fetchers/rss-fetcher.js';

const MAX_DESCRIPTION_CHARS = 500;

/**
 * Determine the SourceType from the FeedSource type field.
 */
function resolveSourceType(source: FeedSource): SourceType {
  switch (source.type) {
    case 'youtube-rss':
    case 'youtube-api':
      return 'youtube';
    case 'soundcloud-api':
      return 'soundcloud';
    case 'rss':
      return 'rss';
    case 'static':
      return 'pdf';
    default:
      return 'article';
  }
}

/**
 * Extract the best available thumbnail URL from a raw rss-parser item.
 * For YouTube items, constructs from video ID. Falls back to enclosure image.
 */
function extractThumbnail(raw: RssParserItem, sourceType: SourceType, videoId?: string): string | undefined {
  if (sourceType === 'youtube' && videoId) {
    return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }

  // Try media:thumbnail from mediaGroup
  const mediaGroup = raw.mediaGroup as Record<string, unknown> | undefined;
  if (mediaGroup) {
    const thumb = mediaGroup['media:thumbnail'] ?? mediaGroup['thumbnail'];
    if (typeof thumb === 'object' && thumb !== null) {
      const thumbObj = thumb as Record<string, unknown>;
      if (typeof thumbObj['url'] === 'string') return thumbObj['url'];
    }
  }

  // Try iTunes image (rss-parser places itunes on feed-level, not item-level, but some parsers add it)
  const itunesField = raw['itunes'];
  if (typeof itunesField === 'object' && itunesField !== null) {
    const itunesObj = itunesField as Record<string, unknown>;
    if (typeof itunesObj['image'] === 'string') return itunesObj['image'];
  }

  // Try enclosure for image types
  if (raw.enclosure?.url && raw.enclosure?.type?.startsWith('image/')) {
    return raw.enclosure.url;
  }

  return undefined;
}

/**
 * Extract YouTube video ID from a raw item.
 */
function extractVideoId(raw: RssParserItem): string | undefined {
  if (raw.ytVideoId) return raw.ytVideoId;

  if (raw.link) {
    try {
      const url = new URL(raw.link);
      const v = url.searchParams.get('v');
      if (v) return v;
    } catch {
      // Not parseable
    }
  }
  return undefined;
}

/**
 * Normalize a single raw rss-parser item to a FeedItem.
 * Returns null if the item cannot be meaningfully represented (no link/guid).
 */
export function normalizeRssItem(raw: RssParserItem, source: FeedSource): FeedItem | null {
  const sourceType = resolveSourceType(source);

  // ── Link ──────────────────────────────────────────────────────────────────
  // Use link first, fall back to guid if it looks like a URL
  let link = raw.link?.trim();
  if (!link && raw.guid) {
    // guid is sometimes a URL (isPermaLink="true"), sometimes an opaque ID
    if (raw.guid.startsWith('http://') || raw.guid.startsWith('https://')) {
      link = raw.guid;
    }
  }
  if (!link) {
    log('warn', `[${source.id}] Item "${raw.title ?? 'untitled'}" has no usable link or guid — skipping`);
    return null;
  }

  // ── Title ─────────────────────────────────────────────────────────────────
  let title = raw.title?.trim();
  if (!title) {
    // Use first 80 chars of description as title fallback
    const snippet = raw.contentSnippet ?? raw.content ?? '';
    title = snippet.slice(0, 80).trim() || 'Untitled';
    if (snippet.length > 80) title += '…';
  }

  // ── Publication date ───────────────────────────────────────────────────────
  let pubDate: Date;
  const dateStr = raw.pubDate ?? raw.isoDate;
  if (dateStr) {
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) {
      pubDate = parsed;

      // Warn about future dates (clock skew)
      if (pubDate > new Date()) {
        log('warn', `[${source.id}] Item "${title}" has future pubDate ${pubDate.toISOString()} — may be clock skew`);
      }
    } else {
      log('warn', `[${source.id}] Item "${title}" has unparseable pubDate "${dateStr}" — using ingestedAt`);
      pubDate = new Date();
    }
  } else {
    log('warn', `[${source.id}] Item "${title}" has no pubDate — using ingestedAt`);
    pubDate = new Date();
  }

  // ── Description ───────────────────────────────────────────────────────────
  const rawDescription = raw.content ?? raw.contentSnippet ?? (raw['mediaDescription'] as string | undefined) ?? '';
  const sanitized = sanitizeHtml(String(rawDescription));
  const description = truncateText(sanitized, MAX_DESCRIPTION_CHARS) || undefined;

  // ── YouTube-specific fields ───────────────────────────────────────────────
  const videoId = sourceType === 'youtube' ? extractVideoId(raw) : undefined;
  const thumbnail = extractThumbnail(raw, sourceType, videoId);

  // ── Author ────────────────────────────────────────────────────────────────
  // rss-parser uses 'creator' for dc:creator; 'author' may appear via custom fields
  let author: string | undefined;
  const rawAuthor = raw['author'];
  if (typeof rawAuthor === 'string' && rawAuthor.trim()) {
    author = rawAuthor.trim();
  } else if (typeof raw.creator === 'string' && raw.creator.trim()) {
    author = raw.creator.trim();
  } else {
    author = source.label;
  }

  // ── Build FeedItem ────────────────────────────────────────────────────────
  const item: FeedItem = {
    id: `${source.id}:${link}`,
    title,
    link,
    pubDate,
    sourceId: source.id,
    sourceType,
    description,
    author,
    thumbnail,
    categories: raw.categories?.filter((c): c is string => typeof c === 'string'),
    ingestedAt: new Date(),
    isStatic: false,
  };

  // ── YouTube media metadata ────────────────────────────────────────────────
  if (sourceType === 'youtube' && videoId) {
    item.media = {
      type: 'video',
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      mimeType: 'video/mp4',
    };
  }

  return item;
}

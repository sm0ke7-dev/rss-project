// src/generators/html-generator.ts
// Generates a clean, responsive, embeddable HTML page from the composite feed.
// Includes JSON-LD structured data per item type for SEO.

import fs from 'fs/promises';
import path from 'path';
import type { FeedItem, AppConfig } from '../types.js';
import { log } from '../logger.js';
import { truncateText } from '../sanitizer.js';

// ─── JSON-LD schema builders ───────────────────────────────────────────────────

function buildVideoSchema(item: FeedItem): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    'name': item.title,
    'thumbnailUrl': item.thumbnail ?? '',
    'uploadDate': item.pubDate.toISOString(),
    'description': truncateText(item.description ?? '', 300),
    'embedUrl': item.media?.embedUrl ?? '',
    'url': item.link,
  };
}

function buildDocumentSchema(item: FeedItem): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'DigitalDocument',
    'name': item.title,
    'url': item.link,
    'datePublished': item.pubDate.toISOString(),
    'author': { '@type': 'Organization', 'name': item.author ?? '' },
    'description': truncateText(item.description ?? '', 300),
  };
}

function buildArticleSchema(item: FeedItem): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    'headline': item.title,
    'url': item.link,
    'datePublished': item.pubDate.toISOString(),
    'author': { '@type': 'Person', 'name': item.author ?? '' },
    'description': truncateText(item.description ?? '', 300),
    ...(item.thumbnail ? { 'image': item.thumbnail } : {}),
  };
}

function buildSchema(item: FeedItem): object {
  if (item.sourceType === 'youtube') return buildVideoSchema(item);
  if (item.sourceType === 'pdf') return buildDocumentSchema(item);
  return buildArticleSchema(item);
}

// ─── Badge styling per source type ────────────────────────────────────────────

const BADGE_STYLES: Record<string, { bg: string; label: string }> = {
  youtube:    { bg: '#ff0000', label: 'YouTube' },
  pdf:        { bg: '#1565c0', label: 'Document' },
  rss:        { bg: '#2e7d32', label: 'Article' },
  article:    { bg: '#546e7a', label: 'Article' },
  soundcloud: { bg: '#ff5500', label: 'SoundCloud' },
};

function getBadge(sourceType: string): { bg: string; label: string } {
  return BADGE_STYLES[sourceType] ?? { bg: '#546e7a', label: sourceType };
}

// ─── Date formatting ───────────────────────────────────────────────────────────

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

// ─── Item card HTML ────────────────────────────────────────────────────────────

function renderCard(item: FeedItem): string {
  const badge = getBadge(item.sourceType);
  const description = truncateText(item.description ?? '', 200);
  const schema = buildSchema(item);
  const thumbnailHtml = item.thumbnail
    ? `<img class="card-thumb" src="${escapeAttr(item.thumbnail)}" alt="${escapeAttr(item.title)}" loading="lazy">`
    : `<div class="card-thumb card-thumb-placeholder">${badge.label[0] ?? '?'}</div>`;

  return `
    <article class="feed-card">
      <script type="application/ld+json">${JSON.stringify(schema)}</script>
      <a class="card-link" href="${escapeAttr(item.link)}" target="_blank" rel="noopener noreferrer">
        <div class="card-media">
          ${thumbnailHtml}
          <span class="card-badge" style="background:${badge.bg}">${escapeHtml(badge.label)}</span>
        </div>
        <div class="card-body">
          <h2 class="card-title">${escapeHtml(item.title)}</h2>
          ${description ? `<p class="card-description">${escapeHtml(description)}</p>` : ''}
          <footer class="card-meta">
            ${item.author ? `<span class="card-author">${escapeHtml(item.author)}</span>` : ''}
            <time class="card-date" datetime="${item.pubDate.toISOString()}">${formatDate(item.pubDate)}</time>
          </footer>
        </div>
      </a>
    </article>`;
}

// ─── HTML escape helpers ───────────────────────────────────────────────────────

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function escapeAttr(str: string): string {
  return str.replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

// ─── Full page template ────────────────────────────────────────────────────────

function renderPage(
  items: FeedItem[],
  config: AppConfig,
  overrides?: { title?: string; description?: string; feedLink?: string },
): string {
  const pageTitle = overrides?.title ?? config.feedTitle;
  const pageDescription = overrides?.description ?? config.feedDescription;
  const feedLink = overrides?.feedLink ?? config.feedLink;
  const cards = items.map(renderCard).join('\n');
  const generatedAt = new Date().toISOString();

  return `<!DOCTYPE html>
<html lang="${config.feedLanguage}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="index, follow">
  <meta name="generator" content="RssSuperFeed/1.0">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeAttr(pageDescription)}">
  <link rel="alternate" type="application/rss+xml" title="${escapeAttr(pageTitle)}" href="${escapeAttr(feedLink)}/feed.xml">
  <link rel="alternate" type="application/atom+xml" title="${escapeAttr(pageTitle)}" href="${escapeAttr(feedLink)}/feed.atom">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, sans-serif;
      background: #f5f5f5;
      color: #212121;
      line-height: 1.5;
    }

    .feed-header {
      background: #fff;
      border-bottom: 1px solid #e0e0e0;
      padding: 24px 20px;
      text-align: center;
    }
    .feed-header h1 { font-size: 1.6rem; font-weight: 700; margin-bottom: 6px; }
    .feed-header p { color: #616161; font-size: 0.95rem; }

    .feed-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 20px;
      padding: 24px 20px;
      max-width: 1400px;
      margin: 0 auto;
    }

    .feed-card {
      background: #fff;
      border-radius: 8px;
      box-shadow: 0 1px 4px rgba(0,0,0,.1);
      overflow: hidden;
      transition: box-shadow 0.2s;
    }
    .feed-card:hover { box-shadow: 0 4px 16px rgba(0,0,0,.15); }

    .card-link {
      display: flex;
      flex-direction: column;
      text-decoration: none;
      color: inherit;
      height: 100%;
    }

    .card-media { position: relative; background: #e0e0e0; }

    .card-thumb {
      width: 100%;
      aspect-ratio: 16/9;
      object-fit: cover;
      display: block;
    }
    .card-thumb-placeholder {
      width: 100%;
      aspect-ratio: 16/9;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 3rem;
      font-weight: 700;
      color: #9e9e9e;
      background: #eeeeee;
    }

    .card-badge {
      position: absolute;
      top: 8px;
      left: 8px;
      color: #fff;
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      padding: 3px 8px;
      border-radius: 4px;
    }

    .card-body {
      padding: 16px;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .card-title {
      font-size: 0.95rem;
      font-weight: 600;
      line-height: 1.4;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .card-description {
      font-size: 0.85rem;
      color: #616161;
      flex: 1;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .card-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 0.78rem;
      color: #9e9e9e;
      margin-top: auto;
    }

    .card-author {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 60%;
    }

    .card-date { white-space: nowrap; }

    .feed-footer {
      text-align: center;
      padding: 24px 20px;
      font-size: 0.8rem;
      color: #9e9e9e;
      border-top: 1px solid #e0e0e0;
    }
    .feed-footer a { color: #616161; }

    @media (max-width: 400px) {
      .feed-grid { padding: 12px; gap: 12px; }
    }
  </style>
</head>
<body>
  <header class="feed-header">
    <h1>${escapeHtml(pageTitle)}</h1>
    <p>${escapeHtml(pageDescription)}</p>
  </header>
  <main class="feed-grid">
    ${cards}
  </main>
  <footer class="feed-footer">
    <p>
      ${items.length} items &mdash;
      Generated ${new Date(generatedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} &mdash;
      <a href="${escapeAttr(feedLink)}/feed.xml" rel="noopener">RSS</a> &middot;
      <a href="${escapeAttr(feedLink)}/feed.atom" rel="noopener">Atom</a>
    </p>
  </footer>
</body>
</html>`;
}

// ─── Public API ────────────────────────────────────────────────────────────────

/**
 * Generate the HTML embed page and write to {outputDir}/feed.html.
 *
 * @param items     - Composed feed items
 * @param config    - App config
 * @param outputDir - Directory to write output to (created if needed). Defaults to config.outputDir.
 * @param overrides - Optional per-feed title/description/feedLink overrides, injected into page <title> and <h1>
 */
export async function generateHtml(
  items: FeedItem[],
  config: AppConfig,
  outputDir?: string,
  overrides?: { title?: string; description?: string; feedLink?: string },
): Promise<string> {
  const dir = outputDir ?? config.outputDir;
  await fs.mkdir(dir, { recursive: true });

  const html = renderPage(items, config, overrides);

  const outputPath = path.join(dir, 'feed.html');
  await fs.writeFile(outputPath, html, 'utf-8');
  log('info', `[html-generator] Wrote HTML page to ${outputPath} (${items.length} items)`);

  return outputPath;
}

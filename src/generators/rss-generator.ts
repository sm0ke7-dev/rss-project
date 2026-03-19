// src/generators/rss-generator.ts
// Converts the final FeedItem[] into a valid RSS 2.0 XML string using the `feed` library.
// Also produces the Atom 1.0 output since both share the same Feed object.

import { Feed } from 'feed';
import fs from 'fs/promises';
import path from 'path';
import type { FeedItem, AppConfig } from '../types.js';
import { log } from '../logger.js';
import { truncateText } from '../sanitizer.js';

/**
 * Build a Feed object from the composite FeedItem[] and AppConfig.
 * Returns the Feed instance so both rss2() and atom1() can be called from one object.
 *
 * @param items     - Composed feed items
 * @param config    - App config (title, link, etc.)
 * @param overrides - Optional per-feed overrides (title, description, feedLink) for multi-feed
 */
export function buildFeedObject(
  items: FeedItem[],
  config: AppConfig,
  overrides?: { title?: string; description?: string; feedLink?: string },
): Feed {
  const title = overrides?.title ?? config.feedTitle;
  const description = overrides?.description ?? config.feedDescription;
  const feedLink = overrides?.feedLink ?? config.feedLink;

  const feed = new Feed({
    title,
    description,
    id: feedLink,
    link: feedLink,
    language: config.feedLanguage,
    image: config.feedImageUrl,
    favicon: config.feedImageUrl,
    copyright: `All rights reserved ${new Date().getFullYear()}`,
    updated: new Date(), // lastBuildDate — always set to current run time
    generator: 'RssSuperFeed/1.0',
    feedLinks: {
      atom: `${feedLink}/feed.atom`,
      rss: `${feedLink}/feed.xml`,
    },
  });

  for (const item of items) {
    const plainDescription = truncateText(item.description ?? '', 300);

    feed.addItem({
      title: item.title,
      id: item.link,       // Use canonical URL as guid (isPermaLink=true)
      link: item.link,
      date: item.pubDate,
      description: plainDescription || item.title,
      content: item.description,
      author: item.author ? [{ name: item.author }] : undefined,
      image: item.thumbnail
        ? { url: item.thumbnail, title: item.title }
        : undefined,
      category: item.categories?.map(c => ({ name: c })),
      // Enclosure for PDF documents
      ...(item.media?.type === 'document' && item.media.url
        ? {
            enclosure: {
              url: item.media.url,
              type: item.media.mimeType ?? 'application/pdf',
              length: 0,
            },
          }
        : {}),
    });
  }

  return feed;
}

/**
 * Generate RSS 2.0 XML and write to {outputDir}/feed.xml.
 *
 * @param items     - Composed feed items
 * @param config    - App config
 * @param outputDir - Directory to write output to (created if needed). Defaults to config.outputDir.
 * @param overrides - Optional per-feed title/description/feedLink overrides
 */
export async function generateRss(
  items: FeedItem[],
  config: AppConfig,
  outputDir?: string,
  overrides?: { title?: string; description?: string; feedLink?: string },
): Promise<string> {
  const dir = outputDir ?? config.outputDir;
  await fs.mkdir(dir, { recursive: true });

  const feed = buildFeedObject(items, config, overrides);
  const xml = feed.rss2();

  const outputPath = path.join(dir, 'feed.xml');
  await fs.writeFile(outputPath, xml, 'utf-8');
  log('info', `[rss-generator] Wrote RSS 2.0 feed to ${outputPath} (${items.length} items)`);

  return outputPath;
}

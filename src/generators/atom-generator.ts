// src/generators/atom-generator.ts
// Generates Atom 1.0 XML output using the same Feed object as the RSS generator.

import fs from 'fs/promises';
import path from 'path';
import { buildFeedObject } from './rss-generator.js';
import type { FeedItem, AppConfig } from '../types.js';
import { log } from '../logger.js';

/**
 * Generate Atom 1.0 XML and write to {outputDir}/feed.atom.
 *
 * @param items     - Composed feed items
 * @param config    - App config
 * @param outputDir - Directory to write output to (created if needed). Defaults to config.outputDir.
 * @param overrides - Optional per-feed title/description/feedLink overrides
 */
export async function generateAtom(
  items: FeedItem[],
  config: AppConfig,
  outputDir?: string,
  overrides?: { title?: string; description?: string; feedLink?: string },
): Promise<string> {
  const dir = outputDir ?? config.outputDir;
  await fs.mkdir(dir, { recursive: true });

  const feed = buildFeedObject(items, config, overrides);
  const xml = feed.atom1();

  const outputPath = path.join(dir, 'feed.atom');
  await fs.writeFile(outputPath, xml, 'utf-8');
  log('info', `[atom-generator] Wrote Atom 1.0 feed to ${outputPath} (${items.length} items)`);

  return outputPath;
}

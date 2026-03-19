// src/db/migrate-from-yaml.ts
// Migration script: imports sources.yaml and static-items.json into SQLite.
// Idempotent — safe to run multiple times. Checks slug uniqueness before inserting.
//
// Usage:
//   npx ts-node src/db/migrate-from-yaml.ts
//   npm run migrate

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { getDb } from './connection.js';
import { ensureSchema } from './schema.js';
import { getSourceBySlug, createSource } from './sources.js';
import { getStaticItemBySlug, createStaticItem } from './static-items.js';
import { setSetting } from './settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const CONFIG_DIR = path.join(PROJECT_ROOT, 'config');

// ─── YAML source shape (from sources.yaml) ────────────────────────────────────

interface YamlSource {
  id: string;
  type: string;
  label: string;
  category: string;
  url?: string;
  channelId?: string;
  playlistId?: string;
  soundcloudUserId?: string;
  active: boolean;
  ttlMinutes: number;
  maxItems?: number;
}

interface YamlSourceFile {
  sources: YamlSource[];
}

// ─── Static items shape (from static-items.json) ─────────────────────────────

interface JsonStaticItem {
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
}

interface JsonStaticItemsFile {
  items: JsonStaticItem[];
}

// ─── App settings shape (from app.yaml) ──────────────────────────────────────

interface YamlAppConfig {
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

// ─── Migration function ───────────────────────────────────────────────────────

export async function migrateFromYaml(): Promise<{ sourcesMigrated: number; staticItemsMigrated: number }> {
  const db = getDb();

  console.log('[migrate] Initializing schema...');
  ensureSchema(db);
  console.log('[migrate] Schema ready.');

  let sourcesMigrated = 0;
  let sourcesSkipped = 0;

  // ── Migrate sources.yaml ──────────────────────────────────────────────────
  const sourcesPath = path.join(CONFIG_DIR, 'sources.yaml');
  if (fs.existsSync(sourcesPath)) {
    console.log(`[migrate] Reading ${sourcesPath}...`);
    const raw = fs.readFileSync(sourcesPath, 'utf-8');
    const parsed = yaml.load(raw) as YamlSourceFile;
    const sources = parsed?.sources ?? [];

    console.log(`[migrate] Found ${sources.length} sources in sources.yaml`);

    for (const src of sources) {
      const existing = getSourceBySlug(db, src.id);
      if (existing) {
        console.log(`[migrate]   SKIP source "${src.id}" (already exists)`);
        sourcesSkipped++;
        continue;
      }

      createSource(db, {
        slug: src.id,
        label: src.label,
        type: src.type,
        category: src.category,
        scope: 'global',
        url: src.url ?? null,
        channel_id: src.channelId ?? null,
        playlist_id: src.playlistId ?? null,
        soundcloud_user_id: src.soundcloudUserId ?? null,
        active: src.active,
        ttl_minutes: src.ttlMinutes,
        max_items: src.maxItems ?? null,
      });

      console.log(`[migrate]   INSERT source "${src.id}"`);
      sourcesMigrated++;
    }
  } else {
    console.log(`[migrate] No sources.yaml found at ${sourcesPath} — skipping`);
  }

  // ── Migrate static-items.json ─────────────────────────────────────────────
  let staticItemsMigrated = 0;
  let staticItemsSkipped = 0;

  const staticPath = path.join(CONFIG_DIR, 'static-items.json');
  if (fs.existsSync(staticPath)) {
    console.log(`[migrate] Reading ${staticPath}...`);
    const raw = fs.readFileSync(staticPath, 'utf-8');
    const parsed = JSON.parse(raw) as JsonStaticItemsFile;
    const items = parsed?.items ?? [];

    console.log(`[migrate] Found ${items.length} static items in static-items.json`);

    for (const item of items) {
      const existing = getStaticItemBySlug(db, item.id);
      if (existing) {
        console.log(`[migrate]   SKIP static item "${item.id}" (already exists)`);
        staticItemsSkipped++;
        continue;
      }

      createStaticItem(db, {
        slug: item.id,
        title: item.title,
        url: item.url,
        author: item.author,
        pub_date: item.pubDate,
        description: item.description ?? null,
        categories: item.categories ?? null,
        thumbnail: item.thumbnail ?? null,
        status: item.status ?? 'active',
        scope: 'global',
        added_at: item.addedAt,
      });

      console.log(`[migrate]   INSERT static item "${item.id}"`);
      staticItemsMigrated++;
    }
  } else {
    console.log(`[migrate] No static-items.json found at ${staticPath} — skipping`);
  }

  // ── Migrate app.yaml settings ─────────────────────────────────────────────
  const appYamlPath = path.join(CONFIG_DIR, 'app.yaml');
  if (fs.existsSync(appYamlPath)) {
    console.log(`[migrate] Reading ${appYamlPath}...`);
    const raw = fs.readFileSync(appYamlPath, 'utf-8');
    const config = yaml.load(raw) as YamlAppConfig;

    if (config.feed?.title) setSetting(db, 'feed.title', config.feed.title);
    if (config.feed?.description) setSetting(db, 'feed.description', config.feed.description);
    if (config.feed?.link) setSetting(db, 'feed.link', config.feed.link);
    if (config.feed?.imageUrl) setSetting(db, 'feed.imageUrl', config.feed.imageUrl);
    if (config.feed?.language) setSetting(db, 'feed.language', config.feed.language);
    if (config.aggregation?.maxFeedItems !== undefined)
      setSetting(db, 'aggregation.maxFeedItems', String(config.aggregation.maxFeedItems));
    if (config.aggregation?.fetchConcurrency !== undefined)
      setSetting(db, 'aggregation.fetchConcurrency', String(config.aggregation.fetchConcurrency));
    if (config.aggregation?.cronSchedule)
      setSetting(db, 'aggregation.cronSchedule', config.aggregation.cronSchedule);
    if (config.websub?.ping !== undefined)
      setSetting(db, 'websub.ping', String(config.websub.ping));
    if (config.websub?.hubUrl) setSetting(db, 'websub.hubUrl', config.websub.hubUrl);
    if (config.server?.port !== undefined)
      setSetting(db, 'server.port', String(config.server.port));

    console.log('[migrate] Settings imported from app.yaml');
  } else {
    console.log(`[migrate] No app.yaml found at ${appYamlPath} — skipping settings migration`);
  }

  console.log('');
  console.log(`[migrate] ✓ Migrated ${sourcesMigrated} sources (${sourcesSkipped} skipped)`);
  console.log(`[migrate] ✓ Migrated ${staticItemsMigrated} static items (${staticItemsSkipped} skipped)`);
  console.log('[migrate] Done.');

  return { sourcesMigrated, staticItemsMigrated };
}

// ─── Run as script ────────────────────────────────────────────────────────────

// When executed directly (not imported)
const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
  : false;

if (isMain) {
  migrateFromYaml()
    .then(({ sourcesMigrated, staticItemsMigrated }) => {
      console.log(`\nSummary: Migrated ${sourcesMigrated} sources, ${staticItemsMigrated} static items`);
      process.exit(0);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[migrate] FATAL: ${message}`);
      process.exit(1);
    });
}

// src/db/schema.ts
// Idempotent schema initialization. Call ensureSchema() on startup.
// Uses CREATE TABLE IF NOT EXISTS so it's safe to re-run.

import type Database from 'better-sqlite3';

export function ensureSchema(db: Database.Database): void {
  db.exec(`
    -- ── offices ─────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS offices (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      slug        TEXT    NOT NULL UNIQUE,
      name        TEXT    NOT NULL,
      city        TEXT    NOT NULL,
      state       TEXT    NOT NULL,
      phone       TEXT,
      active      INTEGER NOT NULL DEFAULT 1,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_offices_slug ON offices(slug);
    CREATE INDEX IF NOT EXISTS idx_offices_active ON offices(active);

    -- ── services ─────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS services (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      slug        TEXT    NOT NULL UNIQUE,
      name        TEXT    NOT NULL,
      description TEXT,
      active      INTEGER NOT NULL DEFAULT 1,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_services_slug ON services(slug);

    -- ── sources ──────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS sources (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      slug                  TEXT    NOT NULL UNIQUE,
      label                 TEXT    NOT NULL,
      type                  TEXT    NOT NULL,
      category              TEXT    NOT NULL,
      scope                 TEXT    NOT NULL DEFAULT 'global'
                                    CHECK(scope IN ('global','service','office','office-service')),
      office_id             INTEGER REFERENCES offices(id) ON DELETE SET NULL,
      service_id            INTEGER REFERENCES services(id) ON DELETE SET NULL,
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
      created_at            TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at            TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sources_slug ON sources(slug);
    CREATE INDEX IF NOT EXISTS idx_sources_scope ON sources(scope);
    CREATE INDEX IF NOT EXISTS idx_sources_office_id ON sources(office_id);
    CREATE INDEX IF NOT EXISTS idx_sources_service_id ON sources(service_id);
    CREATE INDEX IF NOT EXISTS idx_sources_active ON sources(active);

    -- ── static_items ─────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS static_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      slug        TEXT    NOT NULL UNIQUE,
      title       TEXT    NOT NULL,
      url         TEXT    NOT NULL,
      author      TEXT    NOT NULL,
      pub_date    TEXT    NOT NULL,
      description TEXT,
      categories  TEXT,
      thumbnail   TEXT,
      status      TEXT    NOT NULL DEFAULT 'active'
                          CHECK(status IN ('active','inactive')),
      scope       TEXT    NOT NULL DEFAULT 'global'
                          CHECK(scope IN ('global','service','office','office-service')),
      office_id   INTEGER REFERENCES offices(id) ON DELETE SET NULL,
      service_id  INTEGER REFERENCES services(id) ON DELETE SET NULL,
      added_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_static_items_slug ON static_items(slug);
    CREATE INDEX IF NOT EXISTS idx_static_items_scope ON static_items(scope);
    CREATE INDEX IF NOT EXISTS idx_static_items_office_id ON static_items(office_id);
    CREATE INDEX IF NOT EXISTS idx_static_items_service_id ON static_items(service_id);
    CREATE INDEX IF NOT EXISTS idx_static_items_status ON static_items(status);

    -- ── feed_runs ─────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS feed_runs (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      office_id     INTEGER REFERENCES offices(id) ON DELETE SET NULL,
      service_id    INTEGER REFERENCES services(id) ON DELETE SET NULL,
      started_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      completed_at  TEXT,
      total_items   INTEGER,
      status        TEXT    NOT NULL DEFAULT 'running'
                            CHECK(status IN ('running','success','error')),
      error_message TEXT,
      created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_feed_runs_office_id ON feed_runs(office_id);
    CREATE INDEX IF NOT EXISTS idx_feed_runs_service_id ON feed_runs(service_id);
    CREATE INDEX IF NOT EXISTS idx_feed_runs_started_at ON feed_runs(started_at);
    CREATE INDEX IF NOT EXISTS idx_feed_runs_status ON feed_runs(status);

    -- ── feed_items_cache ──────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS feed_items_cache (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id       INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
      item_guid       TEXT    NOT NULL,
      title           TEXT,
      link            TEXT,
      pub_date        TEXT,
      description     TEXT,
      author          TEXT,
      thumbnail       TEXT,
      categories      TEXT,
      raw_json        TEXT,
      fetched_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(source_id, item_guid)
    );

    CREATE INDEX IF NOT EXISTS idx_feed_items_cache_source_id ON feed_items_cache(source_id);
    CREATE INDEX IF NOT EXISTS idx_feed_items_cache_fetched_at ON feed_items_cache(fetched_at);

    -- ── settings ──────────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS settings (
      key         TEXT PRIMARY KEY,
      value       TEXT NOT NULL,
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // ── Seed services ────────────────────────────────────────────────────────────
  const seedService = db.prepare(`
    INSERT OR IGNORE INTO services (slug, name, description)
    VALUES (:slug, :name, :description)
  `);

  const services = [
    { slug: 'wildlife-removal', name: 'Wildlife Removal', description: 'General wildlife removal services' },
    { slug: 'raccoon-removal', name: 'Raccoon Removal', description: 'Raccoon trapping, exclusion, and removal' },
    { slug: 'squirrel-removal', name: 'Squirrel Removal', description: 'Squirrel trapping, exclusion, and removal' },
    { slug: 'bat-removal', name: 'Bat Removal', description: 'Bat exclusion and colony management' },
  ];

  for (const svc of services) {
    seedService.run(svc);
  }

  // ── Seed default settings ────────────────────────────────────────────────────
  const seedSetting = db.prepare(`
    INSERT OR IGNORE INTO settings (key, value)
    VALUES (:key, :value)
  `);

  const defaults = [
    { key: 'feed.title', value: 'RSS Super Feed' },
    { key: 'feed.description', value: 'Curated content from trusted YouTube channels, industry RSS feeds, and authoritative documents' },
    { key: 'feed.link', value: 'https://example.com' },
    { key: 'feed.language', value: 'en-us' },
    { key: 'aggregation.maxFeedItems', value: '50' },
    { key: 'aggregation.fetchConcurrency', value: '5' },
    { key: 'aggregation.cronSchedule', value: '0 * * * *' },
    { key: 'websub.ping', value: 'false' },
    { key: 'websub.hubUrl', value: 'https://pubsubhubbub.appspot.com/' },
    { key: 'server.port', value: '3000' },
  ];

  for (const setting of defaults) {
    seedSetting.run(setting);
  }
}

// src/server.ts
// Express server that serves generated output files with correct HTTP headers.
// Phase B: DB-aware startup, multi-feed public routes, admin UI.

import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadConfig } from './config/loader.js';
import { startScheduler } from './scheduler.js';
import { log } from './logger.js';
import { createApiRouter } from './api-routes.js';
import { getDb } from './db/connection.js';
import { ensureSchema } from './db/schema.js';
import { migrateFromYaml } from './db/migrate-from-yaml.js';
import { getAllSettings } from './db/settings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const CLIENT_DIST = path.join(PROJECT_ROOT, 'client', 'dist');

const app = express();

// ─── Initialize DB and load config ────────────────────────────────────────────

let config;

try {
  // Initialize DB schema and migrate YAML data (idempotent — safe to always run)
  const db = getDb();
  ensureSchema(db);
  log('info', '[server] DB schema initialized');

  await migrateFromYaml();
  log('info', '[server] YAML migration complete');

  // Load DB settings to merge with app.yaml
  const dbSettings = getAllSettings(db);

  // Load config with DB settings merged in
  ({ appConfig: config } = loadConfig(dbSettings));
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  // eslint-disable-next-line no-console
  console.error(`[server] Fatal: Failed to initialize: ${message}`);
  process.exit(1);
}

const OUTPUT_DIR = config.outputDir;

// ─── Management API ────────────────────────────────────────────────────────────

app.use('/api', createApiRouter(config));

// ─── Per-office/service feed routes ───────────────────────────────────────────

// GET /:officeSlug/:serviceSlug/feed.xml
app.get('/:officeSlug/:serviceSlug/feed.xml', (req, res) => {
  const { officeSlug, serviceSlug } = req.params;
  const feedPath = path.join(OUTPUT_DIR, officeSlug, serviceSlug, 'feed.xml');
  if (!fs.existsSync(feedPath)) {
    res.status(503).json({ error: 'Feed not yet generated — run aggregation first' });
    return;
  }
  res.set('Content-Type', 'application/rss+xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.sendFile(feedPath);
});

// GET /:officeSlug/:serviceSlug/feed.atom
app.get('/:officeSlug/:serviceSlug/feed.atom', (req, res) => {
  const { officeSlug, serviceSlug } = req.params;
  const feedPath = path.join(OUTPUT_DIR, officeSlug, serviceSlug, 'feed.atom');
  if (!fs.existsSync(feedPath)) {
    res.status(503).json({ error: 'Feed not yet generated — run aggregation first' });
    return;
  }
  res.set('Content-Type', 'application/atom+xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.sendFile(feedPath);
});

// GET /:officeSlug/:serviceSlug/feed.html
app.get('/:officeSlug/:serviceSlug/feed.html', (req, res) => {
  const { officeSlug, serviceSlug } = req.params;
  const feedPath = path.join(OUTPUT_DIR, officeSlug, serviceSlug, 'feed.html');
  if (!fs.existsSync(feedPath)) {
    res.status(503).json({ error: 'Feed not yet generated — run aggregation first' });
    return;
  }
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.set('X-Robots-Tag', 'index, follow');
  res.sendFile(feedPath);
});

// ─── Legacy root feed routes ───────────────────────────────────────────────────

// RSS 2.0 feed (legacy)
app.get('/feed.xml', (req, res) => {
  const feedPath = path.join(OUTPUT_DIR, 'feed.xml');
  if (!fs.existsSync(feedPath)) {
    res.status(503).json({ error: 'Feed not yet generated — first aggregation run is in progress' });
    return;
  }
  res.set('Content-Type', 'application/rss+xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.sendFile(feedPath);
});

// Atom 1.0 feed (legacy)
app.get('/feed.atom', (req, res) => {
  const feedPath = path.join(OUTPUT_DIR, 'feed.atom');
  if (!fs.existsSync(feedPath)) {
    res.status(503).json({ error: 'Feed not yet generated — first aggregation run is in progress' });
    return;
  }
  res.set('Content-Type', 'application/atom+xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.sendFile(feedPath);
});

// HTML embed page (legacy)
app.get('/feed.html', (req, res) => {
  const feedPath = path.join(OUTPUT_DIR, 'feed.html');
  if (!fs.existsSync(feedPath)) {
    res.status(503).json({ error: 'Feed not yet generated — first aggregation run is in progress' });
    return;
  }
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600');
  res.set('X-Robots-Tag', 'index, follow');
  res.sendFile(feedPath);
});

// ─── Health check endpoint ─────────────────────────────────────────────────────

app.get('/health', (req, res) => {
  let dbStatus = 'ok';
  let lastRunAt: string | null = null;

  try {
    const db = getDb();
    // Test DB connectivity with a simple query
    db.prepare('SELECT 1').get();

    // Get last completed run timestamp
    const lastRun = db.prepare(
      `SELECT completed_at FROM feed_runs WHERE status = 'success' ORDER BY completed_at DESC LIMIT 1`,
    ).get() as { completed_at: string } | undefined;
    lastRunAt = lastRun?.completed_at ?? null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    dbStatus = `error: ${message}`;
  }

  const feedReady = fs.existsSync(path.join(OUTPUT_DIR, 'feed.xml')) ||
    fs.readdirSync(OUTPUT_DIR).some(officeDir => {
      try {
        return fs.readdirSync(path.join(OUTPUT_DIR, officeDir)).some(svcDir =>
          fs.existsSync(path.join(OUTPUT_DIR, officeDir, svcDir, 'feed.xml')),
        );
      } catch {
        return false;
      }
    });

  res.json({
    status: dbStatus === 'ok' ? (feedReady ? 'ok' : 'initializing') : 'degraded',
    db: dbStatus,
    lastRunAt,
    feedReady,
    cronSchedule: config.cronSchedule,
  });
});

// Static files from output directory
app.use(express.static(OUTPUT_DIR));

// ─── Serve React admin UI ──────────────────────────────────────────────────────

if (fs.existsSync(CLIENT_DIST)) {
  app.use('/admin', express.static(CLIENT_DIST));
  // SPA fallback — any /admin/* route returns index.html
  app.get('/admin/*', (_req, res) => {
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
  log('info', `[server] Serving admin UI from ${CLIENT_DIST}`);
}

// Root redirect — if client dist exists, go to admin, otherwise feed.html
app.get('/', (_req, res) => {
  if (fs.existsSync(CLIENT_DIST)) {
    res.redirect('/admin');
  } else {
    res.redirect('/feed.html');
  }
});

// ─── Start server and scheduler ────────────────────────────────────────────────

const PORT = config.port;

app.listen(PORT, () => {
  log('info', `[server] RSS Super Feed server running on http://localhost:${PORT}`);
  log('info', `[server] Feed endpoints: /feed.xml | /feed.atom | /feed.html | /health`);
  log('info', `[server] Per-feed: /:officeSlug/:serviceSlug/feed.xml`);
  log('info', `[server] Admin UI: http://localhost:${PORT}/admin`);
  log('info', `[server] API: http://localhost:${PORT}/api`);

  // Start the aggregation scheduler — runs immediately, then on cron schedule
  startScheduler(config);
});

export default app;

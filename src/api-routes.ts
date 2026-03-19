// src/api-routes.ts
// Phase B: Full REST API for multi-office/service RSS aggregation system.
// Implements all routes from PLAN-v2.md Section 5.

import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { getDb } from './db/connection.js';
import { getAllOffices, getOfficeById, createOffice, updateOffice, deleteOffice } from './db/offices.js';
import { getAllServices, getServiceById, updateService } from './db/services.js';
import { getAllSources, getSourceById, createSource, updateSource, deleteSource } from './db/sources.js';
import { getAllStaticItems, getStaticItemById, createStaticItem, updateStaticItem, deleteStaticItem } from './db/static-items.js';
import { getRecentRuns, getRunById, type FeedRunRowWithNames } from './db/feed-runs.js';
import { getAllSettings, setSetting } from './db/settings.js';
import { resolveSourcesForFeed, resolveStaticItemsForFeed } from './source-resolver.js';
import { getOfficeBySlug } from './db/offices.js';
import { getServiceBySlug } from './db/services.js';
import { runSingleFeed, runAllFeedsForOffice, runAllFeedsForService, runAllFeeds, getSchedulerStatus } from './scheduler.js';
import { log } from './logger.js';
import type { AppConfig, SourceScope } from './types.js';

// ─── Slug generator ──────────────────────────────────────────────────────────

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

// ─── Feed XML item parser (minimal regex) ────────────────────────────────────

function parseFeedXml(xmlContent: string): Array<Record<string, unknown>> {
  const items: Array<Record<string, unknown>> = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRegex.exec(xmlContent)) !== null) {
    const block = match[1] ?? '';
    const get = (tag: string): string => {
      const m = new RegExp(`<${tag}(?:[^>]*)>(?:<!\\[CDATA\\[)?(.*?)(?:\\]\\]>)?<\\/${tag}>`, 's').exec(block);
      return m ? (m[1] ?? '').trim() : '';
    };
    const cats: string[] = [];
    const catRegex = /<category>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/category>/g;
    let catMatch;
    while ((catMatch = catRegex.exec(block)) !== null) {
      if (catMatch[1]) cats.push(catMatch[1].trim());
    }
    items.push({
      title: get('title'),
      link: get('link'),
      pubDate: get('pubDate'),
      description: get('description'),
      author: get('author') || get('dc:creator'),
      category: cats,
    });
  }
  return items;
}

// ─── Transforms ──────────────────────────────────────────────────────────────

function feedRunToCamel(row: FeedRunRowWithNames) {
  const startMs = new Date(row.started_at).getTime();
  const endMs   = row.completed_at ? new Date(row.completed_at).getTime() : null;
  return {
    id:          row.id,
    officeId:    row.office_id,
    serviceId:   row.service_id,
    officeName:  row.office_name  ?? undefined,
    officeSlug:  row.office_slug  ?? undefined,
    serviceName: row.service_name ?? undefined,
    serviceSlug: row.service_slug ?? undefined,
    status:      row.status,
    itemCount:   row.total_items,
    durationMs:  endMs !== null ? endMs - startMs : null,
    error:       row.error_message,
    startedAt:   row.started_at,
    completedAt: row.completed_at,
  };
}

// ─── Route factory ───────────────────────────────────────────────────────────

export function createApiRouter(config: AppConfig): express.Router {
  const router = express.Router();
  router.use(express.json());

  // ════════════════════════════════════════════════════════════════════════════
  // OFFICES
  // ════════════════════════════════════════════════════════════════════════════

  // GET /api/offices
  router.get('/offices', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const offices = getAllOffices(db);
      res.json({ offices });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[api] GET /offices failed: ${message}`);
      res.status(500).json({ error: message });
    }
  });

  // GET /api/offices/:id
  router.get('/offices/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const db = getDb();
      const office = getOfficeById(db, id);
      if (!office) { res.status(404).json({ error: `Office ${id} not found` }); return; }
      res.json({ office });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // POST /api/offices
  router.post('/offices', (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
      const city = typeof body['city'] === 'string' ? body['city'].trim() : '';
      const state = typeof body['state'] === 'string' ? body['state'].trim() : '';

      if (!name || !city || !state) {
        res.status(400).json({ error: 'name, city, and state are required' });
        return;
      }

      const slug = typeof body['slug'] === 'string' && body['slug'].trim()
        ? body['slug'].trim()
        : slugify(`${city} ${state}`);

      const db = getDb();
      const office = createOffice(db, {
        slug,
        name,
        city,
        state,
        phone: typeof body['phone'] === 'string' ? body['phone'] : null,
        active: body['active'] !== false,
      });

      log('info', `[api] POST /offices: created "${office.slug}"`);
      res.status(201).json({ office });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[api] POST /offices failed: ${message}`);
      res.status(500).json({ error: message });
    }
  });

  // PUT /api/offices/:id
  router.put('/offices/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const body = req.body as Record<string, unknown>;
      const db = getDb();
      const office = updateOffice(db, id, {
        slug: typeof body['slug'] === 'string' ? body['slug'] : undefined,
        name: typeof body['name'] === 'string' ? body['name'] : undefined,
        city: typeof body['city'] === 'string' ? body['city'] : undefined,
        state: typeof body['state'] === 'string' ? body['state'] : undefined,
        phone: 'phone' in body ? (body['phone'] as string | null) : undefined,
        active: typeof body['active'] === 'boolean' ? body['active'] : undefined,
      });
      log('info', `[api] PUT /offices/${id}: updated`);
      res.json({ office });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // DELETE /api/offices/:id
  router.delete('/offices/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const db = getDb();
      deleteOffice(db, id);
      log('info', `[api] DELETE /offices/${id}`);
      res.json({ success: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // ════════════════════════════════════════════════════════════════════════════
  // SERVICES
  // ════════════════════════════════════════════════════════════════════════════

  // GET /api/services
  router.get('/services', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const services = getAllServices(db);
      res.json({ services });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // PUT /api/services/:id
  router.put('/services/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const body = req.body as Record<string, unknown>;
      const db = getDb();
      const service = updateService(db, id, {
        slug: typeof body['slug'] === 'string' ? body['slug'] : undefined,
        name: typeof body['name'] === 'string' ? body['name'] : undefined,
        description: 'description' in body ? (body['description'] as string | null) : undefined,
        active: typeof body['active'] === 'boolean' ? body['active'] : undefined,
      });
      log('info', `[api] PUT /services/${id}: updated`);
      res.json({ service });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // ════════════════════════════════════════════════════════════════════════════
  // SOURCES
  // ════════════════════════════════════════════════════════════════════════════

  // GET /api/sources/resolve/:officeId/:serviceId — preview resolved sources
  // NOTE: must come BEFORE /sources/:id to avoid ":id" matching "resolve"
  router.get('/sources/resolve/:officeId/:serviceId', (req: Request, res: Response) => {
    const officeId = parseInt(req.params['officeId'] ?? '', 10);
    const serviceId = parseInt(req.params['serviceId'] ?? '', 10);
    if (isNaN(officeId) || isNaN(serviceId)) {
      res.status(400).json({ error: 'Invalid officeId or serviceId' });
      return;
    }
    try {
      const db = getDb();
      const sources = resolveSourcesForFeed(db, officeId, serviceId);
      const staticItems = resolveStaticItemsForFeed(db, officeId, serviceId);
      res.json({ sources, staticItems });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // GET /api/sources — supports ?scope=global&officeId=1&serviceId=2
  router.get('/sources', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const scope = req.query['scope'] as SourceScope | undefined;
      const officeId = req.query['officeId'] ? parseInt(req.query['officeId'] as string, 10) : undefined;
      const serviceId = req.query['serviceId'] ? parseInt(req.query['serviceId'] as string, 10) : undefined;
      const sources = getAllSources(db, { scope, officeId, serviceId });
      res.json({ sources });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // GET /api/sources/:id
  router.get('/sources/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const db = getDb();
      const source = getSourceById(db, id);
      if (!source) { res.status(404).json({ error: `Source ${id} not found` }); return; }
      res.json({ source });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // POST /api/sources
  router.post('/sources', (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const label = typeof body['label'] === 'string' ? body['label'].trim() : '';
      const type = typeof body['type'] === 'string' ? body['type'] : '';
      const category = typeof body['category'] === 'string' ? body['category'] : '';

      if (!label || !type || !category) {
        res.status(400).json({ error: 'label, type, and category are required' });
        return;
      }

      const slug = typeof body['slug'] === 'string' && body['slug'].trim()
        ? body['slug'].trim()
        : slugify(label) + '-' + Date.now();

      const db = getDb();
      const source = createSource(db, {
        slug,
        label,
        type,
        category,
        scope: (body['scope'] as SourceScope) ?? 'global',
        office_id: typeof body['office_id'] === 'number' ? body['office_id'] : null,
        service_id: typeof body['service_id'] === 'number' ? body['service_id'] : null,
        url: typeof body['url'] === 'string' ? body['url'] : null,
        channel_id: typeof body['channel_id'] === 'string' ? body['channel_id'] : null,
        playlist_id: typeof body['playlist_id'] === 'string' ? body['playlist_id'] : null,
        soundcloud_user_id: typeof body['soundcloud_user_id'] === 'string' ? body['soundcloud_user_id'] : null,
        active: body['active'] !== false,
        ttl_minutes: typeof body['ttl_minutes'] === 'number' ? body['ttl_minutes'] : 60,
        max_items: typeof body['max_items'] === 'number' ? body['max_items'] : null,
      });

      log('info', `[api] POST /sources: created "${source.slug}"`);
      res.status(201).json({ source });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[api] POST /sources failed: ${message}`);
      res.status(500).json({ error: message });
    }
  });

  // PUT /api/sources/:id
  router.put('/sources/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const body = req.body as Record<string, unknown>;
      const db = getDb();
      const source = updateSource(db, id, {
        slug: typeof body['slug'] === 'string' ? body['slug'] : undefined,
        label: typeof body['label'] === 'string' ? body['label'] : undefined,
        type: typeof body['type'] === 'string' ? body['type'] : undefined,
        category: typeof body['category'] === 'string' ? body['category'] : undefined,
        scope: body['scope'] as SourceScope | undefined,
        office_id: 'office_id' in body ? (body['office_id'] as number | null) : undefined,
        service_id: 'service_id' in body ? (body['service_id'] as number | null) : undefined,
        url: 'url' in body ? (body['url'] as string | null) : undefined,
        channel_id: 'channel_id' in body ? (body['channel_id'] as string | null) : undefined,
        playlist_id: 'playlist_id' in body ? (body['playlist_id'] as string | null) : undefined,
        soundcloud_user_id: 'soundcloud_user_id' in body ? (body['soundcloud_user_id'] as string | null) : undefined,
        active: typeof body['active'] === 'boolean' ? body['active'] : undefined,
        ttl_minutes: typeof body['ttl_minutes'] === 'number' ? body['ttl_minutes'] : undefined,
        max_items: 'max_items' in body ? (body['max_items'] as number | null) : undefined,
      });
      log('info', `[api] PUT /sources/${id}: updated`);
      res.json({ source });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // DELETE /api/sources/:id
  router.delete('/sources/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const db = getDb();
      deleteSource(db, id);
      log('info', `[api] DELETE /sources/${id}`);
      res.json({ success: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // ════════════════════════════════════════════════════════════════════════════
  // STATIC ITEMS
  // ════════════════════════════════════════════════════════════════════════════

  // GET /api/static-items — supports ?scope=global&officeId=1&serviceId=2
  router.get('/static-items', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const scope = req.query['scope'] as SourceScope | undefined;
      const officeId = req.query['officeId'] ? parseInt(req.query['officeId'] as string, 10) : undefined;
      const serviceId = req.query['serviceId'] ? parseInt(req.query['serviceId'] as string, 10) : undefined;
      const items = getAllStaticItems(db, { scope, officeId, serviceId });
      res.json({ items });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // GET /api/static-items/:id
  router.get('/static-items/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const db = getDb();
      const item = getStaticItemById(db, id);
      if (!item) { res.status(404).json({ error: `Static item ${id} not found` }); return; }
      res.json({ item });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // POST /api/static-items
  router.post('/static-items', (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const title = typeof body['title'] === 'string' ? body['title'].trim() : '';
      const url = typeof body['url'] === 'string' ? body['url'].trim() : '';
      const author = typeof body['author'] === 'string' ? body['author'].trim() : '';
      const pub_date = typeof body['pub_date'] === 'string' ? body['pub_date'] : '';

      if (!title || !url || !author || !pub_date) {
        res.status(400).json({ error: 'title, url, author, and pub_date are required' });
        return;
      }

      const slug = typeof body['slug'] === 'string' && body['slug'].trim()
        ? body['slug'].trim()
        : slugify(title) + '-' + Date.now();

      const db = getDb();
      const item = createStaticItem(db, {
        slug,
        title,
        url,
        author,
        pub_date,
        description: typeof body['description'] === 'string' ? body['description'] : null,
        categories: Array.isArray(body['categories']) ? (body['categories'] as string[]) : null,
        thumbnail: typeof body['thumbnail'] === 'string' ? body['thumbnail'] : null,
        status: body['status'] === 'inactive' ? 'inactive' : 'active',
        scope: (body['scope'] as SourceScope) ?? 'global',
        office_id: typeof body['office_id'] === 'number' ? body['office_id'] : null,
        service_id: typeof body['service_id'] === 'number' ? body['service_id'] : null,
      });

      log('info', `[api] POST /static-items: created "${item.slug}"`);
      res.status(201).json({ item });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[api] POST /static-items failed: ${message}`);
      res.status(500).json({ error: message });
    }
  });

  // PUT /api/static-items/:id
  router.put('/static-items/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const body = req.body as Record<string, unknown>;
      const db = getDb();
      const item = updateStaticItem(db, id, {
        slug: typeof body['slug'] === 'string' ? body['slug'] : undefined,
        title: typeof body['title'] === 'string' ? body['title'] : undefined,
        url: typeof body['url'] === 'string' ? body['url'] : undefined,
        author: typeof body['author'] === 'string' ? body['author'] : undefined,
        pub_date: typeof body['pub_date'] === 'string' ? body['pub_date'] : undefined,
        description: 'description' in body ? (body['description'] as string | null) : undefined,
        categories: 'categories' in body ? (body['categories'] as string[] | null) : undefined,
        thumbnail: 'thumbnail' in body ? (body['thumbnail'] as string | null) : undefined,
        status: body['status'] === 'active' || body['status'] === 'inactive' ? body['status'] : undefined,
        scope: body['scope'] as SourceScope | undefined,
        office_id: 'office_id' in body ? (body['office_id'] as number | null) : undefined,
        service_id: 'service_id' in body ? (body['service_id'] as number | null) : undefined,
      });
      log('info', `[api] PUT /static-items/${id}: updated`);
      res.json({ item });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // DELETE /api/static-items/:id
  router.delete('/static-items/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const db = getDb();
      deleteStaticItem(db, id);
      log('info', `[api] DELETE /static-items/${id}`);
      res.json({ success: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // ════════════════════════════════════════════════════════════════════════════
  // FEED RUNS
  // ════════════════════════════════════════════════════════════════════════════

  // POST /api/runs — run single feed { officeId, serviceId }
  router.post('/runs', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const officeId = typeof body['officeId'] === 'number' ? body['officeId'] : parseInt(String(body['officeId']), 10);
    const serviceId = typeof body['serviceId'] === 'number' ? body['serviceId'] : parseInt(String(body['serviceId']), 10);

    if (isNaN(officeId) || isNaN(serviceId)) {
      res.status(400).json({ error: 'officeId and serviceId are required numbers' });
      return;
    }

    try {
      log('info', `[api] POST /runs: starting feed (office=${officeId}, service=${serviceId})`);
      const result = await runSingleFeed(config, officeId, serviceId);
      res.json({
        result: {
          ...result,
          startedAt: result.startedAt.toISOString(),
          completedAt: result.completedAt.toISOString(),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[api] POST /runs failed: ${message}`);
      res.status(500).json({ error: message });
    }
  });

  // POST /api/runs/office/:officeId — run all services for one office
  router.post('/runs/office/:officeId', async (req: Request, res: Response) => {
    const officeId = parseInt(req.params['officeId'] ?? '', 10);
    if (isNaN(officeId)) { res.status(400).json({ error: 'Invalid officeId' }); return; }

    try {
      log('info', `[api] POST /runs/office/${officeId}: starting all service feeds`);
      const results = await runAllFeedsForOffice(config, officeId);
      res.json({
        results: results.map(r => ({
          ...r,
          startedAt: r.startedAt.toISOString(),
          completedAt: r.completedAt.toISOString(),
        })),
        count: results.length,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // POST /api/runs/service/:serviceId — run all offices for one service
  router.post('/runs/service/:serviceId', async (req: Request, res: Response) => {
    const serviceId = parseInt(req.params['serviceId'] ?? '', 10);
    if (isNaN(serviceId)) { res.status(400).json({ error: 'Invalid serviceId' }); return; }

    try {
      log('info', `[api] POST /runs/service/${serviceId}: starting all office feeds`);
      const results = await runAllFeedsForService(config, serviceId);
      res.json({
        results: results.map(r => ({
          ...r,
          startedAt: r.startedAt.toISOString(),
          completedAt: r.completedAt.toISOString(),
        })),
        count: results.length,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // POST /api/runs/all — run all feeds async, return acknowledgement immediately
  router.post('/runs/all', (req: Request, res: Response) => {
    const { isRunning } = getSchedulerStatus();
    if (isRunning) {
      res.status(409).json({ error: 'Aggregation already in progress' });
      return;
    }

    // Fire-and-forget — return acknowledgement immediately
    void runAllFeeds(config).then(results => {
      log('info', `[api] POST /runs/all: completed ${results.length} feeds`);
    }).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[api] POST /runs/all: failed: ${message}`);
    });

    res.json({ acknowledged: true, message: 'All feeds queued for processing' });
  });

  // GET /api/runs — list recent runs with optional filters
  router.get('/runs', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const officeId = req.query['officeId'] ? parseInt(req.query['officeId'] as string, 10) : undefined;
      const serviceId = req.query['serviceId'] ? parseInt(req.query['serviceId'] as string, 10) : undefined;
      const limit = req.query['limit'] ? parseInt(req.query['limit'] as string, 10) : 50;
      const rows = getRecentRuns(db, { officeId, serviceId, limit });
      const runs = rows.map(feedRunToCamel);
      res.json({ runs });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // GET /api/runs/:id
  router.get('/runs/:id', (req: Request, res: Response) => {
    const id = parseInt(req.params['id'] ?? '', 10);
    if (isNaN(id)) { res.status(400).json({ error: 'Invalid id' }); return; }
    try {
      const db = getDb();
      const run = getRunById(db, id);
      if (!run) { res.status(404).json({ error: `Run ${id} not found` }); return; }
      res.json({ run });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // ════════════════════════════════════════════════════════════════════════════
  // STATUS & OUTPUT
  // ════════════════════════════════════════════════════════════════════════════

  // GET /api/status
  router.get('/status', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const offices = getAllOffices(db);
      const services = getAllServices(db);
      const sources = getAllSources(db, { });
      const recentRuns = getRecentRuns(db, { limit: 1 });

      const totalOffices = offices.filter(o => o.active).length;
      const totalServices = services.filter(s => s.active).length;
      const totalFeeds = totalOffices * totalServices;
      const activeSources = sources.filter(s => s.active).length;
      const lastRunAt = recentRuns[0]?.completed_at ?? null;
      const { isRunning } = getSchedulerStatus();

      res.json({
        totalOffices,
        totalServices,
        totalFeeds,
        activeSources,
        lastRunAt,
        isRunning,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // GET /api/output/:officeSlug/:serviceSlug/:filename — serve raw file content
  router.get('/output/:officeSlug/:serviceSlug/:filename', (req: Request, res: Response) => {
    const officeSlug = req.params['officeSlug'] ?? '';
    const serviceSlug = req.params['serviceSlug'] ?? '';
    const filename = req.params['filename'] ?? '';
    const allowed = ['feed.xml', 'feed.html', 'feed.atom'];
    if (!allowed.includes(filename)) {
      res.status(400).json({ error: 'Invalid filename. Must be feed.xml, feed.html, or feed.atom' });
      return;
    }

    const filePath = path.join(config.outputDir, officeSlug, serviceSlug, filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not yet generated' });
      return;
    }

    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.sendFile(filePath);
  });

  // GET /api/feed-items/:officeSlug/:serviceSlug — parse items from feed.xml
  router.get('/feed-items/:officeSlug/:serviceSlug', (req: Request, res: Response) => {
    const officeSlug = req.params['officeSlug'] ?? '';
    const serviceSlug = req.params['serviceSlug'] ?? '';
    try {
      const feedPath = path.join(config.outputDir, officeSlug, serviceSlug, 'feed.xml');
      if (!fs.existsSync(feedPath)) {
        res.json({ items: [] });
        return;
      }
      const xmlContent = fs.readFileSync(feedPath, 'utf-8');
      const items = parseFeedXml(xmlContent);
      res.json({ items });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // Legacy: GET /api/feed-items — serve from root output dir
  router.get('/feed-items', (_req: Request, res: Response) => {
    try {
      const feedPath = path.join(config.outputDir, 'feed.xml');
      if (!fs.existsSync(feedPath)) {
        res.json({ items: [] });
        return;
      }
      const xmlContent = fs.readFileSync(feedPath, 'utf-8');
      const items = parseFeedXml(xmlContent);
      res.json({ items });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // Legacy: GET /api/feed-content/:filename — returns raw file content
  router.get('/feed-content/:filename', (req: Request, res: Response) => {
    const filename = req.params['filename'] ?? '';
    const allowed = ['feed.xml', 'feed.html', 'feed.atom'];
    if (!allowed.includes(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const filePath = path.join(config.outputDir, filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not yet generated' });
      return;
    }
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.sendFile(filePath);
  });

  // ════════════════════════════════════════════════════════════════════════════
  // SETTINGS
  // ════════════════════════════════════════════════════════════════════════════

  // GET /api/settings
  router.get('/settings', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const settings = getAllSettings(db);
      res.json({ settings });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // PUT /api/settings/:key
  router.put('/settings/:key', (req: Request, res: Response) => {
    const key = req.params['key'] ?? '';
    if (!key) { res.status(400).json({ error: 'Setting key is required' }); return; }
    try {
      const body = req.body as Record<string, unknown>;
      const value = typeof body['value'] === 'string' ? body['value'] : String(body['value'] ?? '');
      const db = getDb();
      setSetting(db, key, value);
      log('info', `[api] PUT /settings/${key}: updated`);
      res.json({ key, value });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: message });
    }
  });

  // ════════════════════════════════════════════════════════════════════════════
  // LEGACY: keep old /api/run endpoint working
  // ════════════════════════════════════════════════════════════════════════════

  router.post('/run', async (_req: Request, res: Response) => {
    const { isRunning } = getSchedulerStatus();
    if (isRunning) {
      res.status(409).json({ error: 'Aggregation already in progress' });
      return;
    }

    void runAllFeeds(config).then(results => {
      log('info', `[api] POST /run: completed ${results.length} feeds`);
    }).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[api] POST /run: failed: ${message}`);
    });

    res.json({ acknowledged: true, message: 'All feeds queued for processing' });
  });

  return router;
}

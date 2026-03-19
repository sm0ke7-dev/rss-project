// client/src/api.ts
// Centralised fetch wrappers for all API calls — Phase C scoped API.

import type {
  Office,
  Service,
  ScopedSource,
  SourceScope,
  StaticItem,
  FeedRun,
  FeedItem,
  StatusResponse,
} from './types';

const BASE = '/api';

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

async function del(url: string): Promise<void> {
  await json<unknown>(await fetch(url, { method: 'DELETE' }));
}

// ─── Offices ──────────────────────────────────────────────────────────────────

export const officesApi = {
  async getAll(): Promise<Office[]> {
    const r = await json<{ offices: Office[] }>(await fetch(`${BASE}/offices`));
    return r.offices;
  },
  async getById(id: number): Promise<Office> {
    const r = await json<{ office: Office }>(await fetch(`${BASE}/offices/${id}`));
    return r.office;
  },
  async create(data: Partial<Office>): Promise<Office> {
    const r = await json<{ office: Office }>(
      await fetch(`${BASE}/offices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    );
    return r.office;
  },
  async update(id: number, data: Partial<Office>): Promise<Office> {
    const r = await json<{ office: Office }>(
      await fetch(`${BASE}/offices/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    );
    return r.office;
  },
  async delete(id: number): Promise<void> {
    await del(`${BASE}/offices/${id}`);
  },
};

// ─── Services ─────────────────────────────────────────────────────────────────

export const servicesApi = {
  async getAll(): Promise<Service[]> {
    const r = await json<{ services: Service[] }>(await fetch(`${BASE}/services`));
    return r.services;
  },
  async update(id: number, data: Partial<Service>): Promise<Service> {
    const r = await json<{ service: Service }>(
      await fetch(`${BASE}/services/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    );
    return r.service;
  },
};

// ─── Sources (scoped) ─────────────────────────────────────────────────────────

export interface SourceFilter {
  scope?: SourceScope;
  officeId?: number;
  serviceId?: number;
}

export const sourcesApi = {
  async getAll(filter?: SourceFilter): Promise<ScopedSource[]> {
    const q = buildQuery({
      scope: filter?.scope,
      officeId: filter?.officeId,
      serviceId: filter?.serviceId,
    });
    const r = await json<{ sources: ScopedSource[] }>(await fetch(`${BASE}/sources${q}`));
    return r.sources;
  },
  async getById(id: number): Promise<ScopedSource> {
    const r = await json<{ source: ScopedSource }>(await fetch(`${BASE}/sources/${id}`));
    return r.source;
  },
  async create(data: Partial<ScopedSource>): Promise<ScopedSource> {
    const r = await json<{ source: ScopedSource }>(
      await fetch(`${BASE}/sources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    );
    return r.source;
  },
  async update(id: number, data: Partial<ScopedSource>): Promise<ScopedSource> {
    const r = await json<{ source: ScopedSource }>(
      await fetch(`${BASE}/sources/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    );
    return r.source;
  },
  async delete(id: number): Promise<void> {
    await del(`${BASE}/sources/${id}`);
  },
  async resolve(officeId: number, serviceId: number): Promise<ScopedSource[]> {
    const r = await json<{ sources: ScopedSource[] }>(
      await fetch(`${BASE}/sources/resolve/${officeId}/${serviceId}`),
    );
    return r.sources;
  },
};

// ─── Static Items (scoped) ────────────────────────────────────────────────────

export interface StaticItemFilter {
  scope?: SourceScope;
  officeId?: number;
  serviceId?: number;
}

export const staticItemsApi = {
  async getAll(filter?: StaticItemFilter): Promise<StaticItem[]> {
    const q = buildQuery({
      scope: filter?.scope,
      officeId: filter?.officeId,
      serviceId: filter?.serviceId,
    });
    const r = await json<{ items: StaticItem[] }>(await fetch(`${BASE}/static-items${q}`));
    return r.items;
  },
  async create(data: Partial<StaticItem>): Promise<StaticItem> {
    const r = await json<{ item: StaticItem }>(
      await fetch(`${BASE}/static-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    );
    return r.item;
  },
  async update(id: string, data: Partial<StaticItem>): Promise<StaticItem> {
    const r = await json<{ item: StaticItem }>(
      await fetch(`${BASE}/static-items/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    );
    return r.item;
  },
  async delete(id: string): Promise<void> {
    await del(`${BASE}/static-items/${id}`);
  },
};

// ─── Runs ─────────────────────────────────────────────────────────────────────

export interface RecentRunsFilter {
  officeId?: number;
  serviceId?: number;
  limit?: number;
}

export const runsApi = {
  async runFeed(officeId: number, serviceId: number): Promise<FeedRun> {
    return json<FeedRun>(
      await fetch(`${BASE}/run/${officeId}/${serviceId}`, { method: 'POST' }),
    );
  },
  async runOffice(officeId: number): Promise<FeedRun[]> {
    return json<FeedRun[]>(
      await fetch(`${BASE}/run/office/${officeId}`, { method: 'POST' }),
    );
  },
  async runService(serviceId: number): Promise<FeedRun[]> {
    return json<FeedRun[]>(
      await fetch(`${BASE}/run/service/${serviceId}`, { method: 'POST' }),
    );
  },
  async runAll(): Promise<{ total: number }> {
    return json<{ total: number }>(
      await fetch(`${BASE}/run/all`, { method: 'POST' }),
    );
  },
  async getRecent(filter?: RecentRunsFilter): Promise<FeedRun[]> {
    const q = buildQuery({
      officeId: filter?.officeId,
      serviceId: filter?.serviceId,
      limit: filter?.limit,
    });
    const r = await json<{ runs: FeedRun[] }>(await fetch(`${BASE}/runs${q}`));
    return r.runs;
  },
};

// ─── Status ───────────────────────────────────────────────────────────────────

export const statusApi = {
  async get(): Promise<StatusResponse> {
    return json<StatusResponse>(await fetch(`${BASE}/status`));
  },
  async getFeedItems(officeSlug: string, serviceSlug: string): Promise<FeedItem[]> {
    return json<FeedItem[]>(
      await fetch(`${BASE}/feed-items/${officeSlug}/${serviceSlug}`),
    );
  },
  async getOutputFile(officeSlug: string, serviceSlug: string, filename: string): Promise<string> {
    const res = await fetch(`${BASE}/feed-content/${officeSlug}/${serviceSlug}/${filename}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },
};

// ─── Settings ─────────────────────────────────────────────────────────────────

export const settingsApi = {
  async getAll(): Promise<Record<string, string>> {
    return json<Record<string, string>>(await fetch(`${BASE}/settings`));
  },
  async update(key: string, value: string): Promise<void> {
    await json<unknown>(
      await fetch(`${BASE}/settings/${encodeURIComponent(key)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      }),
    );
  },
};

// ─── Legacy feed-content (kept for FeedBrowser) ───────────────────────────────

export async function getFeedContent(filename: 'feed.xml' | 'feed.html' | 'feed.atom'): Promise<string> {
  const res = await fetch(`${BASE}/feed-content/${filename}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

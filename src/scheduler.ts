// src/scheduler.ts
// Multi-office/service cron scheduler for Phase B.
// On each tick: queries all active offices × services, runs feeds with limited concurrency.
// Also exports runSingleFeed, runAllFeedsForOffice, runAllFeedsForService, runAllFeeds.

import { CronJob } from 'cron';
import pLimit from 'p-limit';
import { runFeedAggregation, runAggregation } from './aggregator.js';
import { log } from './logger.js';
import { getDb } from './db/connection.js';
import { getAllOffices } from './db/offices.js';
import { getAllServices } from './db/services.js';
import { createRun, updateRun } from './db/feed-runs.js';
import type { AppConfig, FeedSource, StaticItem, ScopedRunResult } from './types.js';

// Maximum number of feeds to run concurrently
const FEED_CONCURRENCY = 3;

// ─── Single feed runner ────────────────────────────────────────────────────────

export async function runSingleFeed(
  config: AppConfig,
  officeId: number,
  serviceId: number,
): Promise<ScopedRunResult> {
  const db = getDb();

  // Create a feed_runs record
  const runRow = createRun(db, officeId, serviceId);

  try {
    const result = await runFeedAggregation(db, config, officeId, serviceId);

    updateRun(db, runRow.id, {
      completed_at: result.completedAt.toISOString(),
      total_items: result.totalItems,
      status: 'success',
    });

    return { ...result, runId: runRow.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log('error', `[scheduler] Feed run failed (office=${officeId}, service=${serviceId}): ${message}`);

    updateRun(db, runRow.id, {
      completed_at: new Date().toISOString(),
      total_items: 0,
      status: 'error',
      error_message: message,
    });

    throw err;
  }
}

// ─── Batch helpers ─────────────────────────────────────────────────────────────

/**
 * Run all service feeds for a single office, with limited concurrency.
 */
export async function runAllFeedsForOffice(
  config: AppConfig,
  officeId: number,
): Promise<ScopedRunResult[]> {
  const db = getDb();
  const services = getAllServices(db).filter(s => s.active);
  const limit = pLimit(FEED_CONCURRENCY);
  const results: ScopedRunResult[] = [];

  await Promise.all(
    services.map((svc, i) =>
      limit(async () => {
        log('info', `[scheduler] Running feed ${i + 1}/${services.length} for office ${officeId}: ${svc.name}`);
        try {
          const result = await runSingleFeed(config, officeId, svc.id);
          results.push(result);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          log('error', `[scheduler] Feed failed (office=${officeId}, service=${svc.id}): ${message}`);
        }
      }),
    ),
  );

  return results;
}

/**
 * Run feeds for all offices for a single service, with limited concurrency.
 */
export async function runAllFeedsForService(
  config: AppConfig,
  serviceId: number,
): Promise<ScopedRunResult[]> {
  const db = getDb();
  const offices = getAllOffices(db).filter(o => o.active);
  const limit = pLimit(FEED_CONCURRENCY);
  const results: ScopedRunResult[] = [];

  await Promise.all(
    offices.map((off, i) =>
      limit(async () => {
        log('info', `[scheduler] Running feed ${i + 1}/${offices.length} for service ${serviceId}: ${off.name}`);
        try {
          const result = await runSingleFeed(config, off.id, serviceId);
          results.push(result);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          log('error', `[scheduler] Feed failed (office=${off.id}, service=${serviceId}): ${message}`);
        }
      }),
    ),
  );

  return results;
}

/**
 * Run all feeds for all active offices × all active services.
 * Max FEED_CONCURRENCY feeds at a time.
 * Per-feed errors are caught and logged — does NOT abort the full batch.
 */
export async function runAllFeeds(config: AppConfig): Promise<ScopedRunResult[]> {
  const db = getDb();
  const offices = getAllOffices(db).filter(o => o.active);
  const services = getAllServices(db).filter(s => s.active);

  if (offices.length === 0 || services.length === 0) {
    log('warn', '[scheduler] No active offices or services found — nothing to run');
    return [];
  }

  const pairs: Array<{ officeId: number; serviceId: number; label: string }> = [];
  for (const office of offices) {
    for (const service of services) {
      pairs.push({
        officeId: office.id,
        serviceId: service.id,
        label: `${office.name} - ${service.name}`,
      });
    }
  }

  log('info', `[scheduler] Running ${pairs.length} feeds (${offices.length} offices × ${services.length} services)`);

  const limit = pLimit(FEED_CONCURRENCY);
  const results: ScopedRunResult[] = [];

  await Promise.all(
    pairs.map((pair, i) =>
      limit(async () => {
        log('info', `[scheduler] Running feed ${i + 1}/${pairs.length}: ${pair.label}`);
        try {
          const result = await runSingleFeed(config, pair.officeId, pair.serviceId);
          results.push(result);
        } catch (err) {
          // Per-feed failure MUST NOT crash the scheduler batch
          const message = err instanceof Error ? err.message : String(err);
          log('error', `[scheduler] Feed "${pair.label}" failed — continuing: ${message}`);
        }
      }),
    ),
  );

  log('info', `[scheduler] Completed batch: ${results.length}/${pairs.length} feeds succeeded`);
  return results;
}

// ─── Cron scheduler ────────────────────────────────────────────────────────────

let isRunning = false;

export function startScheduler(
  config: AppConfig,
  sources?: FeedSource[],
  staticItems?: StaticItem[],
): void {
  async function run(): Promise<void> {
    if (isRunning) {
      log('warn', '[scheduler] Aggregation already in progress — skipping this tick');
      return;
    }

    isRunning = true;
    try {
      // Try DB-aware multi-feed mode first
      const db = getDb();
      const offices = getAllOffices(db).filter(o => o.active);
      const services = getAllServices(db).filter(s => s.active);

      if (offices.length > 0 && services.length > 0) {
        // Phase B: multi-feed DB mode
        await runAllFeeds(config);
      } else if (sources && staticItems) {
        // Phase A fallback: legacy single-feed mode
        log('info', '[scheduler] No DB offices/services found — running legacy single-feed mode');
        await runAggregation(config, sources, staticItems);
      } else {
        log('warn', '[scheduler] No offices/services in DB and no legacy sources provided — skipping');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('error', `[scheduler] Unexpected error in aggregation run: ${message}`);
    } finally {
      isRunning = false;
    }
  }

  log('info', `[scheduler] Starting — running aggregation immediately, then on schedule: ${config.cronSchedule}`);
  void run();

  const job = new CronJob(
    config.cronSchedule,
    () => { void run(); },
    null,
    true,
    'UTC',
  );

  void job;
}

export function getSchedulerStatus(): { isRunning: boolean } {
  return { isRunning };
}

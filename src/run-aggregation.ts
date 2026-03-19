// src/run-aggregation.ts
// Thin entrypoint for running a single aggregation pass from the command line.
// Usage: npx ts-node --esm src/run-aggregation.ts

import { loadConfig } from './config/loader.js';
import { runAggregation } from './aggregator.js';
import { log } from './logger.js';

async function main(): Promise<void> {
  log('info', '[run-aggregation] Loading config...');

  let appConfig, sources, staticItems;
  try {
    ({ appConfig, sources, staticItems } = loadConfig());
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log('error', `[run-aggregation] Failed to load config: ${message}`);
    process.exit(1);
  }

  log('info', `[run-aggregation] Loaded ${sources.length} sources, ${staticItems.length} static items`);

  const result = await runAggregation(appConfig, sources, staticItems);

  const durationMs = result.completedAt.getTime() - result.startedAt.getTime();
  log('info', `[run-aggregation] Completed in ${durationMs}ms — ${result.totalItems} items in feed`);
  log('info', `[run-aggregation] Output files: ${result.outputFiles.join(', ')}`);

  const failedSources = result.sources.filter(s => s.status === 'error');
  if (failedSources.length > 0) {
    log('warn', `[run-aggregation] ${failedSources.length} source(s) failed:`, {
      sources: failedSources.map(s => ({ id: s.sourceId, error: s.error })),
    });
  }
}

main().catch(err => {
  const message = err instanceof Error ? err.message : String(err);
  // eslint-disable-next-line no-console
  console.error(`[run-aggregation] Fatal error: ${message}`);
  process.exit(1);
});

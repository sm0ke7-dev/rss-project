// src/websub-pinger.ts
// Notifies the WebSub hub that the feed has been updated after each aggregation run.
// WebSub (formerly PubSubHubbub) allows search engines and feed readers to receive
// push notifications instead of polling on a schedule.

import got from 'got';
import { log } from './logger.js';
import type { AppConfig } from './types.js';

/**
 * Send a WebSub publish ping to notify the hub that the feed has been updated.
 *
 * Per spec, this is a POST to the hub URL with:
 *   hub.mode=publish
 *   hub.url=<your feed URL>
 *
 * Never throws — failure is logged and silently skipped.
 */
export async function pingWebSub(config: AppConfig, feedXmlUrl: string): Promise<void> {
  if (!config.pingWebsub) {
    log('info', '[websub] Pinging disabled (config.pingWebsub = false) — skipping');
    return;
  }

  try {
    const response = await got.post(config.websubHubUrl, {
      form: {
        'hub.mode': 'publish',
        'hub.url': feedXmlUrl,
      },
      timeout: { request: 5_000 },
      retry: { limit: 0 }, // Do not retry WebSub pings — one attempt is sufficient
      throwHttpErrors: false,
    });

    if (response.statusCode >= 200 && response.statusCode < 300) {
      log('info', `[websub] Ping sent successfully to ${config.websubHubUrl} for ${feedXmlUrl}`);
    } else {
      log('warn', `[websub] Hub returned HTTP ${response.statusCode}`, { hubUrl: config.websubHubUrl, feedUrl: feedXmlUrl });
    }
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    log('error', `[websub] Failed to ping hub: ${errorMessage}`);
    // Never rethrow — WebSub ping failure must not abort the aggregation run
  }
}

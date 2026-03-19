// src/logger.ts
// Structured, append-only JSON logger.
// Writes newline-delimited JSON to daily log files in the logs/ directory.
// In development (NODE_ENV !== 'production'), also outputs readable text to console.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { RunResult } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

type LogLevel = 'info' | 'warn' | 'error';

/**
 * Resolve the logs directory. Falls back to PROJECT_ROOT/logs if not set.
 * We can't import AppConfig here without circular deps, so we use a simple env variable.
 */
function getLogsDir(): string {
  return path.resolve(PROJECT_ROOT, 'logs');
}

/**
 * Get the path to today's log file: logs/run-YYYY-MM-DD.log
 */
function getTodayLogPath(): string {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  return path.join(getLogsDir(), `run-${today}.log`);
}

/**
 * Ensure the logs directory exists (synchronous — called rarely).
 */
function ensureLogsDir(): void {
  const logsDir = getLogsDir();
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }
}

/**
 * Log a message at the given level.
 * Appends a JSON line to today's log file and optionally prints to console.
 */
export function log(level: LogLevel, message: string, data?: object): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(data ?? {}),
  };

  // Write to file (best-effort — never let logging crash the application)
  try {
    ensureLogsDir();
    fs.appendFileSync(getTodayLogPath(), JSON.stringify(entry) + '\n', 'utf-8');
  } catch {
    // Silently ignore log write failures
  }

  // Console output in development
  if (process.env['NODE_ENV'] !== 'production') {
    const prefix = level === 'error' ? '✗' : level === 'warn' ? '⚠' : '•';
    const dataStr = data ? ` ${JSON.stringify(data)}` : '';
    // eslint-disable-next-line no-console
    console.log(`[${entry.timestamp}] ${prefix} ${message}${dataStr}`);
  }
}

/**
 * Write a structured summary of an aggregation run to the log.
 */
export function logRunResult(result: RunResult): void {
  const durationMs = result.completedAt.getTime() - result.startedAt.getTime();
  const sourcesSummary = result.sources.map(s => ({
    id: s.sourceId,
    status: s.status,
    items: s.itemCount,
    ms: s.durationMs,
    ...(s.error ? { error: s.error } : {}),
  }));

  log('info', 'Aggregation run complete', {
    startedAt: result.startedAt.toISOString(),
    completedAt: result.completedAt.toISOString(),
    durationMs,
    totalItems: result.totalItems,
    sources: sourcesSummary,
    outputFiles: result.outputFiles,
  });
}

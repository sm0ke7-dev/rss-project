// client/src/components/Dashboard.tsx
// Dashboard tab — multi-feed status grid, run controls, recent runs, feed items.

import { useState, useEffect, useCallback } from 'react';
import { runsApi, statusApi } from '../api';
import type { FeedRun, FeedItem, Office, Service } from '../types';
import { CategoryBadge } from './Badge';
import { useFeedContext } from '../context/FeedContext';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function timeAgoMs(iso: string): number {
  return Date.now() - new Date(iso).getTime();
}

type CellStatus = 'ok' | 'stale' | 'error' | 'never';

function getCellStatus(run: FeedRun | undefined): CellStatus {
  if (!run) return 'never';
  if (run.status === 'error') return 'error';
  if (!run.completedAt) return 'never';
  const age = timeAgoMs(run.completedAt);
  if (age > 60 * 60 * 1000) return 'stale';
  return 'ok';
}

const STATUS_ICON: Record<CellStatus, string> = {
  ok:    '✅',
  stale: '⚠️',
  error: '❌',
  never: '⏳',
};

const STATUS_CELL_BG: Record<CellStatus, string> = {
  ok:    'bg-green-50 hover:bg-green-100',
  stale: 'bg-amber-50 hover:bg-amber-100',
  error: 'bg-red-50 hover:bg-red-100',
  never: 'bg-stone-50 hover:bg-stone-100',
};

// ─── Feed Status Grid ─────────────────────────────────────────────────────────

interface StatusGridProps {
  offices: Office[];
  services: Service[];
  recentRuns: FeedRun[];
  onCellClick: (officeId: number, serviceId: number) => void;
  selectedCell: { officeId: number; serviceId: number } | null;
}

function FeedStatusGrid({ offices, services, recentRuns, onCellClick, selectedCell }: StatusGridProps) {
  // Build a lookup: `${officeId}-${serviceId}` → most recent run
  const runMap = new Map<string, FeedRun>();
  for (const run of recentRuns) {
    const key = `${run.officeId}-${run.serviceId}`;
    if (!runMap.has(key)) runMap.set(key, run); // already sorted newest-first
  }

  if (offices.length === 0 || services.length === 0) {
    return (
      <div className="text-stone-400 text-sm py-6 text-center">
        No offices or services configured yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="text-xs border-collapse">
        <thead>
          <tr>
            <th className="text-left py-2 pr-4 font-medium text-stone-500 whitespace-nowrap">Office \ Service</th>
            {services.map(svc => (
              <th key={svc.id} className="py-2 px-2 font-medium text-stone-600 whitespace-nowrap min-w-[100px]">
                {svc.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {offices.map(office => (
            <tr key={office.id}>
              <td className="py-1.5 pr-4 font-medium text-stone-700 whitespace-nowrap">
                {office.city}, {office.state}
              </td>
              {services.map(svc => {
                const key = `${office.id}-${svc.id}`;
                const run = runMap.get(key);
                const cellStatus = getCellStatus(run);
                const isSelected = selectedCell?.officeId === office.id && selectedCell?.serviceId === svc.id;
                return (
                  <td key={svc.id} className="py-1.5 px-2">
                    <button
                      onClick={() => onCellClick(office.id, svc.id)}
                      title={run ? `Last run: ${formatDate(run.startedAt)}\nStatus: ${run.status}` : 'Never run'}
                      className={`w-full rounded-lg py-2 px-1 text-center transition-colors ${STATUS_CELL_BG[cellStatus]} ${isSelected ? 'ring-2 ring-green-600' : ''}`}
                    >
                      <div className="text-base">{STATUS_ICON[cellStatus]}</div>
                      {run?.completedAt && (
                        <div className="text-stone-400 mt-0.5 text-[10px] leading-tight">
                          {new Date(run.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

export function Dashboard() {
  const { offices, services, selectedOffice, selectedService } = useFeedContext();
  const [recentRuns, setRecentRuns] = useState<FeedRun[]>([]);
  const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedCell, setSelectedCell] = useState<{ officeId: number; serviceId: number } | null>(null);

  const loadRuns = useCallback(async () => {
    try {
      const filter: { officeId?: number; serviceId?: number; limit?: number } = { limit: 100 };
      if (selectedOffice) filter.officeId = selectedOffice.id;
      if (selectedService) filter.serviceId = selectedService.id;
      const runs = await runsApi.getRecent(filter);
      setRecentRuns(runs);
    } catch (err) {
      console.error('Failed to load recent runs', err);
    } finally {
      setLoading(false);
    }
  }, [selectedOffice, selectedService]);

  const loadFeedItems = useCallback(async () => {
    if (!selectedOffice || !selectedService) {
      setFeedItems([]);
      return;
    }
    try {
      const items = await statusApi.getFeedItems(selectedOffice.slug, selectedService.slug);
      setFeedItems(items);
    } catch {
      setFeedItems([]);
    }
  }, [selectedOffice, selectedService]);

  useEffect(() => {
    setLoading(true);
    void loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    void loadFeedItems();
  }, [loadFeedItems]);

  // Update cell selection when context changes
  useEffect(() => {
    if (selectedOffice && selectedService) {
      setSelectedCell({ officeId: selectedOffice.id, serviceId: selectedService.id });
    } else {
      setSelectedCell(null);
    }
  }, [selectedOffice, selectedService]);

  const handleRunNow = async () => {
    setRunning(true);
    setRunError('');
    try {
      if (selectedOffice && selectedService) {
        await runsApi.runFeed(selectedOffice.id, selectedService.id);
      } else if (selectedOffice) {
        await runsApi.runOffice(selectedOffice.id);
      } else if (selectedService) {
        await runsApi.runService(selectedService.id);
      } else {
        await runsApi.runAll();
      }
      await loadRuns();
      await loadFeedItems();
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Run failed');
    } finally {
      setRunning(false);
    }
  };

  const handleCellClick = (officeId: number, serviceId: number) => {
    setSelectedCell(prev =>
      prev?.officeId === officeId && prev?.serviceId === serviceId ? null : { officeId, serviceId }
    );
  };

  // Filter recent runs table by selected cell or context
  const filteredRuns = selectedCell
    ? recentRuns.filter(r => r.officeId === selectedCell.officeId && r.serviceId === selectedCell.serviceId)
    : recentRuns;

  const runButtonLabel = () => {
    if (selectedOffice && selectedService) {
      return `Run ${selectedOffice.city} / ${selectedService.name} Feed`;
    }
    if (selectedOffice) {
      const count = services.length;
      return `Run All ${selectedOffice.city} Feeds (${count})`;
    }
    if (selectedService) {
      return `Run All ${selectedService.name} Feeds`;
    }
    return 'Run All Feeds';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-green-700 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Run controls */}
      <div className="bg-white rounded-xl border border-stone-200 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-stone-800">Feed Pipeline</h2>
          <p className="text-sm text-stone-500 mt-0.5">
            {selectedOffice && selectedService
              ? `${selectedOffice.name} — ${selectedService.name}`
              : selectedOffice
                ? `${selectedOffice.name} — all services`
                : selectedService
                  ? `All offices — ${selectedService.name}`
                  : 'All offices and services'}
          </p>
        </div>
        <button
          onClick={handleRunNow}
          disabled={running}
          className="flex items-center gap-2 px-5 py-2.5 bg-green-700 hover:bg-green-800 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {running ? (
            <>
              <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Running…
            </>
          ) : (
            <>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {runButtonLabel()}
            </>
          )}
        </button>
      </div>

      {runError && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          Run failed: {runError}
        </div>
      )}

      {/* Feed Status Grid */}
      <div className="bg-white rounded-xl border border-stone-200 p-6">
        <h3 className="font-semibold text-stone-800 mb-4">Feed Status Grid</h3>
        <FeedStatusGrid
          offices={offices}
          services={services}
          recentRuns={recentRuns}
          onCellClick={handleCellClick}
          selectedCell={selectedCell}
        />
        <div className="flex items-center gap-4 mt-4 text-xs text-stone-500">
          <span>✅ Recent (&lt;1hr)</span>
          <span>⚠️ Stale (&gt;1hr)</span>
          <span>❌ Error</span>
          <span>⏳ Never run</span>
        </div>
      </div>

      {/* Recent Runs */}
      <div className="bg-white rounded-xl border border-stone-200">
        <div className="px-6 py-4 border-b border-stone-100">
          <h3 className="font-semibold text-stone-800">
            Recent Runs
            <span className="ml-2 text-sm font-normal text-stone-500">({filteredRuns.length})</span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 border-b border-stone-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Office</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Service</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Status</th>
                <th className="text-right px-4 py-3 font-medium text-stone-600 hidden sm:table-cell">Items</th>
                <th className="text-right px-4 py-3 font-medium text-stone-600 hidden sm:table-cell">Duration</th>
                <th className="text-right px-4 py-3 font-medium text-stone-600">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredRuns.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-stone-400 text-sm">
                    No runs recorded yet.
                  </td>
                </tr>
              )}
              {filteredRuns.slice(0, 50).map(run => (
                <tr key={run.id} className="hover:bg-stone-50 transition-colors">
                  <td className="px-4 py-3 text-stone-700">{run.officeName ?? `#${run.officeId}`}</td>
                  <td className="px-4 py-3 text-stone-700">{run.serviceName ?? `#${run.serviceId}`}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
                      run.status === 'success' ? 'bg-green-100 text-green-800 border-green-200' :
                      run.status === 'error'   ? 'bg-red-100 text-red-800 border-red-200' :
                      run.status === 'running' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                                                 'bg-stone-100 text-stone-600 border-stone-200'
                    }`}>
                      {run.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-stone-600 hidden sm:table-cell">
                    {run.itemCount ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-stone-500 hidden sm:table-cell">
                    {formatDuration(run.durationMs)}
                  </td>
                  <td className="px-4 py-3 text-right text-stone-400 text-xs">
                    {formatDate(run.startedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Feed Items (only when both office+service selected) */}
      {selectedOffice && selectedService && (
        <div className="bg-white rounded-xl border border-stone-200">
          <div className="px-6 py-4 border-b border-stone-100">
            <h3 className="font-semibold text-stone-800">
              Feed Items — {selectedOffice.city} / {selectedService.name}
              <span className="ml-2 text-sm font-normal text-stone-500">({feedItems.length})</span>
            </h3>
          </div>
          {feedItems.length === 0 ? (
            <div className="px-6 py-12 text-center text-stone-400 text-sm">
              No feed items yet — run this feed to generate items.
            </div>
          ) : (
            <ul className="divide-y divide-stone-50">
              {feedItems.map((item, i) => (
                <li key={i} className="px-6 py-4 hover:bg-stone-50 transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-stone-800 hover:text-green-700 transition-colors line-clamp-1"
                      >
                        {item.title || '(no title)'}
                      </a>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        {item.category[0] && (
                          <CategoryBadge category={item.category[0] as 'brand' | 'authority' | 'freshness'} />
                        )}
                        {item.author && (
                          <span className="text-xs text-stone-500">{item.author}</span>
                        )}
                        {item.pubDate && (
                          <span className="text-xs text-stone-400">{formatDate(item.pubDate)}</span>
                        )}
                      </div>
                    </div>
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-stone-400 hover:text-green-600 transition-colors"
                      aria-label="Open link"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

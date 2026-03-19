// client/src/components/FeedBrowser.tsx
// Output file browser — tree of offices/services + XML/HTML preview.

import { useState, useEffect } from 'react';
import { statusApi, runsApi } from '../api';
import { useFeedContext } from '../context/FeedContext';
import type { Office, Service, FeedRun } from '../types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

// ─── Feed Panel ───────────────────────────────────────────────────────────────

type FileTab = 'xml' | 'html';

interface FeedPanelProps {
  office: Office;
  service: Service;
}

function FeedPanel({ office, service }: FeedPanelProps) {
  const [activeTab, setActiveTab] = useState<FileTab>('xml');
  const [content, setContent] = useState('');
  const [lastRun, setLastRun] = useState<FeedRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const feedUrl = `/${office.slug}/${service.slug}/feed.xml`;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setContent('');
      setError('');
      try {
        // Load last run info
        const runs = await runsApi.getRecent({ officeId: office.id, serviceId: service.id, limit: 1 });
        if (!cancelled) setLastRun(runs[0] ?? null);

        // Load content
        const filename = activeTab === 'xml' ? 'feed.xml' : 'feed.html';
        const text = await statusApi.getOutputFile(office.slug, service.slug, filename);
        if (!cancelled) setContent(text);
      } catch (err) {
        if (!cancelled) {
          setContent('');
          if (err instanceof Error && err.message.includes('404')) {
            setError('not-generated');
          } else {
            setError(err instanceof Error ? err.message : 'Failed to load');
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => { cancelled = true; };
  }, [office, service, activeTab]);

  const handleRun = async () => {
    setRunning(true);
    try {
      const run = await runsApi.runFeed(office.id, service.id);
      setLastRun(run);
      // Reload content
      const filename = activeTab === 'xml' ? 'feed.xml' : 'feed.html';
      const text = await statusApi.getOutputFile(office.slug, service.slug, filename);
      setContent(text);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Run failed');
    } finally {
      setRunning(false);
    }
  };

  const handleCopyUrl = async () => {
    await copyText(`${window.location.protocol}//${window.location.hostname}${feedUrl}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Info bar */}
      <div className="bg-white rounded-xl border border-stone-200 p-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <div className="text-xs text-stone-500 font-mono mb-1">{feedUrl}</div>
            {lastRun ? (
              <div className="text-xs text-stone-600">
                Last run: <span className="font-medium">{formatDate(lastRun.startedAt)}</span>
                {lastRun.itemCount !== null && <> · {lastRun.itemCount} items</>}
                {lastRun.durationMs !== null && <> · {lastRun.durationMs}ms</>}
                <span className={`ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium ${
                  lastRun.status === 'success' ? 'bg-green-100 text-green-800' :
                  lastRun.status === 'error'   ? 'bg-red-100 text-red-800' :
                                                 'bg-stone-100 text-stone-600'
                }`}>{lastRun.status}</span>
              </div>
            ) : (
              <div className="text-xs text-stone-400">Never run</div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyUrl}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-600 border border-stone-300 rounded-lg bg-white hover:bg-stone-50 transition-colors"
            >
              {copied ? (
                <><svg className="w-3.5 h-3.5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>Copied!</>
              ) : (
                <><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>Copy URL</>
              )}
            </button>
            <button
              onClick={handleRun}
              disabled={running}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-700 rounded-lg hover:bg-green-800 transition-colors disabled:opacity-60"
            >
              {running ? (
                <svg className="animate-spin w-3.5 h-3.5" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                </svg>
              )}
              Run This Feed
            </button>
          </div>
        </div>
      </div>

      {/* Content tabs */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="flex border-b border-stone-200 bg-stone-50">
          {(['xml', 'html'] as FileTab[]).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-5 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === tab
                  ? 'border-green-600 text-green-700 bg-white'
                  : 'border-transparent text-stone-500 hover:text-stone-700'
              }`}
            >
              feed.{tab}
            </button>
          ))}
        </div>

        <div className="relative min-h-[200px]">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-green-700 border-t-transparent" />
            </div>
          )}

          {!loading && error === 'not-generated' && (
            <div className="p-8 text-center text-stone-400">
              <div className="text-4xl mb-3">📄</div>
              <p className="text-sm font-medium text-stone-600 mb-1">Not yet generated</p>
              <p className="text-xs mb-4">Run this feed to generate output files.</p>
              <button
                onClick={handleRun}
                disabled={running}
                className="px-4 py-2 text-sm font-medium text-white bg-green-700 rounded-lg hover:bg-green-800 transition-colors disabled:opacity-60"
              >
                {running ? 'Running…' : 'Run Now'}
              </button>
            </div>
          )}

          {!loading && error && error !== 'not-generated' && (
            <div className="p-6 text-center text-stone-400">
              <p className="text-sm">{error}</p>
            </div>
          )}

          {!loading && !error && content && (
            <pre className="p-4 text-xs font-mono leading-relaxed overflow-auto max-h-[60vh] bg-stone-950 text-green-300 whitespace-pre-wrap break-all">
              {content}
            </pre>
          )}

          {!loading && !error && !content && (
            <div className="p-6 text-center text-stone-400 text-sm">No content available.</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── FeedBrowser Tab ──────────────────────────────────────────────────────────

export function FeedBrowser() {
  const { offices, services } = useFeedContext();
  const [expandedOffices, setExpandedOffices] = useState<Set<number>>(new Set());
  const [selectedPair, setSelectedPair] = useState<{ office: Office; service: Service } | null>(null);

  const toggleOffice = (officeId: number) => {
    setExpandedOffices(prev => {
      const next = new Set(prev);
      if (next.has(officeId)) {
        next.delete(officeId);
      } else {
        next.add(officeId);
      }
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-stone-800">Feed Browser</h2>
        <p className="text-sm text-stone-500 mt-0.5">Browse and preview generated feed files by office and service</p>
      </div>

      <div className="flex gap-4 items-start">
        {/* Left panel — tree */}
        <div className="w-64 shrink-0 bg-white rounded-xl border border-stone-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-100 bg-stone-50">
            <span className="text-xs font-medium text-stone-600 uppercase tracking-wide">Feeds</span>
          </div>
          {offices.length === 0 ? (
            <div className="px-4 py-6 text-center text-stone-400 text-xs">No offices configured.</div>
          ) : (
            <ul className="py-1">
              {offices.map(office => (
                <li key={office.id}>
                  <button
                    onClick={() => toggleOffice(office.id)}
                    className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-stone-700 hover:bg-stone-50 transition-colors text-left"
                  >
                    <svg
                      className={`w-3.5 h-3.5 text-stone-400 transition-transform shrink-0 ${expandedOffices.has(office.id) ? 'rotate-90' : ''}`}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                    <span className="font-medium truncate">{office.city}, {office.state}</span>
                  </button>
                  {expandedOffices.has(office.id) && (
                    <ul className="pb-1">
                      {services.map(service => {
                        const isSelected = selectedPair?.office.id === office.id && selectedPair?.service.id === service.id;
                        return (
                          <li key={service.id}>
                            <button
                              onClick={() => setSelectedPair({ office, service })}
                              className={`w-full flex items-center gap-2 pl-10 pr-4 py-2 text-xs transition-colors text-left ${
                                isSelected
                                  ? 'bg-green-50 text-green-800 font-medium'
                                  : 'text-stone-600 hover:bg-stone-50'
                              }`}
                            >
                              <svg className="w-3 h-3 text-stone-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 5c7.18 0 13 5.82 13 13M6 11a7 7 0 017 7M6 17a1 1 0 110-2 1 1 0 010 2z" />
                              </svg>
                              {service.name}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Right panel */}
        <div className="flex-1 min-w-0">
          {selectedPair ? (
            <div>
              <div className="mb-4">
                <h3 className="text-base font-semibold text-stone-800">
                  {selectedPair.office.city}, {selectedPair.office.state} — {selectedPair.service.name}
                </h3>
              </div>
              <FeedPanel office={selectedPair.office} service={selectedPair.service} />
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-stone-200 flex items-center justify-center h-64 text-stone-400">
              <div className="text-center">
                <svg className="w-10 h-10 mx-auto mb-2 text-stone-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <p className="text-sm">Select an office and service to preview its feed</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

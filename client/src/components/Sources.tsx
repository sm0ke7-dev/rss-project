// client/src/components/Sources.tsx
// Sources management tab — scoped by office/service context.

import React, { useState, useEffect, useCallback } from 'react';
import { sourcesApi } from '../api';
import type { ScopedSource, SourceScope, SourceType, Office, Service } from '../types';
import { CategoryBadge, TypeBadge } from './Badge';
import { Modal } from './Modal';
import { useFeedContext } from '../context/FeedContext';

// ─── Scope Badge ──────────────────────────────────────────────────────────────

function ScopeBadge({ scope }: { scope: SourceScope }) {
  const styles: Record<SourceScope, string> = {
    global:          'bg-purple-100 text-purple-800 border-purple-200',
    service:         'bg-blue-100 text-blue-800 border-blue-200',
    office:          'bg-amber-100 text-amber-800 border-amber-200',
    'office-service':'bg-green-100 text-green-800 border-green-200',
  };
  const labels: Record<SourceScope, string> = {
    global:          'Global',
    service:         'Service',
    office:          'Office',
    'office-service':'Office+Svc',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${styles[scope]}`}>
      {labels[scope]}
    </span>
  );
}

// ─── Source Form ──────────────────────────────────────────────────────────────

const SOURCE_TYPES: SourceType[] = ['youtube-rss', 'rss', 'static', 'soundcloud-api'];
const SCOPES: SourceScope[] = ['global', 'service', 'office', 'office-service'];

interface SourceFormProps {
  initial?: Partial<ScopedSource>;
  offices: Office[];
  services: Service[];
  onSubmit: (data: Partial<ScopedSource>) => Promise<void>;
  onCancel: () => void;
  isEdit?: boolean;
}

function SourceForm({ initial, offices, services, onSubmit, onCancel, isEdit = false }: SourceFormProps) {
  const [label, setLabel] = useState(initial?.label ?? '');
  const [type, setType] = useState<SourceType>(initial?.type ?? 'rss');
  const [category, setCategory] = useState<'brand' | 'authority' | 'freshness'>(initial?.category ?? 'authority');
  const [scope, setScope] = useState<SourceScope>(initial?.scope ?? 'global');
  const [officeId, setOfficeId] = useState<number | ''>(initial?.officeId ?? '');
  const [serviceId, setServiceId] = useState<number | ''>(initial?.serviceId ?? '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [channelId, setChannelId] = useState(initial?.channelId ?? '');
  const [maxItems, setMaxItems] = useState<number>(initial?.maxItems ?? 10);
  const [ttlMinutes, setTtlMinutes] = useState<number>(initial?.ttlMinutes ?? 60);
  const [active, setActive] = useState(initial?.active ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const needsChannelId = type === 'youtube-rss';
  const needsOffice = scope === 'office' || scope === 'office-service';
  const needsService = scope === 'service' || scope === 'office-service';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({
        label,
        type,
        category,
        scope,
        officeId: needsOffice && officeId !== '' ? officeId : null,
        serviceId: needsService && serviceId !== '' ? serviceId : null,
        url: url || null,
        channelId: channelId || null,
        maxItems,
        ttlMinutes,
        active,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Label */}
      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Label *</label>
        <input
          required
          type="text"
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder="e.g. AAAC Houston YouTube"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
        />
      </div>

      {/* Type + Category */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Type *</label>
          <select
            value={type}
            onChange={e => setType(e.target.value as SourceType)}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent bg-white"
          >
            {SOURCE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Category *</label>
          <select
            value={category}
            onChange={e => setCategory(e.target.value as 'brand' | 'authority' | 'freshness')}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent bg-white"
          >
            <option value="brand">brand</option>
            <option value="authority">authority</option>
            <option value="freshness">freshness</option>
          </select>
        </div>
      </div>

      {/* Scope */}
      <div>
        <label className="block text-sm font-medium text-stone-700 mb-2">Scope *</label>
        <div className="flex flex-wrap gap-3">
          {SCOPES.map(s => (
            <label key={s} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="scope"
                value={s}
                checked={scope === s}
                onChange={() => setScope(s)}
                className="accent-green-700"
              />
              <ScopeBadge scope={s} />
            </label>
          ))}
        </div>
      </div>

      {/* Office selector (if scope needs it) */}
      {needsOffice && (
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Office *</label>
          <select
            required
            value={officeId}
            onChange={e => setOfficeId(e.target.value === '' ? '' : Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent bg-white"
          >
            <option value="">Select office…</option>
            {offices.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
      )}

      {/* Service selector (if scope needs it) */}
      {needsService && (
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Service *</label>
          <select
            required
            value={serviceId}
            onChange={e => setServiceId(e.target.value === '' ? '' : Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent bg-white"
          >
            <option value="">Select service…</option>
            {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}

      {/* URL or Channel ID */}
      {needsChannelId ? (
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Channel ID</label>
          <input
            type="text"
            value={channelId}
            onChange={e => setChannelId(e.target.value)}
            placeholder="UCAuUUnT6oDeKwE6v1NGQxug"
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
          />
        </div>
      ) : (
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">
            {type === 'static' ? 'URL (optional)' : 'Feed URL *'}
          </label>
          <input
            type="url"
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="https://example.com/feed.xml"
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
          />
        </div>
      )}

      {/* maxItems + ttl */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Max Items</label>
          <input
            type="number"
            min={1}
            max={100}
            value={maxItems}
            onChange={e => setMaxItems(Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">TTL (minutes)</label>
          <input
            type="number"
            min={5}
            value={ttlMinutes}
            onChange={e => setTtlMinutes(Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
          />
        </div>
      </div>

      {/* Active toggle */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={active}
          onClick={() => setActive(!active)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 ${active ? 'bg-green-700' : 'bg-stone-300'}`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${active ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
        <span className="text-sm font-medium text-stone-700">Active</span>
      </div>

      <div className="flex justify-end gap-3 pt-2 border-t border-stone-100">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-sm font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors">
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 text-sm font-medium text-white bg-green-700 border border-transparent rounded-lg hover:bg-green-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Source'}
        </button>
      </div>
    </form>
  );
}

// ─── Sources Tab ──────────────────────────────────────────────────────────────

export function Sources() {
  const { selectedOffice, selectedService, offices, services } = useFeedContext();
  const [sources, setSources] = useState<ScopedSource[]>([]);
  const [resolvedSources, setResolvedSources] = useState<ScopedSource[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editSource, setEditSource] = useState<ScopedSource | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setResolvedSources(null);
    try {
      setError('');
      const filter: { officeId?: number; serviceId?: number } = {};
      if (selectedOffice) filter.officeId = selectedOffice.id;
      if (selectedService) filter.serviceId = selectedService.id;
      const data = await sourcesApi.getAll(filter);
      setSources(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sources');
    } finally {
      setLoading(false);
    }
  }, [selectedOffice, selectedService]);

  useEffect(() => { void load(); }, [load]);

  const handleResolve = async () => {
    if (!selectedOffice || !selectedService) return;
    setResolving(true);
    try {
      const resolved = await sourcesApi.resolve(selectedOffice.id, selectedService.id);
      setResolvedSources(resolved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resolve failed');
    } finally {
      setResolving(false);
    }
  };

  const handleAdd = async (data: Partial<ScopedSource>) => {
    await sourcesApi.create(data);
    setShowAddModal(false);
    await load();
  };

  const handleEdit = async (data: Partial<ScopedSource>) => {
    if (!editSource) return;
    await sourcesApi.update(editSource.id, data);
    setEditSource(null);
    await load();
  };

  const handleDelete = async (id: number) => {
    await sourcesApi.delete(id);
    setSources(prev => prev.filter(s => s.id !== id));
    setDeleteId(null);
  };

  const handleToggleActive = async (source: ScopedSource) => {
    setTogglingId(source.id);
    try {
      const updated = await sourcesApi.update(source.id, { active: !source.active });
      setSources(prev => prev.map(s => s.id === updated.id ? updated : s));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toggle failed');
    } finally {
      setTogglingId(null);
    }
  };

  const displaySources = resolvedSources ?? sources;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-green-700 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-semibold text-stone-800">Feed Sources</h2>
          <p className="text-sm text-stone-500 mt-0.5">
            {displaySources.length} source{displaySources.length !== 1 ? 's' : ''}
            {resolvedSources ? ' (resolved feed preview)' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selectedOffice && selectedService && (
            <button
              onClick={resolvedSources ? () => setResolvedSources(null) : handleResolve}
              disabled={resolving}
              className="flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
            >
              {resolving ? (
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              )}
              {resolvedSources ? 'Show All' : 'Resolved Feed Preview'}
            </button>
          )}
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-green-700 hover:bg-green-800 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Source
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {resolvedSources && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-xs text-amber-800">
          Showing resolved feed for <strong>{selectedOffice?.name}</strong> / <strong>{selectedService?.name}</strong> — {resolvedSources.length} sources after scope resolution
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 border-b border-stone-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Label</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Type</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Category</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Scope</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600 hidden md:table-cell">URL / Channel</th>
                <th className="text-right px-4 py-3 font-medium text-stone-600 hidden sm:table-cell">Items</th>
                <th className="text-right px-4 py-3 font-medium text-stone-600 hidden sm:table-cell">TTL</th>
                <th className="text-center px-4 py-3 font-medium text-stone-600">Active</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {displaySources.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-stone-400">
                    No sources found. Click "Add Source" to get started.
                  </td>
                </tr>
              )}
              {displaySources.map(source => (
                <tr key={source.id} className="hover:bg-stone-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-800">{source.label}</div>
                    <div className="text-xs text-stone-400 font-mono">#{source.id}</div>
                  </td>
                  <td className="px-4 py-3">
                    <TypeBadge type={source.type} />
                  </td>
                  <td className="px-4 py-3">
                    <CategoryBadge category={source.category} />
                  </td>
                  <td className="px-4 py-3">
                    <ScopeBadge scope={source.scope} />
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <span className="text-xs text-stone-500 font-mono truncate max-w-[180px] block" title={source.url ?? source.channelId ?? undefined}>
                      {source.channelId ? `ch: ${source.channelId}` : (source.url ?? '—')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-stone-600 hidden sm:table-cell">
                    {source.maxItems ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-stone-600 hidden sm:table-cell">
                    {source.ttlMinutes}m
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => handleToggleActive(source)}
                      disabled={togglingId === source.id || resolvedSources !== null}
                      role="switch"
                      aria-checked={source.active}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-1 disabled:opacity-50 ${source.active ? 'bg-green-600' : 'bg-stone-300'}`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${source.active ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    {!resolvedSources && (
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => setEditSource(source)}
                          className="p-1 text-stone-400 hover:text-green-700 transition-colors rounded"
                          title="Edit"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => setDeleteId(source.id)}
                          className="p-1 text-stone-400 hover:text-red-600 transition-colors rounded"
                          title="Delete"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add modal */}
      {showAddModal && (
        <Modal title="Add Source" onClose={() => setShowAddModal(false)} wide>
          <SourceForm
            offices={offices}
            services={services}
            onSubmit={handleAdd}
            onCancel={() => setShowAddModal(false)}
          />
        </Modal>
      )}

      {/* Edit modal */}
      {editSource && (
        <Modal title="Edit Source" onClose={() => setEditSource(null)} wide>
          <SourceForm
            initial={editSource}
            offices={offices}
            services={services}
            onSubmit={handleEdit}
            onCancel={() => setEditSource(null)}
            isEdit
          />
        </Modal>
      )}

      {/* Delete confirmation */}
      {deleteId !== null && (
        <Modal title="Delete Source" onClose={() => setDeleteId(null)}>
          <p className="text-stone-600 text-sm mb-6">
            Are you sure you want to delete source <strong className="font-mono">#{deleteId}</strong>? This cannot be undone.
          </p>
          <div className="flex justify-end gap-3">
            <button
              onClick={() => setDeleteId(null)}
              className="px-4 py-2 text-sm font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => handleDelete(deleteId)}
              className="px-4 py-2 text-sm font-medium text-white bg-red-600 border border-transparent rounded-lg hover:bg-red-700 transition-colors"
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

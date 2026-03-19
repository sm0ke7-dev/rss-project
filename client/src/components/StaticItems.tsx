// client/src/components/StaticItems.tsx
// Static items management tab — scoped by office/service context.

import React, { useState, useEffect, useCallback } from 'react';
import { staticItemsApi } from '../api';
import type { StaticItem, SourceScope, Office, Service } from '../types';
import { StatusBadge } from './Badge';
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

// ─── Static Item Form ─────────────────────────────────────────────────────────

const SCOPES: SourceScope[] = ['global', 'service', 'office', 'office-service'];

interface StaticItemFormProps {
  offices: Office[];
  services: Service[];
  onSubmit: (item: Partial<StaticItem>) => Promise<void>;
  onCancel: () => void;
}

function StaticItemFormWithScope({ offices, services, onSubmit, onCancel }: StaticItemFormProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [author, setAuthor] = useState('');
  const [pubDate, setPubDate] = useState('');
  const [description, setDescription] = useState('');
  const [categories, setCategories] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [thumbnail, setThumbnail] = useState('');
  const [scope, setScope] = useState<SourceScope>('global');
  const [officeId, setOfficeId] = useState<number | ''>('');
  const [serviceId, setServiceId] = useState<number | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const needsOffice = scope === 'office' || scope === 'office-service';
  const needsService = scope === 'service' || scope === 'office-service';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const cats = categories.split(',').map(c => c.trim()).filter(Boolean);
      await onSubmit({
        title,
        url,
        author,
        pubDate: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
        description: description || undefined,
        categories: cats.length > 0 ? cats : undefined,
        thumbnail: thumbnail || undefined,
        status,
        scope,
        officeId: needsOffice && officeId !== '' ? officeId : null,
        serviceId: needsService && serviceId !== '' ? serviceId : null,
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

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Title *</label>
        <input required type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Article title"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent" />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">URL *</label>
        <input required type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/article"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Author *</label>
          <input required type="text" value={author} onChange={e => setAuthor(e.target.value)} placeholder="AAAC Wildlife"
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent" />
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Pub Date *</label>
          <input required type="date" value={pubDate} onChange={e => setPubDate(e.target.value)}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent" />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Description</label>
        <textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Brief summary…"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent resize-none" />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Categories (comma-separated)</label>
        <input type="text" value={categories} onChange={e => setCategories(e.target.value)} placeholder="wildlife, raccoon"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent" />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Thumbnail URL</label>
        <input type="url" value={thumbnail} onChange={e => setThumbnail(e.target.value)} placeholder="https://example.com/image.jpg"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent" />
      </div>

      {/* Scope */}
      <div>
        <label className="block text-sm font-medium text-stone-700 mb-2">Scope *</label>
        <div className="flex flex-wrap gap-3">
          {SCOPES.map(s => (
            <label key={s} className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="item-scope" value={s} checked={scope === s} onChange={() => setScope(s)} className="accent-green-700" />
              <ScopeBadge scope={s} />
            </label>
          ))}
        </div>
      </div>

      {needsOffice && (
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Office *</label>
          <select required value={officeId} onChange={e => setOfficeId(e.target.value === '' ? '' : Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent bg-white">
            <option value="">Select office…</option>
            {offices.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
      )}

      {needsService && (
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Service *</label>
          <select required value={serviceId} onChange={e => setServiceId(e.target.value === '' ? '' : Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent bg-white">
            <option value="">Select service…</option>
            {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Status</label>
        <select value={status} onChange={e => setStatus(e.target.value as 'active' | 'inactive')}
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent bg-white">
          <option value="active">active</option>
          <option value="inactive">inactive</option>
        </select>
      </div>

      <div className="flex justify-end gap-3 pt-2 border-t border-stone-100">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-sm font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors">
          Cancel
        </button>
        <button type="submit" disabled={submitting}
          className="px-4 py-2 text-sm font-medium text-white bg-green-700 border border-transparent rounded-lg hover:bg-green-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed">
          {submitting ? 'Saving…' : 'Add Item'}
        </button>
      </div>
    </form>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString();
  } catch {
    return iso;
  }
}

// ─── StaticItems Tab ──────────────────────────────────────────────────────────

export function StaticItems() {
  const { selectedOffice, selectedService, offices, services } = useFeedContext();
  const [items, setItems] = useState<StaticItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError('');
      const filter: { officeId?: number; serviceId?: number } = {};
      if (selectedOffice) filter.officeId = selectedOffice.id;
      if (selectedService) filter.serviceId = selectedService.id;
      const data = await staticItemsApi.getAll(filter);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load static items');
    } finally {
      setLoading(false);
    }
  }, [selectedOffice, selectedService]);

  useEffect(() => { void load(); }, [load]);

  const handleAdd = async (item: Partial<StaticItem>) => {
    await staticItemsApi.create(item);
    setShowAddModal(false);
    await load();
  };

  const handleDelete = async (id: string) => {
    await staticItemsApi.delete(id);
    setItems(prev => prev.filter(item => item.id !== id));
    setDeleteId(null);
  };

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
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-stone-800">Static Items</h2>
          <p className="text-sm text-stone-500 mt-0.5">
            {items.length} manually curated item{items.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-green-700 hover:bg-green-800 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Item
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 border-b border-stone-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Title</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600 hidden sm:table-cell">Author</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600 hidden md:table-cell">URL</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600 hidden md:table-cell">Pub Date</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Scope</th>
                <th className="text-center px-4 py-3 font-medium text-stone-600">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-stone-400">
                    No static items yet. Click "Add Item" to add a curated document.
                  </td>
                </tr>
              )}
              {items.map(item => (
                <tr key={item.id} className="hover:bg-stone-50 transition-colors">
                  <td className="px-4 py-3">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-stone-800 hover:text-green-700 transition-colors line-clamp-1"
                    >
                      {item.title}
                    </a>
                    <div className="text-xs text-stone-400 font-mono mt-0.5">{item.id}</div>
                  </td>
                  <td className="px-4 py-3 text-stone-600 hidden sm:table-cell">{item.author}</td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <span className="text-xs text-stone-500 font-mono truncate max-w-[180px] block" title={item.url}>
                      {item.url}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-stone-500 hidden md:table-cell">{formatDate(item.pubDate)}</td>
                  <td className="px-4 py-3">
                    {item.scope ? <ScopeBadge scope={item.scope} /> : <span className="text-stone-400 text-xs">—</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 text-stone-400 hover:text-green-700 transition-colors rounded"
                        title="Open URL"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      </a>
                      <button
                        onClick={() => setDeleteId(item.id)}
                        className="p-1 text-stone-400 hover:text-red-600 transition-colors rounded"
                        title="Delete"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add modal */}
      {showAddModal && (
        <Modal title="Add Static Item" onClose={() => setShowAddModal(false)} wide>
          <StaticItemFormWithScope
            offices={offices}
            services={services}
            onSubmit={handleAdd}
            onCancel={() => setShowAddModal(false)}
          />
        </Modal>
      )}

      {/* Delete confirmation */}
      {deleteId && (
        <Modal title="Delete Static Item" onClose={() => setDeleteId(null)}>
          <p className="text-stone-600 text-sm mb-6">
            Are you sure you want to delete <strong className="font-mono">{deleteId}</strong>? This cannot be undone.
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

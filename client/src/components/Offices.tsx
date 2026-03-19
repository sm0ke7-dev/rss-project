// client/src/components/Offices.tsx
// Office management tab.

import React, { useState, useEffect, useCallback } from 'react';
import { officesApi } from '../api';
import type { Office } from '../types';
import { Modal } from './Modal';

// ─── Slug helper ──────────────────────────────────────────────────────────────

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

// ─── Office Form ──────────────────────────────────────────────────────────────

interface OfficeFormProps {
  initial?: Partial<Office>;
  onSubmit: (data: Partial<Office>) => Promise<void>;
  onCancel: () => void;
  isEdit?: boolean;
}

function OfficeForm({ initial, onSubmit, onCancel, isEdit = false }: OfficeFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [state, setState] = useState(initial?.state ?? '');
  const [active, setActive] = useState(initial?.active ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleNameChange = (val: string) => {
    setName(val);
    if (!isEdit) {
      setSlug(slugify(val));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({ name, slug, city, state, active });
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
        <label className="block text-sm font-medium text-stone-700 mb-1">Office Name *</label>
        <input
          required
          type="text"
          value={name}
          onChange={e => handleNameChange(e.target.value)}
          placeholder="e.g. Houston, TX"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">
          Slug {isEdit ? '(read-only)' : '(auto-generated)'}
        </label>
        <input
          type="text"
          value={slug}
          onChange={e => setSlug(e.target.value)}
          readOnly={isEdit}
          placeholder="houston-tx"
          className={`w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent ${isEdit ? 'bg-stone-100 text-stone-500 cursor-not-allowed' : ''}`}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">City *</label>
          <input
            required
            type="text"
            value={city}
            onChange={e => setCity(e.target.value)}
            placeholder="Houston"
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">State *</label>
          <input
            required
            type="text"
            value={state}
            onChange={e => setState(e.target.value)}
            placeholder="TX"
            maxLength={2}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent uppercase"
          />
        </div>
      </div>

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
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 text-sm font-medium text-white bg-green-700 border border-transparent rounded-lg hover:bg-green-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Office'}
        </button>
      </div>
    </form>
  );
}

// ─── Offices Tab ──────────────────────────────────────────────────────────────

export function Offices() {
  const [offices, setOffices] = useState<Office[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editOffice, setEditOffice] = useState<Office | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError('');
      const data = await officesApi.getAll();
      setOffices(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load offices');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const handleAdd = async (data: Partial<Office>) => {
    const added = await officesApi.create(data);
    setOffices(prev => [...prev, added]);
    setShowAddModal(false);
  };

  const handleEdit = async (data: Partial<Office>) => {
    if (!editOffice) return;
    const updated = await officesApi.update(editOffice.id, data);
    setOffices(prev => prev.map(o => o.id === updated.id ? updated : o));
    setEditOffice(null);
  };

  const handleDelete = async (id: number) => {
    await officesApi.delete(id);
    setOffices(prev => prev.filter(o => o.id !== id));
    setDeleteId(null);
  };

  const handleToggleActive = async (office: Office) => {
    setTogglingId(office.id);
    try {
      const updated = await officesApi.update(office.id, { active: !office.active });
      setOffices(prev => prev.map(o => o.id === updated.id ? updated : o));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toggle failed');
    } finally {
      setTogglingId(null);
    }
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
          <h2 className="text-lg font-semibold text-stone-800">Offices</h2>
          <p className="text-sm text-stone-500 mt-0.5">{offices.length} office{offices.length !== 1 ? 's' : ''} configured</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-green-700 hover:bg-green-800 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Office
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
                <th className="text-left px-4 py-3 font-medium text-stone-600">Name</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600 hidden sm:table-cell">Slug</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">City</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">State</th>
                <th className="text-center px-4 py-3 font-medium text-stone-600">Active</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {offices.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-stone-400">
                    No offices configured. Click "Add Office" to get started.
                  </td>
                </tr>
              )}
              {offices.map(office => (
                <tr key={office.id} className="hover:bg-stone-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-800">{office.name}</div>
                    <div className="text-xs text-stone-400 font-mono">#{office.id}</div>
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell">
                    <span className="text-xs text-stone-500 font-mono">{office.slug}</span>
                  </td>
                  <td className="px-4 py-3 text-stone-700">{office.city}</td>
                  <td className="px-4 py-3 text-stone-700">{office.state}</td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => handleToggleActive(office)}
                      disabled={togglingId === office.id}
                      role="switch"
                      aria-checked={office.active}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-1 disabled:opacity-50 ${office.active ? 'bg-green-600' : 'bg-stone-300'}`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${office.active ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => setEditOffice(office)}
                        className="p-1 text-stone-400 hover:text-green-700 transition-colors rounded"
                        title="Edit"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => setDeleteId(office.id)}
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
        <Modal title="Add Office" onClose={() => setShowAddModal(false)}>
          <OfficeForm
            onSubmit={handleAdd}
            onCancel={() => setShowAddModal(false)}
          />
        </Modal>
      )}

      {/* Edit modal */}
      {editOffice && (
        <Modal title="Edit Office" onClose={() => setEditOffice(null)}>
          <OfficeForm
            initial={editOffice}
            onSubmit={handleEdit}
            onCancel={() => setEditOffice(null)}
            isEdit
          />
        </Modal>
      )}

      {/* Delete confirmation */}
      {deleteId !== null && (
        <Modal title="Delete Office" onClose={() => setDeleteId(null)}>
          <p className="text-stone-600 text-sm mb-6">
            Are you sure you want to delete <strong>{offices.find(o => o.id === deleteId)?.name}</strong>? This cannot be undone.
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

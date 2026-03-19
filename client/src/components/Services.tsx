// client/src/components/Services.tsx
// Services management tab — inline active toggle, no add/delete (fixed set).

import { useState, useEffect, useCallback } from 'react';
import { servicesApi } from '../api';
import type { Service } from '../types';
import { Modal } from './Modal';
import React from 'react';

interface ServiceEditFormProps {
  initial: Service;
  onSubmit: (data: Partial<Service>) => Promise<void>;
  onCancel: () => void;
}

function ServiceEditForm({ initial, onSubmit, onCancel }: ServiceEditFormProps) {
  const [name, setName] = useState(initial.name);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({ name });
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
        <label className="block text-sm font-medium text-stone-700 mb-1">Display Name *</label>
        <input
          required
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Raccoon Removal"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-600 focus:border-transparent"
        />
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
          {submitting ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}

export function Services() {
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editService, setEditService] = useState<Service | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError('');
      const data = await servicesApi.getAll();
      setServices(data.sort((a, b) => a.sortOrder - b.sortOrder));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load services');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const handleEdit = async (data: Partial<Service>) => {
    if (!editService) return;
    const updated = await servicesApi.update(editService.id, data);
    setServices(prev => prev.map(s => s.id === updated.id ? updated : s));
    setEditService(null);
  };

  const handleToggleActive = async (service: Service) => {
    setTogglingId(service.id);
    try {
      const updated = await servicesApi.update(service.id, { active: !service.active });
      setServices(prev => prev.map(s => s.id === updated.id ? updated : s));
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
          <h2 className="text-lg font-semibold text-stone-800">Services</h2>
          <p className="text-sm text-stone-500 mt-0.5">
            Fixed service set — toggle active or edit display name
          </p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 border-b border-stone-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Name</th>
                <th className="text-left px-4 py-3 font-medium text-stone-600">Slug</th>
                <th className="text-center px-4 py-3 font-medium text-stone-600">Sort</th>
                <th className="text-center px-4 py-3 font-medium text-stone-600">Active</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {services.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-stone-400">
                    No services found.
                  </td>
                </tr>
              )}
              {services.map(service => (
                <tr key={service.id} className="hover:bg-stone-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-800">{service.name}</div>
                    <div className="text-xs text-stone-400 font-mono">#{service.id}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs text-stone-500 font-mono">{service.slug}</span>
                  </td>
                  <td className="px-4 py-3 text-center text-stone-600">{service.sortOrder}</td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => handleToggleActive(service)}
                      disabled={togglingId === service.id}
                      role="switch"
                      aria-checked={service.active}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-1 disabled:opacity-50 ${service.active ? 'bg-green-600' : 'bg-stone-300'}`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${service.active ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end">
                      <button
                        onClick={() => setEditService(service)}
                        className="p-1 text-stone-400 hover:text-green-700 transition-colors rounded"
                        title="Edit name"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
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

      {/* Edit modal */}
      {editService && (
        <Modal title="Edit Service" onClose={() => setEditService(null)}>
          <ServiceEditForm
            initial={editService}
            onSubmit={handleEdit}
            onCancel={() => setEditService(null)}
          />
        </Modal>
      )}
    </div>
  );
}

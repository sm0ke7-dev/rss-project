// client/src/components/StaticItemForm.tsx
// Form to add a new static item.

import React, { useState } from 'react';
import type { StaticItem } from '../types';

type NewStaticItem = Omit<StaticItem, 'id' | 'addedAt'>;

interface StaticItemFormProps {
  onSubmit: (item: NewStaticItem) => Promise<void>;
  onCancel: () => void;
}

export function StaticItemForm({ onSubmit, onCancel }: StaticItemFormProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [author, setAuthor] = useState('');
  const [pubDate, setPubDate] = useState('');
  const [description, setDescription] = useState('');
  const [categories, setCategories] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [thumbnail, setThumbnail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const cats = categories
        .split(',')
        .map(c => c.trim())
        .filter(Boolean);

      await onSubmit({
        title,
        url,
        author,
        pubDate: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
        description: description || undefined,
        categories: cats.length > 0 ? cats : undefined,
        thumbnail: thumbnail || undefined,
        status,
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
        <input
          required
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="e.g. NASA Artemis Report 2024"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">URL *</label>
        <input
          required
          type="url"
          value={url}
          onChange={e => setUrl(e.target.value)}
          placeholder="https://example.com/document.pdf"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Author / Institution *</label>
          <input
            required
            type="text"
            value={author}
            onChange={e => setAuthor(e.target.value)}
            placeholder="NASA"
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Publication Date *</label>
          <input
            required
            type="date"
            value={pubDate}
            onChange={e => setPubDate(e.target.value)}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Description</label>
        <textarea
          rows={3}
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="Brief summary of the document…"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Categories (comma-separated)</label>
        <input
          type="text"
          value={categories}
          onChange={e => setCategories(e.target.value)}
          placeholder="space, science, government"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Thumbnail URL</label>
        <input
          type="url"
          value={thumbnail}
          onChange={e => setThumbnail(e.target.value)}
          placeholder="https://example.com/logo.png"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Status</label>
        <select
          value={status}
          onChange={e => setStatus(e.target.value as 'active' | 'inactive')}
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent bg-white"
        >
          <option value="active">active</option>
          <option value="inactive">inactive</option>
        </select>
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
          className="px-4 py-2 text-sm font-medium text-white bg-forest-700 border border-transparent rounded-lg hover:bg-forest-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {submitting ? 'Saving…' : 'Add Item'}
        </button>
      </div>
    </form>
  );
}

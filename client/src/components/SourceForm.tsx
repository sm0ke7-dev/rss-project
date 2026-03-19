// client/src/components/SourceForm.tsx
// Reusable add/edit form for feed sources.

import React, { useState } from 'react';
import type { FeedSource, FeedSourceType, SourceCategory } from '../types';

interface SourceFormProps {
  initial?: Partial<FeedSource>;
  onSubmit: (data: Omit<FeedSource, 'id'> & { id?: string }) => Promise<void>;
  onCancel: () => void;
  isEdit?: boolean;
}

const SOURCE_TYPES: FeedSourceType[] = ['youtube-rss', 'rss', 'static', 'soundcloud-api', 'youtube-api'];
const CATEGORIES: SourceCategory[] = ['brand', 'authority', 'freshness'];

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function SourceForm({ initial, onSubmit, onCancel, isEdit = false }: SourceFormProps) {
  const [label, setLabel] = useState(initial?.label ?? '');
  const [id, setId] = useState(initial?.id ?? '');
  const [type, setType] = useState<FeedSourceType>(initial?.type ?? 'rss');
  const [category, setCategory] = useState<SourceCategory>(initial?.category ?? 'authority');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [channelId, setChannelId] = useState(initial?.channelId ?? '');
  const [maxItems, setMaxItems] = useState(initial?.maxItems ?? 10);
  const [ttlMinutes, setTtlMinutes] = useState(initial?.ttlMinutes ?? 60);
  const [active, setActive] = useState(initial?.active ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const needsChannelId = type === 'youtube-rss' || type === 'youtube-api';

  const handleLabelChange = (val: string) => {
    setLabel(val);
    if (!isEdit) {
      setId(slugify(val));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({
        id: id || undefined,
        label,
        type,
        category,
        url: url || undefined,
        channelId: channelId || undefined,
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
          onChange={e => handleLabelChange(e.target.value)}
          placeholder="e.g. NASA Breaking News"
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
        />
      </div>

      {/* ID */}
      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">
          ID {isEdit ? '(read-only)' : '(auto-generated from label)'}
        </label>
        <input
          type="text"
          value={id}
          onChange={e => setId(e.target.value)}
          readOnly={isEdit}
          placeholder="nasa-breaking-news"
          className={`w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent ${isEdit ? 'bg-stone-100 text-stone-500 cursor-not-allowed' : ''}`}
        />
      </div>

      {/* Type */}
      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Type *</label>
        <select
          value={type}
          onChange={e => setType(e.target.value as FeedSourceType)}
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent bg-white"
        >
          {SOURCE_TYPES.map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {/* Category */}
      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Category *</label>
        <select
          value={category}
          onChange={e => setCategory(e.target.value as SourceCategory)}
          className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent bg-white"
        >
          {CATEGORIES.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* URL or Channel ID */}
      {needsChannelId ? (
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Channel ID</label>
          <input
            type="text"
            value={channelId}
            onChange={e => setChannelId(e.target.value)}
            placeholder="e.g. UCAuUUnT6oDeKwE6v1NGQxug"
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
          />
          <p className="text-xs text-stone-500 mt-1">YouTube channel_id — URL auto-constructed from this.</p>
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
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
          />
        </div>
      )}

      {/* maxItems + ttlMinutes */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">Max Items</label>
          <input
            type="number"
            min={1}
            max={100}
            value={maxItems}
            onChange={e => setMaxItems(Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">TTL (minutes)</label>
          <input
            type="number"
            min={5}
            value={ttlMinutes}
            onChange={e => setTtlMinutes(Number(e.target.value))}
            className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-forest-500 focus:border-transparent"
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
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-forest-500 focus:ring-offset-2 ${active ? 'bg-forest-600' : 'bg-stone-300'}`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${active ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
        <span className="text-sm font-medium text-stone-700">Active</span>
      </div>

      {/* Actions */}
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
          {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Source'}
        </button>
      </div>
    </form>
  );
}

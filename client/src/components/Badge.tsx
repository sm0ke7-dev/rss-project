// client/src/components/Badge.tsx
// Colour-coded badges for category and source type.

import type { SourceCategory, FeedSourceType } from '../types';

interface CategoryBadgeProps {
  category: SourceCategory;
}

export function CategoryBadge({ category }: CategoryBadgeProps) {
  const styles: Record<SourceCategory, string> = {
    brand:     'bg-blue-100 text-blue-800 border-blue-200',
    authority: 'bg-forest-100 text-forest-800 border-forest-200',
    freshness: 'bg-stone-100 text-stone-700 border-stone-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${styles[category]}`}>
      {category}
    </span>
  );
}

interface TypeBadgeProps {
  type: FeedSourceType;
}

export function TypeBadge({ type }: TypeBadgeProps) {
  const styles: Record<FeedSourceType, string> = {
    'youtube-rss':    'bg-red-100 text-red-800 border-red-200',
    'youtube-api':    'bg-red-100 text-red-800 border-red-200',
    'rss':            'bg-orange-100 text-orange-800 border-orange-200',
    'soundcloud-api': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'static':         'bg-purple-100 text-purple-800 border-purple-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${styles[type]}`}>
      {type}
    </span>
  );
}

interface StatusBadgeProps {
  status: 'success' | 'cached' | 'error' | 'active' | 'inactive';
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const styles = {
    success:  'bg-forest-100 text-forest-800 border-forest-200',
    cached:   'bg-blue-100 text-blue-800 border-blue-200',
    error:    'bg-red-100 text-red-800 border-red-200',
    active:   'bg-forest-100 text-forest-800 border-forest-200',
    inactive: 'bg-stone-100 text-stone-500 border-stone-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${styles[status]}`}>
      {status}
    </span>
  );
}

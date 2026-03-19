// src/sanitizer.ts
// Wraps sanitize-html with project-specific rules.
// All feed description HTML passes through here before storage or output.

import sanitizeHtmlLib from 'sanitize-html';

const SANITIZE_OPTIONS: sanitizeHtmlLib.IOptions = {
  allowedTags: ['p', 'a', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'img'],
  allowedAttributes: {
    'a': ['href', 'title'],
    'img': ['src', 'alt', 'width', 'height'],
  },
  // Only allow safe URL protocols — blocks javascript:, data:, vbscript:
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    img: ['http', 'https'],
    a: ['http', 'https', 'mailto'],
  },
  // Remove disallowed tags entirely (don't just strip the tag, remove content too for script/style)
  disallowedTagsMode: 'discard',
};

/**
 * Sanitize an HTML string from a feed description.
 * Strips dangerous tags and attributes while preserving basic formatting.
 */
export function sanitizeHtml(input: string): string {
  if (!input) return '';
  return sanitizeHtmlLib(input, SANITIZE_OPTIONS);
}

/**
 * Strip all HTML tags from a string and return plain text.
 */
export function stripHtml(input: string): string {
  if (!input) return '';
  return sanitizeHtmlLib(input, { allowedTags: [], allowedAttributes: {} });
}

/**
 * Strip HTML, then truncate at a word boundary.
 * Never cuts a word in the middle; appends ellipsis if truncated.
 */
export function truncateText(input: string, maxChars: number): string {
  const plain = stripHtml(input).trim();
  if (plain.length <= maxChars) return plain;

  // Find the last space at or before maxChars to avoid cutting mid-word
  const truncated = plain.slice(0, maxChars);
  const lastSpace = truncated.lastIndexOf(' ');
  const cutPoint = lastSpace > 0 ? lastSpace : maxChars;

  return plain.slice(0, cutPoint) + '…';
}

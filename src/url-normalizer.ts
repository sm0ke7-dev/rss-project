// src/url-normalizer.ts
// Produces a canonical normalized URL string used as the deduplication key.
// Two URLs that point to the same content should produce the same normalized form.

// Parameters to strip before comparison — these don't identify content, only traffic sources
const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
  'fbclid', 'gclid', 'msclkid', 'twclid', 'ref', 'source', 'mc_cid', 'mc_eid',
  '_ga', '_gid', 'igshid',
]);

/**
 * Normalize a URL for deduplication purposes.
 * - Strips UTM and tracking query parameters
 * - Normalizes protocol to https for comparison
 * - Sorts remaining query params alphabetically
 * - Strips trailing slashes from pathname
 * - Returns lowercase hostname + normalized path + sorted params
 *
 * Important: this function is for COMPARISON only — do not mutate the stored link.
 */
export function normalizeUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    // Normalize http → https for comparison only
    const normalized = rawUrl.replace(/^http:\/\//i, 'https://');
    parsed = new URL(normalized);
  } catch {
    throw new TypeError(`normalizeUrl: invalid URL "${rawUrl}"`);
  }

  // Remove tracking/UTM query parameters
  for (const param of TRACKING_PARAMS) {
    parsed.searchParams.delete(param);
  }

  // Sort remaining query params for stable comparison
  parsed.searchParams.sort();

  // Strip trailing slash from pathname (but keep root "/" as-is)
  const pathname = parsed.pathname.endsWith('/') && parsed.pathname.length > 1
    ? parsed.pathname.slice(0, -1)
    : parsed.pathname;

  // Build normalized form: lowercase scheme+host + cleaned path + sorted params
  const host = parsed.hostname.toLowerCase();
  const params = parsed.searchParams.toString();
  const query = params ? `?${params}` : '';

  return `https://${host}${pathname}${query}`;
}

/**
 * Returns true if two URLs refer to the same content after normalization.
 */
export function urlsAreEqual(a: string, b: string): boolean {
  try {
    return normalizeUrl(a) === normalizeUrl(b);
  } catch {
    return false;
  }
}

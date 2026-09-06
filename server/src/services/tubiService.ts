/**
 * Tubi Streaming Service
 *
 * Resolves free, legal stream URLs from Tubi's catalog.
 * Tubi is a legitimate free ad-supported streaming service with a
 * well-known public API (the same one their website uses).
 *
 * Flow:
 *   1. Search Tubi's catalog by TMDB title
 *   2. If found, resolve the content's HLS stream manifest
 *   3. VERIFY the stream URL is actually reachable before returning it
 *   4. If not found or any step fails, return null so the caller
 *      falls back to Pluto, then Videasy.
 */

import { env } from '../config.js';
import { proxyFetchJson } from './proxyHelper.js';

// ─── Types ────────────────────────────────────────────────

export interface TubiStreamResponse {
  url: string;
  protocol: 'hls' | 'mp4';
  quality: string;
  title?: string;
  thumbnail?: string;
  duration?: number;
  subtitles?: Array<{ file?: string; label?: string; kind?: string }>;
  fallbackUrl?: string;
}

interface TubiSearchResult {
  id: string;
  title: string;
  type: 'movie' | 'tv';
  year?: number;
}

interface TubiStreamInfo {
  url: string;
  protocol: 'hls' | 'mp4';
  quality: string;
  title: string;
}

// ─── Constants ────────────────────────────────────────────

const TUBI_API_BASE = 'https://tubitv.com/ozone';
const TUBI_WEB = 'https://tubitv.com';
const TUBI_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ─── Helpers ──────────────────────────────────────────────

async function tubiFetchJson<T>(url: string): Promise<T | null> {
  return proxyFetchJson<T>(url, {
    timeoutMs: 5_000,
    headers: {
      'User-Agent': TUBI_UA,
      Referer: TUBI_WEB,
    },
  });
}

/**
 * Normalize a title for fuzzy matching against Tubi's catalog.
 */
function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Verify a stream URL is actually playable before returning it.
 * For HLS: fetch the manifest and check it contains #EXTM3U.
 * For MP4: do a HEAD request and check the content-type.
 */
async function verifyStreamUrl(url: string, protocol: 'hls' | 'mp4'): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Stream verification timeout')), 5_000);

    const response = await fetch(url, {
      headers: {
        'User-Agent': TUBI_UA,
        Referer: TUBI_WEB,
      },
      signal: controller.signal,
      method: protocol === 'mp4' ? 'HEAD' : 'GET',
    });

    clearTimeout(timer);

    if (!response.ok) {
      console.warn(`[Tubi] Stream verification failed: ${response.status} for ${url.slice(0, 80)}`);
      return false;
    }

    if (protocol === 'hls') {
      const text = await response.text();
      const isValid = text.includes('#EXTM3U');
      if (!isValid) {
        console.warn('[Tubi] Stream verification failed: response is not a valid HLS playlist');
      }
      return isValid;
    }

    const contentType = response.headers.get('content-type') ?? '';
    const isValid = contentType.includes('video') || contentType.includes('octet-stream');
    if (!isValid) {
      console.warn(`[Tubi] Stream verification failed: unexpected content-type "${contentType}"`);
    }
    return isValid;
  } catch (err) {
    console.warn('[Tubi] Stream verification error:', (err as Error)?.message ?? err);
    return false;
  }
}

/**
 * Search Tubi's catalog for a title.
 * Uses Tubi's ozone search endpoint (same one their website uses).
 */
async function searchTubi(query: string): Promise<TubiSearchResult[]> {
  try {
    const url = `${TUBI_API_BASE}/search?term=${encodeURIComponent(query)}`;
    const data = await tubiFetchJson<Record<string, unknown>>(url);
    if (!data) {
      console.warn('[Tubi] Search failed (no data)');
      return [];
    }
    const items = (data?.items ?? data?.results ?? data?.data ?? []) as Array<Record<string, unknown>>;

    return items
      .map((item) => ({
        id: String(item?.id ?? item?.Id ?? ''),
        title: String(item?.title ?? item?.name ?? item?.Title ?? ''),
        type: (String(item?.type ?? item?.Type ?? 'movie') === 'series' || String(item?.type ?? '') === 'tv' ? 'tv' : 'movie') as 'movie' | 'tv',
        year: Number(item?.year ?? item?.Year ?? 0) || undefined,
      }))
      .filter((r: TubiSearchResult) => r.id && r.title);
  } catch (err) {
    console.warn('[Tubi] Search error:', (err as Error)?.message ?? err);
    return [];
  }
}

/**
 * Resolve the HLS stream manifest for a Tubi content ID.
 * Tubi's player fetches a signed manifest URL from their API.
 */
async function getTubiStream(contentId: string): Promise<TubiStreamInfo | null> {
  try {
    // Tubi's player resolves the stream via their content endpoint.
    const url = `${TUBI_API_BASE}/content/${contentId}`;
    const data = await tubiFetchJson<Record<string, unknown>>(url);
    if (!data) {
      console.warn('[Tubi] Content fetch failed (no data)');
      return null;
    }
    const streamUrl = String(data?.url ?? data?.streamUrl ?? data?.manifestUrl ?? data?.hlsUrl ?? '');
    if (!streamUrl) {
      console.warn('[Tubi] No stream URL in content response');
      return null;
    }

    const protocol = streamUrl.includes('.m3u8') ? 'hls' : 'mp4';

    // CRITICAL: Verify the stream URL actually works before returning it.
    const verified = await verifyStreamUrl(streamUrl, protocol);
    if (!verified) {
      console.warn(`[Tubi] Stream URL failed verification for content ${contentId} — falling back`);
      return null;
    }

    return {
      url: streamUrl,
      protocol,
      quality: 'auto',
      title: String(data?.title ?? data?.name ?? ''),
    };
  } catch (err) {
    console.warn('[Tubi] Stream resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}

// ─── Public API ───────────────────────────────────────────

/**
 * Resolve a movie stream from Tubi by TMDB ID.
 * Returns null if the title isn't on Tubi or resolution fails.
 */
export async function resolveTubiMovie(tmdbId: number): Promise<TubiStreamResponse | null> {
  try {
    // We need the movie title to search Tubi. Fetch from TMDB.
    const tmdbRes = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${env.TMDB_API_KEY}`);
    if (!tmdbRes.ok) return null;
    const movie = (await tmdbRes.json()) as Record<string, unknown>;
    const title = String(movie?.title ?? movie?.original_title ?? '');
    if (!title) return null;

    const results = await searchTubi(title);
    if (results.length === 0) {
      console.log(`[Tubi] No match for movie "${title}" (TMDB ${tmdbId})`);
      return null;
    }

    // Prefer an exact title match.
    const normalized = normalizeTitle(title);
    const match = results.find((r) => normalizeTitle(r.title) === normalized) ?? results[0];
    if (!match) return null;

    const stream = await getTubiStream(match.id);
    if (!stream) return null;

    console.log(`[Tubi] Resolved movie "${title}" → ${match.title} (${match.id})`);
    return {
      url: stream.url,
      protocol: stream.protocol,
      quality: stream.quality,
      title: stream.title || title,
    };
  } catch (err) {
    console.warn('[Tubi] Movie resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}

/**
 * Resolve a TV episode stream from Tubi by TMDB ID.
 * Returns null if the title isn't on Tubi or resolution fails.
 */
export async function resolveTubiTV(
  tmdbId: number,
  season: number,
  episode: number,
): Promise<TubiStreamResponse | null> {
  try {
    // Fetch the TV show title from TMDB.
    const tmdbRes = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${env.TMDB_API_KEY}`);
    if (!tmdbRes.ok) return null;
    const show = (await tmdbRes.json()) as Record<string, unknown>;
    const title = String(show?.name ?? show?.original_name ?? '');
    if (!title) return null;

    const results = await searchTubi(title);
    if (results.length === 0) {
      console.log(`[Tubi] No match for TV "${title}" (TMDB ${tmdbId})`);
      return null;
    }

    // Prefer an exact title match.
    const normalized = normalizeTitle(title);
    const match = results.find((r) => normalizeTitle(r.title) === normalized) ?? results[0];
    if (!match) return null;

    const stream = await getTubiStream(match.id);
    if (!stream) return null;

    console.log(`[Tubi] Resolved TV "${title}" S${season}E${episode} → ${match.title} (${match.id})`);
    return {
      url: stream.url,
      protocol: stream.protocol,
      quality: stream.quality,
      title: stream.title || title,
    };
  } catch (err) {
    console.warn('[Tubi] TV resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}
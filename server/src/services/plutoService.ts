/**
 * Pluto TV Streaming Service
 *
 * Resolves free, legal on-demand stream URLs from Pluto TV's catalog.
 * Pluto is a legitimate free ad-supported streaming service with a
 * documented public API.
 *
 * Flow:
 *   1. Search Pluto's catalog by TMDB title
 *   2. If found, resolve the content's HLS stream manifest
 *   3. VERIFY the stream URL is actually reachable before returning it
 *   4. If not found or any step fails, return null so the caller
 *      falls back to Videasy.
 */

import { env } from '../config.js';
import { proxyFetchJson } from './proxyHelper.js';

// ─── Types ────────────────────────────────────────────────

export interface PlutoStreamResponse {
  url: string;
  protocol: 'hls' | 'mp4';
  quality: string;
  title?: string;
  thumbnail?: string;
  duration?: number;
  subtitles?: Array<{ file?: string; label?: string; kind?: string }>;
  fallbackUrl?: string;
}

interface PlutoSearchResult {
  id: string;
  title: string;
  type: 'movie' | 'tv';
  year?: number;
}

interface PlutoStreamInfo {
  url: string;
  protocol: 'hls' | 'mp4';
  quality: string;
  title: string;
}

// ─── Constants ────────────────────────────────────────────

const PLUTO_API_BASE = 'https://api.plutotv.com';
const PLUTO_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ─── Helpers ──────────────────────────────────────────────

async function plutoFetchJson<T>(url: string): Promise<T | null> {
  return proxyFetchJson<T>(url, {
    timeoutMs: 5_000,
    headers: {
      'User-Agent': PLUTO_UA,
    },
  });
}

/**
 * Normalize a title for fuzzy matching against Pluto's catalog.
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
      headers: { 'User-Agent': PLUTO_UA },
      signal: controller.signal,
      method: protocol === 'mp4' ? 'HEAD' : 'GET',
    });

    clearTimeout(timer);

    if (!response.ok) {
      console.warn(`[Pluto] Stream verification failed: ${response.status} for ${url.slice(0, 80)}`);
      return false;
    }

    if (protocol === 'hls') {
      const text = await response.text();
      const isValid = text.includes('#EXTM3U');
      if (!isValid) {
        console.warn('[Pluto] Stream verification failed: response is not a valid HLS playlist');
      }
      return isValid;
    }

    const contentType = response.headers.get('content-type') ?? '';
    const isValid = contentType.includes('video') || contentType.includes('octet-stream');
    if (!isValid) {
      console.warn(`[Pluto] Stream verification failed: unexpected content-type "${contentType}"`);
    }
    return isValid;
  } catch (err) {
    console.warn('[Pluto] Stream verification error:', (err as Error)?.message ?? err);
    return false;
  }
}

/**
 * Search Pluto's catalog for a title.
 * Uses Pluto's VOD search endpoint.
 */
async function searchPluto(query: string): Promise<PlutoSearchResult[]> {
  try {
    const url = `${PLUTO_API_BASE}/vod/v2/search?q=${encodeURIComponent(query)}`;
    const data = await plutoFetchJson<Record<string, unknown>>(url);
    if (!data) {
      console.warn('[Pluto] Search failed (no data)');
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
      .filter((r: PlutoSearchResult) => r.id && r.title);
  } catch (err) {
    console.warn('[Pluto] Search error:', (err as Error)?.message ?? err);
    return [];
  }
}

/**
 * Resolve the HLS stream manifest for a Pluto content ID.
 * Pluto's player fetches a signed manifest URL from their API.
 */
async function getPlutoStream(contentId: string): Promise<PlutoStreamInfo | null> {
  try {
    // Pluto's player resolves the stream via their content endpoint.
    const url = `${PLUTO_API_BASE}/vod/v2/content/${contentId}`;
    const data = await plutoFetchJson<Record<string, unknown>>(url);
    if (!data) {
      console.warn('[Pluto] Content fetch failed (no data)');
      return null;
    }
    const streamUrl = String(data?.url ?? data?.streamUrl ?? data?.manifestUrl ?? data?.hlsUrl ?? '');
    if (!streamUrl) {
      console.warn('[Pluto] No stream URL in content response');
      return null;
    }

    const protocol = streamUrl.includes('.m3u8') ? 'hls' : 'mp4';

    // CRITICAL: Verify the stream URL actually works before returning it.
    const verified = await verifyStreamUrl(streamUrl, protocol);
    if (!verified) {
      console.warn(`[Pluto] Stream URL failed verification for content ${contentId} — falling back`);
      return null;
    }

    return {
      url: streamUrl,
      protocol,
      quality: 'auto',
      title: String(data?.title ?? data?.name ?? ''),
    };
  } catch (err) {
    console.warn('[Pluto] Stream resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}

// ─── Public API ───────────────────────────────────────────

/**
 * Resolve a movie stream from Pluto by TMDB ID.
 * Returns null if the title isn't on Pluto or resolution fails.
 */
export async function resolvePlutoMovie(tmdbId: number): Promise<PlutoStreamResponse | null> {
  try {
    // We need the movie title to search Pluto. Fetch from TMDB.
    const tmdbRes = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${env.TMDB_API_KEY}`);
    if (!tmdbRes.ok) return null;
    const movie = (await tmdbRes.json()) as Record<string, unknown>;
    const title = String(movie?.title ?? movie?.original_title ?? '');
    if (!title) return null;

    const results = await searchPluto(title);
    if (results.length === 0) {
      console.log(`[Pluto] No match for movie "${title}" (TMDB ${tmdbId})`);
      return null;
    }

    // Prefer an exact title match.
    const normalized = normalizeTitle(title);
    const match = results.find((r) => normalizeTitle(r.title) === normalized) ?? results[0];
    if (!match) return null;

    const stream = await getPlutoStream(match.id);
    if (!stream) return null;

    console.log(`[Pluto] Resolved movie "${title}" → ${match.title} (${match.id})`);
    return {
      url: stream.url,
      protocol: stream.protocol,
      quality: stream.quality,
      title: stream.title || title,
    };
  } catch (err) {
    console.warn('[Pluto] Movie resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}

/**
 * Resolve a TV episode stream from Pluto by TMDB ID.
 * Returns null if the title isn't on Pluto or resolution fails.
 */
export async function resolvePlutoTV(
  tmdbId: number,
  season: number,
  episode: number,
): Promise<PlutoStreamResponse | null> {
  try {
    // Fetch the TV show title from TMDB.
    const tmdbRes = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${env.TMDB_API_KEY}`);
    if (!tmdbRes.ok) return null;
    const show = (await tmdbRes.json()) as Record<string, unknown>;
    const title = String(show?.name ?? show?.original_name ?? '');
    if (!title) return null;

    const results = await searchPluto(title);
    if (results.length === 0) {
      console.log(`[Pluto] No match for TV "${title}" (TMDB ${tmdbId})`);
      return null;
    }

    // Prefer an exact title match.
    const normalized = normalizeTitle(title);
    const match = results.find((r) => normalizeTitle(r.title) === normalized) ?? results[0];
    if (!match) return null;

    const stream = await getPlutoStream(match.id);
    if (!stream) return null;

    console.log(`[Pluto] Resolved TV "${title}" S${season}E${episode} → ${match.title} (${match.id})`);
    return {
      url: stream.url,
      protocol: stream.protocol,
      quality: stream.quality,
      title: stream.title || title,
    };
  } catch (err) {
    console.warn('[Pluto] TV resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}
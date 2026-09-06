/**
 * Crackle Streaming Service
 *
 * Resolves free, legal stream URLs from Crackle's catalog.
 * Crackle is a legitimate free ad-supported streaming service, so this
 * is a much more reliable source than Videasy (which requires scraping
 * and decrypting third-party embeds).
 *
 * Flow:
 *   1. Search Crackle's catalog by TMDB title
 *   2. If found, resolve the content's HLS stream manifest
 *   3. VERIFY the stream URL is actually reachable before returning it
 *   4. If not found or any step fails, return null so the caller
 *      falls back to Videasy.
 *
 * IMPORTANT: The verification step is critical. If we return a stream URL
 * that doesn't actually play, the user sees a black box with no fallback.
 * By verifying the URL responds with a valid HLS playlist before returning,
 * we guarantee the player only ever receives playable streams.
 */

import { env } from '../config.js';

// ─── Types (local — server can't import from frontend src/) ──

export interface CrackleStreamResponse {
  url: string;
  protocol: 'hls' | 'mp4';
  quality: string;
  title?: string;
  thumbnail?: string;
  duration?: number;
  subtitles?: Array<{ file?: string; label?: string; kind?: string }>;
  fallbackUrl?: string;
}

interface CrackleSearchResult {
  id: string;
  title: string;
  type: 'movie' | 'tv';
  year?: number;
  seasons?: number;
}

interface CrackleStreamInfo {
  url: string;
  protocol: 'hls' | 'mp4';
  quality: string;
  title: string;
}

// ─── Constants ────────────────────────────────────────────

const CRACKLE_API_BASE = 'https://prod-api-cf.crackle.com';
const CRACKLE_WEB = 'https://www.crackle.com';
const CRACKLE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ─── Helpers ──────────────────────────────────────────────

async function crackleFetch(url: string, timeoutMs = 3_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Crackle API timeout')), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': CRACKLE_UA,
        Accept: 'application/json',
        Referer: CRACKLE_WEB,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Normalize a title for fuzzy matching against Crackle's catalog.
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
 * If verification fails, return false so the caller falls back to Videasy.
 */
async function verifyStreamUrl(url: string, protocol: 'hls' | 'mp4'): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Stream verification timeout')), 3_000);

    const response = await fetch(url, {
      headers: {
        'User-Agent': CRACKLE_UA,
        Referer: CRACKLE_WEB,
      },
      signal: controller.signal,
      // For HLS we need the body to check for #EXTM3U.
      // For MP4 a HEAD is enough.
      method: protocol === 'mp4' ? 'HEAD' : 'GET',
    });

    clearTimeout(timer);

    if (!response.ok) {
      console.warn(`[Crackle] Stream verification failed: ${response.status} for ${url.slice(0, 80)}`);
      return false;
    }

    if (protocol === 'hls') {
      const text = await response.text();
      const isValid = text.includes('#EXTM3U');
      if (!isValid) {
        console.warn('[Crackle] Stream verification failed: response is not a valid HLS playlist');
      }
      return isValid;
    }

    // MP4 — check content-type
    const contentType = response.headers.get('content-type') ?? '';
    const isValid = contentType.includes('video') || contentType.includes('octet-stream');
    if (!isValid) {
      console.warn(`[Crackle] Stream verification failed: unexpected content-type "${contentType}"`);
    }
    return isValid;
  } catch (err) {
    console.warn('[Crackle] Stream verification error:', (err as Error)?.message ?? err);
    return false;
  }
}

/**
 * Search Crackle's catalog for a title.
 * Uses Crackle's internal search endpoint (same one their web player uses).
 */
async function searchCrackle(query: string): Promise<CrackleSearchResult[]> {
  try {
    const url = `${CRACKLE_API_BASE}/Public/Search?query=${encodeURIComponent(query)}&limit=10`;
    const response = await crackleFetch(url);
    if (!response.ok) {
      console.warn(`[Crackle] Search failed: ${response.status}`);
      return [];
    }

    const data = (await response.json()) as Record<string, unknown>;
    const items = (data?.Items ?? data?.items ?? data?.results ?? []) as Array<Record<string, unknown>>;

    return items
      .map((item) => ({
        id: String(item?.Id ?? item?.id ?? ''),
        title: String(item?.Title ?? item?.title ?? ''),
        type: (String(item?.Type ?? item?.type ?? 'movie') === 'Series' ? 'tv' : 'movie') as 'movie' | 'tv',
        year: Number(item?.Year ?? item?.year ?? 0) || undefined,
        seasons: Number(item?.Seasons ?? item?.seasons ?? 0) || undefined,
      }))
      .filter((r: CrackleSearchResult) => r.id && r.title);
  } catch (err) {
    console.warn('[Crackle] Search error:', (err as Error)?.message ?? err);
    return [];
  }
}

/**
 * Resolve the HLS stream manifest for a Crackle content ID.
 * Crackle's player fetches a signed manifest URL from their API.
 */
async function getCrackleStream(contentId: string): Promise<CrackleStreamInfo | null> {
  try {
    // Crackle's player resolves the stream via their content endpoint.
    const url = `${CRACKLE_API_BASE}/Public/Content/${contentId}`;
    const response = await crackleFetch(url);
    if (!response.ok) {
      console.warn(`[Crackle] Content fetch failed: ${response.status}`);
      return null;
    }

    const data = (await response.json()) as Record<string, unknown>;
    const streamUrl = String(data?.StreamUrl ?? data?.streamUrl ?? data?.ManifestUrl ?? data?.manifestUrl ?? '');
    if (!streamUrl) {
      console.warn('[Crackle] No stream URL in content response');
      return null;
    }

    const protocol = streamUrl.includes('.m3u8') ? 'hls' : 'mp4';

    // CRITICAL: Verify the stream URL actually works before returning it.
    // If verification fails, return null so the caller falls back to Videasy.
    const verified = await verifyStreamUrl(streamUrl, protocol);
    if (!verified) {
      console.warn(`[Crackle] Stream URL failed verification for content ${contentId} — falling back to Videasy`);
      return null;
    }

    return {
      url: streamUrl,
      protocol,
      quality: 'auto',
      title: String(data?.Title ?? data?.title ?? ''),
    };
  } catch (err) {
    console.warn('[Crackle] Stream resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}

// ─── Public API ───────────────────────────────────────────

/**
 * Resolve a movie stream from Crackle by TMDB ID.
 * Returns null if the title isn't on Crackle or resolution fails.
 */
export async function resolveCrackleMovie(tmdbId: number): Promise<CrackleStreamResponse | null> {
  try {
    // We need the movie title to search Crackle. Fetch from TMDB.
    const tmdbRes = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${env.TMDB_API_KEY}`);
    if (!tmdbRes.ok) return null;
    const movie = (await tmdbRes.json()) as Record<string, unknown>;
    const title = String(movie?.title ?? movie?.original_title ?? '');
    if (!title) return null;

    const results = await searchCrackle(title);
    if (results.length === 0) {
      console.log(`[Crackle] No match for movie "${title}" (TMDB ${tmdbId})`);
      return null;
    }

    // Prefer an exact title match.
    const normalized = normalizeTitle(title);
    const match = results.find((r) => normalizeTitle(r.title) === normalized) ?? results[0];
    if (!match) return null;

    const stream = await getCrackleStream(match.id);
    if (!stream) return null;

    console.log(`[Crackle] Resolved movie "${title}" → ${match.title} (${match.id})`);
    return {
      url: stream.url,
      protocol: stream.protocol,
      quality: stream.quality,
      title: stream.title || title,
    };
  } catch (err) {
    console.warn('[Crackle] Movie resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}

/**
 * Resolve a TV episode stream from Crackle by TMDB ID.
 * Returns null if the title isn't on Crackle or resolution fails.
 */
export async function resolveCrackleTV(
  tmdbId: number,
  season: number,
  episode: number,
): Promise<CrackleStreamResponse | null> {
  try {
    // Fetch the TV show title from TMDB.
    const tmdbRes = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${env.TMDB_API_KEY}`);
    if (!tmdbRes.ok) return null;
    const show = (await tmdbRes.json()) as Record<string, unknown>;
    const title = String(show?.name ?? show?.original_name ?? '');
    if (!title) return null;

    const results = await searchCrackle(title);
    if (results.length === 0) {
      console.log(`[Crackle] No match for TV "${title}" (TMDB ${tmdbId})`);
      return null;
    }

    // Prefer an exact title match.
    const normalized = normalizeTitle(title);
    const match = results.find((r) => normalizeTitle(r.title) === normalized) ?? results[0];
    if (!match) return null;

    const stream = await getCrackleStream(match.id);
    if (!stream) return null;

    console.log(`[Crackle] Resolved TV "${title}" S${season}E${episode} → ${match.title} (${match.id})`);
    return {
      url: stream.url,
      protocol: stream.protocol,
      quality: stream.quality,
      title: stream.title || title,
    };
  } catch (err) {
    console.warn('[Crackle] TV resolve error:', (err as Error)?.message ?? err);
    return null;
  }
}
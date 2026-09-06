/**
 * Streaming Service
 *
 * Frontend API client for streaming video content.
 * FFmpeg captures video from Videasy's embed player in real-time and
 * streams it as MP4 to our custom VideoPlayer with full controls.
 *
 * The user gets Videasy's reliable sources but plays in our custom player.
 */

import type {
  StreamDiscoverResponse,
  StreamPlayResponse,
  SubtitlesResponse,
  StreamProtocol,
} from '@/features/player/types';

// During development the Vite dev server proxies /api to the backend
// (see vite.config.ts), so a relative base keeps everything working
// regardless of which port the Express server runs on.
const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
// 20s — the server now tries Tubi + Pluto in parallel (5s) then falls
// back to Videasy (up to 15s). 20s gives the full chain enough time
// without making the user wait too long.
const TIMEOUT = 20_000;

// ─── Videasy Stream Discovery ─────────────────────────────

/**
 * Get available stream options for a movie via Videasy capture.
 */
export async function discoverMovieStreams(tmdbId: number): Promise<StreamDiscoverResponse> {
  try {
    const response = await fetch(`${API_BASE}/api/stream/videasy/movie/${tmdbId}`, {
      signal: AbortSignal.timeout(TIMEOUT),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Server error: ${response.status}`);
    }

    return response.json();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to discover streams';
    return { status: 'error', sources: [], error: message };
  }
}

/**
 * Get available stream options for a TV episode via Videasy capture.
 */
export async function discoverTVStreams(
  tmdbId: number,
  season: number,
  episode: number,
): Promise<StreamDiscoverResponse> {
  try {
    const response = await fetch(
      `${API_BASE}/api/stream/videasy/tv/${tmdbId}/${season}/${episode}`,
      { signal: AbortSignal.timeout(TIMEOUT) },
    );

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Server error: ${response.status}`);
    }

    return response.json();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to discover streams';
    return { status: 'error', sources: [], error: message };
  }
}

// ─── Play Stream (direct playback URL) ────────────────────

/**
 * Get the best stream URL + metadata for a movie.
 */
export async function getMovieManifest(tmdbId: number): Promise<StreamPlayResponse | null> {
  try {
    const response = await fetch(`${API_BASE}/api/stream/manifest/movie/${tmdbId}`, {
      signal: AbortSignal.timeout(TIMEOUT),
    });

    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

/**
 * Get the best stream URL + metadata for a TV episode.
 */
export async function getTVManifest(
  tmdbId: number,
  season: number,
  episode: number,
): Promise<StreamPlayResponse | null> {
  try {
    const response = await fetch(
      `${API_BASE}/api/stream/manifest/tv/${tmdbId}/${season}/${episode}`,
      { signal: AbortSignal.timeout(TIMEOUT) },
    );

    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

/**
 * Backwards-compatible alias for the previous play helper name.
 */
export async function getMoviePlayStream(tmdbId: number): Promise<StreamPlayResponse | null> {
  return getMovieManifest(tmdbId);
}

/**
 * Backwards-compatible alias for the previous play helper name.
 */
export async function getTVPlayStream(
  tmdbId: number,
  season: number,
  episode: number,
): Promise<StreamPlayResponse | null> {
  return getTVManifest(tmdbId, season, episode);
}

// ─── Subtitles ────────────────────────────────────────────

/**
 * Get available subtitles for content.
 * Always uses OpenSubtitles — no embedded Videasy subtitle tracks.
 */
export async function getSubtitles(
  tmdbId: number,
  mediaType: 'movie' | 'tv',
  season?: number,
  episode?: number,
): Promise<SubtitlesResponse> {
  try {
    const params = new URLSearchParams({ type: mediaType });
    if (season !== undefined) params.set('season', String(season));
    if (episode !== undefined) params.set('episode', String(episode));

    const response = await fetch(
      `${API_BASE}/api/stream/subtitles/${tmdbId}?${params}`,
      { signal: AbortSignal.timeout(10_000) },
    );

    if (!response.ok) {
      return { status: 'not_found', tracks: [], error: 'Failed to fetch subtitles' };
    }

    return response.json();
  } catch {
    return { status: 'not_found', tracks: [], error: 'Subtitle service unavailable' };
  }
}

// ─── URL Helpers ──────────────────────────────────────────

/**
 * Resolve a stream URL against the API base.
 * If the URL starts with '/', prefix it with the API base.
 */
export function resolveStreamUrl(url: string): string {
  if (url.startsWith('/')) return `${API_BASE}${url}`;
  return url;
}

/**
 * Parse stream protocol from a URL.
 */
export function getProtocolFromUrl(url: string): StreamProtocol {
  if (url.includes('.m3u8')) return 'hls';
  if (url.includes('.mpd')) return 'dash';
  if (url.includes('.mp4')) return 'mp4';
  if (url.includes('.webm')) return 'webm';
  return 'mp4';
}

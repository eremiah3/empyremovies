/**
 * Subtitle Service
 *
 * Fetches subtitles from OpenSubtitles for video content, and normalizes
 * any subtitle source (raw VTT or HLS subtitle media playlist) into a
 * single playable WebVTT file served through our own proxy.
 */

import { env } from '../config.js';

// ─── Types ────────────────────────────────────────────────

export interface SubtitleTrack {
  id: string;
  language: string;
  languageCode: string;
  format: 'srt' | 'vtt' | 'ass' | 'ssa';
  url?: string;
  source: 'embedded' | 'opensubtitles' | 'external';
}

export interface SubtitleResult {
  status: 'found' | 'not_found';
  tracks: SubtitleTrack[];
  error?: string;
}

// ─── OpenSubtitles API (free, no auth needed for basic search) ─

const OPENSUBTITLES_API = 'https://rest.opensubtitles.org/search';

/**
 * Search for subtitles on OpenSubtitles by IMDb ID or TMDB ID.
 * NOTE: Free tier may require basic auth. We use a shared API key approach.
 */
async function searchOpenSubtitles(
  query: string,
  season?: number,
  episode?: number,
): Promise<SubtitleTrack[]> {
  try {
    // OpenSubtitles API v1 (deprecated but still works for basic lookups)
    // For production, consider using their v3 API with proper auth
    const url = `${OPENSUBTITLES_API}/imdbid-${query.replace('tt', '')}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'ETMovies v1.0',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) return [];

    const data = (await response.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(data)) return [];

    return data
      .filter((sub) => {
        // Filter by season/episode if provided
        if (season !== undefined) {
          const subSeason = typeof sub.SubSeason === 'string' ? parseInt(sub.SubSeason, 10) : sub.SubSeason;
          if (subSeason !== season) return false;
        }
        if (episode !== undefined) {
          const subEpisode = typeof sub.SubEpisode === 'string' ? parseInt(sub.SubEpisode, 10) : sub.SubEpisode;
          if (subEpisode !== episode) return false;
        }
        return true;
      })
      .map((sub) => {
        const lang = String(sub.LanguageName || 'Unknown');
        const code = String(sub.SubLanguageID || 'en').toLowerCase();
        const subUrl = String(sub.SubDownloadLink || sub.SubtitlesLink || '');
        const format = subUrl.endsWith('.srt') ? 'srt' : subUrl.endsWith('.vtt') ? 'vtt' : 'srt';

        return {
          id: `opensub-${code}-${String(sub.IDSubtitleFile || Math.random())}`,
          language: lang,
          languageCode: code,
          format: format as 'srt' | 'vtt',
          url: subUrl,
          source: 'opensubtitles' as const,
        };
      });
  } catch (err) {
    console.error('[Subtitles] OpenSubtitles search error:', (err as Error).message);
    return [];
  }
}

// ─── Main Subtitle Service ───────────────────────────────

interface SubtitleSearchParams {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  title?: string;
  year?: number;
}

/**
 * Get available subtitles for a piece of content.
 * Tries multiple sources to find the best subtitles.
 */
export async function getSubtitles(
  params: SubtitleSearchParams,
): Promise<SubtitleResult> {
  const { tmdbId, mediaType, season, episode, title, year } = params;
  const tracks: SubtitleTrack[] = [];

  // 1. Try to get IMDb ID from TMDB (for OpenSubtitles lookup)
  try {
    const tmdbPath = mediaType === 'movie' ? `/movie/${tmdbId}/external_ids` : `/tv/${tmdbId}/external_ids`;
    const tmdbKey = env.TMDB_API_KEY || '';
    if (tmdbKey) {
      const response = await fetch(
        `https://api.themoviedb.org/3${tmdbPath}?api_key=${tmdbKey}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (response.ok) {
        const data = (await response.json()) as { imdb_id?: string };
        if (data.imdb_id) {
          const openSubs = await searchOpenSubtitles(data.imdb_id, season, episode);
          tracks.push(...openSubs);
        }
      }
    }
  } catch {
    // Fallback: try searching by title
    if (title) {
      const searchQuery = `${title} ${year || ''}`.trim();
      const openSubs = await searchOpenSubtitles(searchQuery, season, episode);
      tracks.push(...openSubs);
    }
  }

  // 2. Always include a default English track if none found
  if (tracks.length === 0) {
    tracks.push({
      id: 'auto-en',
      language: 'English (auto)',
      languageCode: 'en',
      format: 'vtt',
      source: 'external',
    });
  }

  return tracks.length > 0
    ? { status: 'found', tracks }
    : { status: 'not_found', tracks: [], error: 'No subtitles found' };
}

/**
 * Convert subtitle content to WebVTT format (browser-compatible).
 */
export function convertToVTT(content: string, format: 'srt' | 'ass' | 'ssa'): string {
  if (format === 'srt') {
    return srtToVTT(content);
  }
  if (format === 'ass' || format === 'ssa') {
    return assToVTT(content);
  }
  // Already VTT
  return content;
}

function srtToVTT(srt: string): string {
  let vtt = 'WEBVTT\n\n';
  vtt += srt
    .replace(/\r\n/g, '\n')
    .replace(/,(\d{3})/g, '.$1'); // SRT uses comma as decimal separator, VTT uses dot
  return vtt;
}

function assToVTT(ass: string): string {
  // Basic ASS-to-VTT conversion
  const events = ass.split('\n').filter((line) => line.startsWith('Dialogue:'));
  let vtt = 'WEBVTT\n\n';

  for (const event of events) {
    const parts = event.split(',');
    if (parts.length < 10) continue;

    const start = parts[1].trim().replace('.', ',');
    const end = parts[2].trim().replace('.', ',');
    const text = parts.slice(9).join(',').replace(/{[^}]*}/g, '').replace(/\\N/g, '\n');

    vtt += `${start} --> ${end}\n${text.trim()}\n\n`;
  }

  return vtt;
}

/**
 * Fetch subtitle content from a URL.
 */
export async function fetchSubtitleContent(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      headers: {
        'User-Agent': 'ETMovies v1.0',
      },
    });

    if (!response.ok) return null;
    return response.text();
  } catch {
    return null;
  }
}

/**
 * Resolve a subtitle source into a single playable WebVTT string.
 *
 * Handles two upstream shapes:
 *  - Direct .vtt files: fetched and returned as-is.
 *  - HLS subtitle media playlists (.m3u8 listing .vtt segments, as returned
 *    by Tubi/Pluto's HLS manifests): fetched, segment URLs resolved against
 *    the playlist's own URL, each segment fetched, and all cues concatenated
 *    under a single WEBVTT header.
 *
 * Returns null if the source can't be resolved into valid WebVTT, so the
 * caller can skip that track instead of serving something unplayable.
 */
export async function resolvePlayableVtt(sourceUrl: string): Promise<string | null> {
  try {
    const res = await fetch(sourceUrl, {
      headers: { 'User-Agent': 'ETMovies v1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const body = await res.text();

    // Case 1: already WebVTT — pass through unchanged.
    if (body.trim().startsWith('WEBVTT')) {
      return body;
    }

    // Case 2: HLS subtitle media playlist — pull segment URLs and merge
    // their cues into one WebVTT file. FFmpeg/hls.js aren't involved here;
    // this is purely for feeding the browser's native <track> element,
    // which can only parse a single flat WebVTT document.
    if (body.includes('#EXTM3U')) {
      const lines = body.split('\n');
      const segmentUrls: string[] = [];
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        segmentUrls.push(new URL(trimmed, sourceUrl).href);
      }
      if (segmentUrls.length === 0) return null;

      let merged = 'WEBVTT\n\n';
      let mergedAny = false;
      for (const segUrl of segmentUrls) {
        try {
          const segRes = await fetch(segUrl, {
            headers: { 'User-Agent': 'ETMovies v1.0' },
            signal: AbortSignal.timeout(10_000),
          });
          if (!segRes.ok) continue;
          const segBody = await segRes.text();
          // Strip each segment's own WEBVTT header before concatenating,
          // so we don't end up with multiple "WEBVTT" markers mid-file.
          const cues = segBody.replace(/^WEBVTT[^\n]*\n+/, '');
          if (cues.trim()) {
            merged += cues.trim() + '\n\n';
            mergedAny = true;
          }
        } catch {
          // Skip a bad segment, keep the rest — a few missing cues is
          // better than failing the whole track.
        }
      }
      return mergedAny ? merged.trim() + '\n' : null;
    }

    return null;
  } catch (err) {
    console.warn('[Subtitles] resolvePlayableVtt error:', (err as Error)?.message ?? err);
    return null;
  }
}
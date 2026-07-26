

import { captureAndStream, generateQualityOptions } from './cocoaCutService.js';
import type { DownloadLink, CaptureOptions } from './cocoaCutService.js';
import type { Request, Response } from 'express';

// ─── In-Memory Metadata Cache ────────────────────────────

interface CacheEntry {
  results: DownloadLink[];
  expiresAt: number;
}

const metadataCache = new Map<string, CacheEntry>();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

function getCached(key: string): DownloadLink[] | null {
  const entry = metadataCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    metadataCache.delete(key);
    return null;
  }
  return entry.results;
}

function setCache(key: string, results: DownloadLink[]): void {
  metadataCache.set(key, { results, expiresAt: Date.now() + CACHE_TTL });
  if (metadataCache.size > 200) {
    const firstKey = metadataCache.keys().next().value;
    if (firstKey) metadataCache.delete(firstKey);
  }
}

// ─── Types ────────────────────────────────────────────────

export type { DownloadLink };

export interface DownloadResult {
  status: 'completed' | 'failed';
  results?: DownloadLink[];
  error?: string;
}

// ─── TMDB Helpers ─────────────────────────────────────────

const TMDB_API_KEY = process.env.TMDB_API_KEY || '';
const TMDB_BASE = 'https://api.themoviedb.org/3';

interface TMDBMovie {
  title: string;
  release_date?: string;
  runtime?: number;
}

interface TMDBTVShow {
  name: string;
  first_air_date?: string;
  episode_run_time?: number[];
}

async function tmdbFetch<T>(path: string): Promise<T | null> {
  try {
    const url = `${TMDB_BASE}${path}${path.includes('?') ? '&' : '?'}api_key=${TMDB_API_KEY}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return res.json() as Promise<T>;
  } catch {
    return null;
  }
}

async function getMovieMeta(tmdbId: number): Promise<{ title: string; runtime: number }> {
  const data = await tmdbFetch<TMDBMovie>(`/movie/${tmdbId}`);
  if (!data) return { title: `Movie ${tmdbId}`, runtime: 120 };
  return { title: data.title, runtime: data.runtime || 120 };
}

async function getTVMeta(tmdbId: number, season?: number, episode?: number): Promise<{ title: string; runtime: number }> {
  const data = await tmdbFetch<TMDBTVShow>(`/tv/${tmdbId}`);
  if (!data) return { title: `TV ${tmdbId}`, runtime: 45 };
  const runtime = (data.episode_run_time && data.episode_run_time[0]) || 45;
  let extra = '';
  if (season && episode) {
    extra = ' S' + String(season).padStart(2, '0') + 'E' + String(episode).padStart(2, '0');
  }
  return { title: data.name + extra, runtime };
}

export async function getMovieDownloadLinks(tmdbId: number): Promise<DownloadResult> {
  const cacheKey = 'movie:' + tmdbId;

  const cached = getCached(cacheKey);
  if (cached) {
    return { status: 'completed', results: cached };
  }

  const meta = await getMovieMeta(tmdbId);
  // Only available qualities: 1080p, 720p, 480p, 360p
  const results = generateQualityOptions(meta.title, meta.runtime);
  setCache(cacheKey, results);

  return { status: 'completed', results };
}

/**
 * Get download quality options for a TV episode.
 */
export async function getTVDownloadLinks(
  tmdbId: number,
  season: number,
  episode: number,
): Promise<DownloadResult> {
  const cacheKey = 'tv:' + tmdbId + ':' + season + ':' + episode;

  const cached = getCached(cacheKey);
  if (cached) {
    return { status: 'completed', results: cached };
  }

  const meta = await getTVMeta(tmdbId, season, episode);
  // Only available qualities: 1080p, 720p, 480p, 360p
  const results = generateQualityOptions(meta.title, meta.runtime);
  setCache(cacheKey, results);

  return { status: 'completed', results };
}

/**
 * Handle the actual download by capturing from the Videasy stream
 * and streaming the MP4 directly to the user.
 */
export async function handleDownload(
  req: Request,
  res: Response,
  tmdbId: number,
  quality: string,
  mediaType: 'movie' | 'tv',
  season?: number,
  episode?: number,
): Promise<void> {
  const meta = mediaType === 'movie'
    ? await getMovieMeta(tmdbId)
    : await getTVMeta(tmdbId, season, episode);

  const safeTitle = meta.title.replace(/[^a-zA-Z0-9\s\-_]/g, '').trim() || 'download';
  const opts: CaptureOptions = {
    mediaType,
    tmdbId,
    season,
    episode,
    quality,
    filename: safeTitle + '_' + quality + '.mp4',
  };

  await captureAndStream(req, res, opts);
}

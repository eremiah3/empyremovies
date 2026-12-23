/**
 * Vidsrc Source Service
 *
 * Provides Vidsrc embed URLs for movie/TV playback and attempts to
 * resolve playable HLS/DASH sources from Vidsrc's player pages
 * (best-effort; embed URL is always the reliable fallback).
 */
import { env } from '../config.js';

const VIDSRC_BASE = 'https://videasy.xyz';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const REFERER = 'https://videasy.xyz/';

const CACHE_TTL = 60_000;

interface CacheEntry {
  value: VidsrcResolvedSource;
  expiresAt: number;
}

const sourceCache = new Map<string, CacheEntry>();

function getCached(key: string): VidsrcResolvedSource | null {
  const entry = sourceCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sourceCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache(key: string, value: VidsrcResolvedSource): void {
  sourceCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL });
  if (sourceCache.size > 100) {
    const firstKey = sourceCache.keys().next().value;
    if (firstKey) sourceCache.delete(firstKey);
  }
}

export interface VidsrcSource {
  url: string;
  quality: string;
  type: 'hls' | 'dash' | 'mp4' | 'webm' | 'other';
}

export interface VidsrcResolvedSource {
  sources: VidsrcSource[];
  embedUrl: string;
  title?: string;
}

export interface VidsrcResolveOptions {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  title?: string;
  year?: string;
  season?: number;
  episode?: number;
  imdbId?: string;
}

// ─── Embed URL Builders ────────────────────────────────────

export function getVidsrcMovieEmbedUrl(tmdbId: number): string {
  return `${VIDSRC_BASE}/embed/movie/${tmdbId}`;
}

export function getVidsrcTVEmbedUrl(tmdbId: number, season: number, episode: number): string {
  return `${VIDSRC_BASE}/embed/tv/${tmdbId}/${season}/${episode}`;
}

export function getVidsrcEmbedUrl(opts: VidsrcResolveOptions): string {
  if (opts.mediaType === 'movie') return getVidsrcMovieEmbedUrl(opts.tmdbId);
  return getVidsrcTVEmbedUrl(opts.tmdbId, opts.season ?? 1, opts.episode ?? 1);
}

// ─── Source Resolution (best-effort) ───────────────────────

function classifyUrl(url: string): VidsrcSource['type'] {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8')) return 'hls';
  if (lower.includes('.mpd')) return 'dash';
  if (lower.includes('.mp4')) return 'mp4';
  if (lower.includes('.webm')) return 'webm';
  return 'other';
}

/**
 * Attempt to discover a playable HLS/DASH source from Vidsrc's embed page.
 *
 * Vidsrc wraps content in provider iframes (e.g. vidsrc.dev, embed2, etc.).
 * This function fetches the top-level embed page and looks for hints of
 * direct video URLs. If no direct source is found, it returns the embed URL
 * as the primary playback option (which the frontend plays in an iframe).
 */
async function tryResolveDirectSource(
  opts: VidsrcResolveOptions,
): Promise<VidsrcSource[] | null> {
  const embedUrl = getVidsrcEmbedUrl(opts);
  try {
    const res = await fetch(embedUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Referer: REFERER,
        Accept: 'text/html',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const html = await res.text();

    // Look for direct video URLs in the embed page.
    // Common patterns: "source": "https://...", "file": "https://...",
    // "src": "https://...", or a provider iframe URL.
    const sources: VidsrcSource[] = [];

    // Direct HLS/DASH/MP4 URLs
    const urlRegex = /(?:https?:)?\/\/[^"'\s<>]+?\.(?:m3u8|mpd|mp4|webm)(?:\?[^"'\s<>]*)?/gi;
    const matches = html.match(urlRegex);
    if (matches) {
      for (const raw of matches) {
        const url = raw.startsWith('//') ? `https:${raw}` : raw;
        if (!url.includes('videasy.xyz') && !url.includes('videasy')) {
          sources.push({
            url,
            quality: 'auto',
            type: classifyUrl(url),
          });
        }
      }
    }

    // JSON-encoded sources (common in embedded configs)
    const jsonSourceRegex = /"file"\s*:\s*"([^"]+)"/g;
    let jsonMatch: RegExpExecArray | null;
    while ((jsonMatch = jsonSourceRegex.exec(html)) !== null) {
      const url = jsonMatch[1];
      if (url.startsWith('http') && !url.includes('vidsrc.to')) {
        sources.push({
          url,
          quality: 'auto',
          type: classifyUrl(url),
        });
      }
    }

    if (sources.length > 0) return sources;
    return null;
  } catch {
    return null;
  }
}

export async function pickBestSource(
  sources: VidsrcSource[],
): Promise<VidsrcSource | null> {
  const hls = sources.filter((s) => s.type === 'hls');
  if (hls.length > 0) return hls[0];
  const dash = sources.find((s) => s.type === 'dash');
  if (dash) return dash;
  const mp4 = sources.find((s) => s.type === 'mp4');
  if (mp4) return mp4;
  return sources[0] ?? null;
}

/**
 * Resolve Vidsrc playback for a movie or TV episode.
 *
 * Always returns the embed URL as the guaranteed playback path.
 * Additionally attempts to find a direct HLS/DASH source so the custom
 * player can be used when possible.
 */
export async function resolveVidsrcSources(
  opts: VidsrcResolveOptions,
): Promise<VidsrcResolvedSource> {
  const key = `${opts.mediaType}:${opts.tmdbId}:${opts.season ?? ''}:${opts.episode ?? ''}`;
  const cached = getCached(key);
  if (cached) return cached;

  const embedUrl = getVidsrcEmbedUrl(opts);
  const directSources = await tryResolveDirectSource(opts);

  const result: VidsrcResolvedSource = {
    sources: directSources ?? [],
    embedUrl,
    title: opts.title,
  };
  setCache(key, result);
  return result;
}
// During development the Vite dev server proxies /api to the backend
// (see vite.config.ts), so a relative base keeps everything working
// regardless of which port the Express server runs on.
import { API_BASE_URL as API_BASE } from '@/shared/config/api';

// ─── Types ────────────────────────────────────────────────

export interface DownloadLink {
  id: string;
  quality: string;
  format: string;
  size?: number;
  filename: string;
  url?: string; // Direct proxy URL for discovered sources
  isPlaylist?: boolean; // True if HLS/m3u8
}

export interface DownloadResult {
  status: 'loading' | 'completed' | 'failed';
  results?: DownloadLink[];
  error?: string;
  cached?: boolean;
  source?: 'discovered' | 'estimated'; // How the sources were obtained
}

export interface QualityTier {
  key: string;
  label: string;
  shortLabel: string;
  badge: 'HD' | 'SD';
  description: string;
  recommended: boolean;
}

// ─── Quality Tiers ────────────────────────────────────────

export const QUALITY_TIERS: QualityTier[] = [
  {
    key: '1080p',
    label: '1080p Full HD',
    shortLabel: '1080p',
    badge: 'HD',
    description: '1920×1080 — Best balance',
    recommended: true,
  },
  {
    key: '720p',
    label: '720p HD',
    shortLabel: '720p',
    badge: 'HD',
    description: '1280×720 — Good quality',
    recommended: false,
  },
  {
    key: '480p',
    label: '480p SD',
    shortLabel: '480p',
    badge: 'SD',
    description: '854×480 — Standard',
    recommended: false,
  },
  {
    key: '360p',
    label: '360p SD',
    shortLabel: '360p',
    badge: 'SD',
    description: '640×360 — Low quality',
    recommended: false,
  },
];

// ─── Frontend Cache ───────────────────────────────────────

const cache = new Map<string, DownloadResult>();

function getCached(key: string): DownloadResult | null {
  const entry = cache.get(key);
  if (!entry) return null;
  return entry;
}

function setCache(key: string, result: DownloadResult): void {
  cache.set(key, result);
  if (cache.size > 100) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
}

// ─── Downloads: stream-capture based (same pipeline as the ad-free player) ──
//
// The server captures the source video in real-time via FFmpeg and streams it
// as an MP4. For downloads we hit the /api/downloads/stream/* endpoints, which
// add a Content-Disposition: attachment header so the browser saves the file
// instead of playing it. This is far more reliable than the old proxy approach
// (which pointed FFmpeg at a JS-rendered embed URL).

const QUALITY_OPTIONS = ['1080p', '720p', '480p', '360p'];

/**
 * Realistic streaming bitrates (Kbps) for each quality tier.
 *
 * These match what Netflix/YouTube-style H.264 web encodes actually use:
 *   - 1080p ≈ 3.5 Mbps video (NOT Blu-ray 8 Mbps)
 *   - 720p  ≈ 1.8 Mbps video
 *   - 480p  ≈ 900 Kbps video
 *   - 360p  ≈ 400 Kbps video
 *
 * With these values a 2-hour movie lands at:
 *   1080p ≈ 3.0 GB · 720p ≈ 1.6 GB · 480p ≈ 855 MB · 360p ≈ 398 MB
 * which is what users actually expect for web downloads.
 */
const SIZE_RATES: Record<string, { video: number; audio: number }> = {
  '1080p': { video: 3_500_000, audio: 128_000 },
  '720p':  { video: 1_800_000, audio: 128_000 },
  '480p':  { video: 900_000,   audio: 96_000 },
  '360p':  { video: 400_000,   audio: 64_000 },
};

/**
 * Estimate the resulting MP4 file size for a quality tier based on
 * video+audio bitrate and runtime. Uses the same formula as the server
 * so sizes match what the remuxed file will actually be (stream copy).
 */
function estimateSizeBytes(quality: string, runtimeMinutes: number): number {
  const bps = SIZE_RATES[quality] ?? SIZE_RATES['720p'];
  if (!bps) return 0;
  return Math.round(((bps.video + bps.audio) * runtimeMinutes * 60) / 8);
}

function buildCommand(
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  title: string,
  season?: number,
  episode?: number,
): { url: string; loopKey: string } {
  const safeTitle = title.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim() || (mediaType === 'movie' ? `movie_${tmdbId}` : `tv_${tmdbId}_s${season}e${episode}`);
  const params = new URLSearchParams({ title: safeTitle });
  const base = mediaType === 'movie'
    ? `${API_BASE}/api/downloads/stream/movie/${tmdbId}`
    : `${API_BASE}/api/downloads/stream/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;

  return { url: `${base}?${params.toString()}`, loopKey: (mediaType === 'movie' ? 'movie' : `tv:${tmdbId}:${season}:${episode}`) };
}

export async function discoverMovieDownloads(tmdbId: number, title?: string, runtimeMinutes?: number): Promise<DownloadResult> {
  const cacheKey = `discover:movie:${tmdbId}`;
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  try {
    const mediaTitle = title || `Movie ${tmdbId}`;
    const runtime = runtimeMinutes && runtimeMinutes > 0 ? runtimeMinutes : 120;
    const { url } = buildCommand('movie', tmdbId, mediaTitle);

    const links: DownloadLink[] = QUALITY_OPTIONS.map((q) => ({
      id: `stream_${q}`,
      quality: q,
      format: 'mp4',
      size: estimateSizeBytes(q, runtime),
      filename: `${mediaTitle.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim() || `movie_${tmdbId}`}_${q}.mp4`,
      url: `${url}&quality=${q}`,
    }));

    const result: DownloadResult = {
      status: 'completed',
      source: 'discovered',
      results: links,
    };
    setCache(cacheKey, result);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to prepare download';
    return { status: 'failed', error: message };
  }
}

export async function discoverTVDownloads(
  tmdbId: number,
  season: number,
  episode: number,
  title?: string,
  episodeRuntimeMinutes?: number,
): Promise<DownloadResult> {
  const cacheKey = `discover:tv:${tmdbId}:${season}:${episode}`;
  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  try {
    const mediaTitle = title || `TV ${tmdbId} S${season}E${episode}`;
    const runtime = episodeRuntimeMinutes && episodeRuntimeMinutes > 0 ? episodeRuntimeMinutes : 45;
    const { url } = buildCommand('tv', tmdbId, mediaTitle, season, episode);

    const links: DownloadLink[] = QUALITY_OPTIONS.map((q) => ({
      id: `stream_${q}`,
      quality: q,
      format: 'mp4',
      size: estimateSizeBytes(q, runtime),
      filename: `${mediaTitle.replace(/[^a-zA-Z0-9\s\-_.]/g, '').trim() || `tv_${tmdbId}_s${season}e${episode}`}_${q}.mp4`,
      url: `${url}&quality=${q}`,
    }));

    const result: DownloadResult = {
      status: 'completed',
      source: 'discovered',
      results: links,
    };
    setCache(cacheKey, result);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to prepare download';
    return { status: 'failed', error: message };
  }
}

// ─── Legacy: Estimated quality options ─────────────────

export async function getMovieDownloads(tmdbId: number): Promise<DownloadResult> {
  const cacheKey = `movie:${tmdbId}`;

  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  try {
    const response = await fetch(`${API_BASE}/api/downloads/movie/${tmdbId}`, {
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Server error: ${response.status}`);
    }

    const result = await response.json() as DownloadResult;
    result.status = result.status === 'completed' ? 'completed' : 'failed';

    if (result.status === 'completed' || result.status === 'failed') {
      setCache(cacheKey, result);
    }

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch download links';
    return { status: 'failed', error: message };
  }
}

export async function getTVDownloads(tmdbId: number, season: number, episode: number): Promise<DownloadResult> {
  const cacheKey = `tv:${tmdbId}:${season}:${episode}`;

  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  try {
    const response = await fetch(
      `${API_BASE}/api/downloads/tv/${tmdbId}/${season}/${episode}`,
      { signal: AbortSignal.timeout(10000) },
    );

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Server error: ${response.status}`);
    }

    const result = await response.json() as DownloadResult;
    result.status = result.status === 'completed' ? 'completed' : 'failed';

    if (result.status === 'completed' || result.status === 'failed') {
      setCache(cacheKey, result);
    }

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch download links';
    return { status: 'failed', error: message };
  }
}

export function getDownloadUrl(
  tmdbId: number,
  quality: string,
  mediaType: 'movie' | 'tv',
  season?: number,
  episode?: number,
): string {
  if (mediaType === 'movie') {
    return `${API_BASE}/api/downloads/movie/${tmdbId}/download/${quality}`;
  }
  return `${API_BASE}/api/downloads/tv/${tmdbId}/${season}/${episode}/download/${quality}`;
}

/**
 * Trigger a download by opening the URL in a new tab or using an anchor.
 * For discovered sources (with direct proxy URLs), we use the provided URL.
 * For estimated sources, we build the URL from parameters.
 */
export function triggerDownload(
  downloadUrlOrLink: string | DownloadLink,
  fallbackFilename?: string,
): void {
  const url = typeof downloadUrlOrLink === 'string'
    ? downloadUrlOrLink
    : (downloadUrlOrLink.url || `/api/downloads/proxy/${encodeURIComponent(downloadUrlOrLink.filename)}`);

  const filename = typeof downloadUrlOrLink === 'string'
    ? (fallbackFilename || 'download.mp4')
    : downloadUrlOrLink.filename;

  // Use a hidden anchor with same-tab download so the browser's download
  // manager handles it directly (no new tab). The server sets
  // Content-Disposition: attachment so the browser saves the file.
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function getQualityTier(quality?: string): QualityTier | undefined {
  if (!quality) return undefined;
  const q = quality.toLowerCase();
  if (q.includes('1080') || q.includes('full hd')) return QUALITY_TIERS[0];
  if (q.includes('720')) return QUALITY_TIERS[1];
  if (q.includes('480')) return QUALITY_TIERS[2];
  if (q.includes('360')) return QUALITY_TIERS[3];
  return undefined;
}

export function hasWatchedEnough(watchDurationSeconds: number): boolean {
  return watchDurationSeconds >= 5;
}

export function formatRemainingWatchTime(watchDurationSeconds: number): string {
  const remaining = Math.max(0, 5 - Math.floor(watchDurationSeconds));
  if (remaining <= 0) return 'Download is now available!';
  if (remaining === 1) return 'Watch 1 more second to unlock download';
  return `Watch ${remaining} more seconds to unlock download`;
}

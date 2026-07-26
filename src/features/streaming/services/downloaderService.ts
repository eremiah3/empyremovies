const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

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

// ─── New: Discover actual video sources ─────────────────

export async function discoverMovieDownloads(tmdbId: number, title?: string): Promise<DownloadResult> {
  const cacheKey = `discover:movie:${tmdbId}`;

  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  try {
    const params = new URLSearchParams();
    if (title) params.set('title', title);
    const query = params.toString() ? `?${params.toString()}` : '';

    const response = await fetch(`${API_BASE}/api/downloads/discover/movie/${tmdbId}${query}`, {
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Server error: ${response.status}`);
    }

    const result = await response.json() as DownloadResult;

    if (result.status === 'completed') {
      setCache(cacheKey, result);
    }

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch download sources';
    return { status: 'failed', error: message };
  }
}

export async function discoverTVDownloads(tmdbId: number, season: number, episode: number): Promise<DownloadResult> {
  const cacheKey = `discover:tv:${tmdbId}:${season}:${episode}`;

  const cached = getCached(cacheKey);
  if (cached) return { ...cached, cached: true };

  try {
    const response = await fetch(
      `${API_BASE}/api/downloads/discover/tv/${tmdbId}/${season}/${episode}`,
      { signal: AbortSignal.timeout(15000) },
    );

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Server error: ${response.status}`);
    }

    const result = await response.json() as DownloadResult;

    if (result.status === 'completed') {
      setCache(cacheKey, result);
    }

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch download sources';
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

  // Use an iframe for streaming downloads to keep page responsive
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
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

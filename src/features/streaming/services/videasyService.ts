import type { MediaType } from '@/shared/types/common';

const VIDSRC_BASE = 'https://videasy.xyz';

export interface BuildEmbedUrlParams {
  mediaType: MediaType;
  tmdbId: number;
  season?: number;
  episode?: number;
  progressSeconds?: number;
}

export function buildEmbedUrl(params: BuildEmbedUrlParams): string {
  const { mediaType, tmdbId, season, episode } = params;

  const path =
    mediaType === 'movie'
      ? `/embed/movie/${tmdbId}`
      : `/embed/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;

  return `${VIDSRC_BASE}${path}`;
}

export interface VidsrcPlayerEvent {
  progress?: number;
  timestamp?: number;
  duration?: number;
  season?: number;
  episode?: number;
}

export function parseVidsrcMessage(event: MessageEvent): VidsrcPlayerEvent | null {
  if (typeof event.origin !== 'string' || !event.origin.includes('vidsrc')) return null;

  const payload = event.data;
  if (!payload || typeof payload !== 'object') return null;

  const data = 'data' in payload && typeof payload.data === 'object' ? payload.data : payload;
  if (!data || typeof data !== 'object') return null;

  const record = data as Record<string, unknown>;
  const progress = typeof record.progress === 'number' ? record.progress : undefined;
  const timestamp = typeof record.timestamp === 'number' ? record.timestamp : undefined;
  const duration = typeof record.duration === 'number' ? record.duration : undefined;
  const season = typeof record.season === 'number' ? record.season : undefined;
  const episode = typeof record.episode === 'number' ? record.episode : undefined;

  if (progress === undefined && timestamp === undefined && duration === undefined) return null;

  return { progress, timestamp, duration, season, episode };
}

export function isEndedEvent(evt: VidsrcPlayerEvent): boolean {
  if (typeof evt.progress === 'number' && evt.progress >= 98) return true;
  if (
    typeof evt.timestamp === 'number' &&
    typeof evt.duration === 'number' &&
    evt.duration > 0
  ) {
    return evt.duration - evt.timestamp <= 2;
  }
  return false;
}

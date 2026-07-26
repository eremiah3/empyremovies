import type { MediaType } from '@/shared/types/common';

const VIDEASY_BASE = 'https://player.videasy.net';

export interface BuildEmbedUrlParams {
  mediaType: MediaType;
  tmdbId: number;
  season?: number;
  episode?: number;
  progressSeconds?: number;
}

export function buildEmbedUrl(params: BuildEmbedUrlParams): string {
  const { mediaType, tmdbId, season, episode, progressSeconds } = params;

  const path =
    mediaType === 'movie'
      ? `/movie/${tmdbId}`
      : `/tv/${tmdbId}/${season ?? 1}/${episode ?? 1}`;

  const url = new URL(`${VIDEASY_BASE}${path}`);
  if (progressSeconds && progressSeconds > 0) {
    url.searchParams.set('progress', String(Math.floor(progressSeconds)));
  }

  return url.toString();
}

export interface VideasyPlayerEvent {
  progress?: number;
  timestamp?: number;
  duration?: number;
  season?: number;
  episode?: number;
}

export function parseVideasyMessage(event: MessageEvent): VideasyPlayerEvent | null {
  if (typeof event.origin !== 'string' || !event.origin.includes('videasy')) return null;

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

export function isEndedEvent(evt: VideasyPlayerEvent): boolean {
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

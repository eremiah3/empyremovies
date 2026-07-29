/**
 * localStorage-based continue watching service.
 *
 * Works as a fallback when the user is not authenticated or when
 * Firestore is unavailable. Data is persisted locally so progress
 * survives page refreshes.
 */

import type { MediaType, ContinueWatchingDocument } from '@/shared/types/common';

const STORAGE_KEY = 'etm-continue-watching';
const MAX_ITEMS = 20;

function loadAll(): ContinueWatchingDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as ContinueWatchingDocument[];
  } catch {
    return [];
  }
}

function saveAll(items: ContinueWatchingDocument[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // localStorage quota exceeded — silently fail
  }
}

export async function getLocalContinueWatching(maxItems: number = 10): Promise<ContinueWatchingDocument[]> {
  const items = loadAll();
  return items
    .sort((a, b) => {
      const aTime = (a as any)._updatedAt ?? 0;
      const bTime = (b as any)._updatedAt ?? 0;
      return bTime - aTime;
    })
    .slice(0, maxItems);
}

export async function upsertLocalContinueWatching(
  mediaType: MediaType,
  mediaId: number,
  data: {
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    season?: number;
    episode?: number;
    progress: number;
    duration: number;
  },
): Promise<void> {
  const docId = `${mediaType}_${mediaId}${data.season ? `_s${data.season}` : ''}${data.episode ? `_e${data.episode}` : ''}`;
  const now = Date.now();

  const items = loadAll();
  const existingIndex = items.findIndex((item) => item.id === docId);

  const percentage = data.duration > 0 ? Math.round((data.progress / data.duration) * 100) : 0;

  const entry: ContinueWatchingDocument = {
    id: docId,
    userId: 'local',
    mediaType,
    mediaId,
    title: data.title,
    posterPath: data.posterPath ?? null,
    backdropPath: data.backdropPath ?? null,
    season: data.season,
    episode: data.episode,
    progress: data.progress,
    duration: data.duration,
    percentage,
    updatedAt: null as any,
  };
  (entry as any)._updatedAt = now;

  if (existingIndex >= 0) {
    items[existingIndex] = entry;
  } else {
    items.unshift(entry);
  }

  // Keep only the most recent items
  const trimmed = items.slice(0, MAX_ITEMS);
  saveAll(trimmed);
}

export async function removeLocalContinueWatching(
  mediaType: MediaType,
  mediaId: number,
  season?: number,
  episode?: number,
): Promise<void> {
  const docId = `${mediaType}_${mediaId}${season ? `_s${season}` : ''}${episode ? `_e${episode}` : ''}`;
  const items = loadAll().filter((item) => item.id !== docId);
  saveAll(items);
}
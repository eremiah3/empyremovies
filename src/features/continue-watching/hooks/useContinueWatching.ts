import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import * as continueWatchingService from '@/features/continue-watching/services/firestoreContinueWatching';
import type { ContinueWatchingDocument, MediaType } from '@/shared/types/common';

interface ContinueWatchingState {
  items: ContinueWatchingDocument[];
  loading: boolean;
  error: string | null;
}

export function useContinueWatching() {
  const user = useAuthStore((state) => state.user);
  const [state, setState] = useState<ContinueWatchingState>({
    items: [],
    loading: true,
    error: null,
  });

  const fetchItems = useCallback(async () => {
    if (!user) {
      setState({ items: [], loading: false, error: null });
      return;
    }

    try {
      const items = await continueWatchingService.getContinueWatching(user.uid);
      setState({ items, loading: false, error: null });
    } catch (err) {
      // Raw Firestore errors (e.g. a missing composite index) are logged
      // for debugging but never shown verbatim — the UI only ever sees a
      // friendly, generic message.
      console.error('[useContinueWatching] fetchItems failed', err);
      setState({
        items: [],
        loading: false,
        error: "We couldn't load your continue watching list right now.",
      });
    }
  }, [user]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const updateProgress = useCallback(
    async (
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
    ) => {
      if (!user) return;
      try {
        await continueWatchingService.upsertContinueWatching(
          user.uid,
          mediaType,
          mediaId,
          data,
        );
        await fetchItems();
      } catch (err) {
        console.error('[useContinueWatching] updateProgress failed', err);
      }
    },
    [user, fetchItems],
  );

  const removeItem = useCallback(
    async (mediaType: MediaType, mediaId: number, season?: number, episode?: number) => {
      if (!user) return;
      try {
        await continueWatchingService.removeContinueWatching(
          user.uid,
          mediaType,
          mediaId,
          season,
          episode,
        );
        setState((prev) => ({
          ...prev,
          items: prev.items.filter(
            (item) =>
              !(
                item.mediaType === mediaType &&
                item.mediaId === mediaId &&
                item.season === (season ?? null) &&
                item.episode === (episode ?? null)
              ),
          ),
        }));
      } catch {
        // silently fail
      }
    },
    [user],
  );

  return { ...state, updateProgress, removeItem, refresh: fetchItems };
}
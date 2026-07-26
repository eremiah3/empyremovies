import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import * as watchlistService from '@/features/watchlist/services/firestoreWatchlist';
import type { WatchlistDocument, MediaType } from '@/shared/types/common';

interface WatchlistState {
  items: WatchlistDocument[];
  loading: boolean;
  error: string | null;
}

export function useWatchlist() {
  const user = useAuthStore((state) => state.user);
  const [state, setState] = useState<WatchlistState>({
    items: [],
    loading: true,
    error: null,
  });

  const fetchWatchlist = useCallback(async () => {
    if (!user) {
      setState({ items: [], loading: false, error: null });
      return;
    }

    try {
      const items = await watchlistService.getWatchlist(user.uid);
      setState({ items, loading: false, error: null });
    } catch (err) {
      // Raw Firestore errors (e.g. a missing composite index) are logged
      // for debugging but never shown verbatim — the UI only ever sees a
      // friendly, generic message.
      console.error('[useWatchlist] fetchWatchlist failed', err);
      setState({
        items: [],
        loading: false,
        error: "We couldn't load your watchlist right now. Please try again shortly.",
      });
    }
  }, [user]);

  useEffect(() => {
    fetchWatchlist();
  }, [fetchWatchlist]);

  const addItem = useCallback(
    async (mediaType: MediaType, mediaId: number, title: string, posterPath: string | null) => {
      if (!user) return;
      try {
        await watchlistService.addToWatchlist(user.uid, mediaType, mediaId, title, posterPath);
        await fetchWatchlist();
      } catch {
        // silently fail
      }
    },
    [user, fetchWatchlist],
  );

  const removeItem = useCallback(
    async (mediaType: MediaType, mediaId: number) => {
      if (!user) return;
      try {
        await watchlistService.removeFromWatchlist(user.uid, mediaType, mediaId);
        setState((prev) => ({
          ...prev,
          items: prev.items.filter(
            (item) => !(item.mediaType === mediaType && item.mediaId === mediaId),
          ),
        }));
      } catch {
        // silently fail
      }
    },
    [user],
  );

  const checkItem = useCallback(
    async (mediaType: MediaType, mediaId: number): Promise<boolean> => {
      if (!user) return false;
      try {
        return await watchlistService.isInWatchlist(user.uid, mediaType, mediaId);
      } catch {
        return false;
      }
    },
    [user],
  );

  return { ...state, addItem, removeItem, checkItem, refresh: fetchWatchlist };
}
import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import * as favoritesService from '@/features/favorites/services/firestoreFavorites';
import type { FavoritesDocument, MediaType } from '@/shared/types/common';

interface FavoritesState {
  items: FavoritesDocument[];
  loading: boolean;
  error: string | null;
}

export function useFavorites() {
  const user = useAuthStore((state) => state.user);
  const [state, setState] = useState<FavoritesState>({
    items: [],
    loading: true,
    error: null,
  });

  const fetchFavorites = useCallback(async () => {
    if (!user) {
      setState({ items: [], loading: false, error: null });
      return;
    }

    try {
      const items = await favoritesService.getFavorites(user.uid);
      setState({ items, loading: false, error: null });
    } catch (err) {
      // Raw Firestore errors (e.g. a missing composite index) are logged
      // for debugging but never shown verbatim — the UI only ever sees a
      // friendly, generic message.
      console.error('[useFavorites] fetchFavorites failed', err);
      setState({
        items: [],
        loading: false,
        error: "We couldn't load your favorites right now. Please try again shortly.",
      });
    }
  }, [user]);

  useEffect(() => {
    fetchFavorites();
  }, [fetchFavorites]);

  const addItem = useCallback(
    async (mediaType: MediaType, mediaId: number, title: string, posterPath: string | null) => {
      if (!user) return;
      try {
        await favoritesService.addToFavorites(user.uid, mediaType, mediaId, title, posterPath);
        await fetchFavorites();
      } catch {
        // silently fail
      }
    },
    [user, fetchFavorites],
  );

  const removeItem = useCallback(
    async (mediaType: MediaType, mediaId: number) => {
      if (!user) return;
      try {
        await favoritesService.removeFromFavorites(user.uid, mediaType, mediaId);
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
        return await favoritesService.isInFavorites(user.uid, mediaType, mediaId);
      } catch {
        return false;
      }
    },
    [user],
  );

  return { ...state, addItem, removeItem, checkItem, refresh: fetchFavorites };
}
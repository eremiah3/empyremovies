import { useState, useEffect } from 'react';
import { tmdbService } from '@/shared/services/tmdb';
import type { TMDBTVDetails } from '@/shared/types/common';

interface TVDetailsState {
  data: TMDBTVDetails | null;
  loading: boolean;
  error: string | null;
}

export function useTVDetails(tvId: string): TVDetailsState {
  const [state, setState] = useState<TVDetailsState>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function fetchDetails() {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        const id = parseInt(tvId, 10);
        if (isNaN(id)) throw new Error('Invalid TV show ID');

        const data = await tmdbService.getTVDetails(id);

        if (!cancelled) {
          setState({ data, loading: false, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: err instanceof Error ? err.message : 'Failed to load TV details',
          });
        }
      }
    }

    fetchDetails();

    return () => {
      cancelled = true;
    };
  }, [tvId]);

  return state;
}
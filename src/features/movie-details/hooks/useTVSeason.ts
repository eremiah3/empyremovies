import { useState, useEffect } from 'react';
import { tmdbService } from '@/shared/services/tmdb';
import type { TMDBSeason, TMDBEpisode } from '@/shared/types/common';

type TMDBSeasonDetails = TMDBSeason & { episodes: TMDBEpisode[] };

interface TVSeasonState {
  data: TMDBSeasonDetails | null;
  loading: boolean;
  error: string | null;
}

export function useTVSeason(tvId: string, seasonNumber: number): TVSeasonState {
  const [state, setState] = useState<TVSeasonState>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function fetchSeason() {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        const id = parseInt(tvId, 10);
        if (isNaN(id)) throw new Error('Invalid TV show ID');

        const data = await tmdbService.getTVSeason(id, seasonNumber);

        if (!cancelled) {
          setState({ data, loading: false, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: err instanceof Error ? err.message : 'Failed to load season',
          });
        }
      }
    }

    fetchSeason();

    return () => {
      cancelled = true;
    };
  }, [tvId, seasonNumber]);

  return state;
}

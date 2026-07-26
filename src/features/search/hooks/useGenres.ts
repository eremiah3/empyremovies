import { useState, useEffect } from 'react';
import { tmdbService } from '@/shared/services/tmdb';
import type { TMDBGenre } from '@/shared/types/common';

interface GenresState {
  movieGenres: TMDBGenre[];
  tvGenres: TMDBGenre[];
  loading: boolean;
  error: string | null;
}

export function useGenres(): GenresState {
  const [state, setState] = useState<GenresState>({
    movieGenres: [],
    tvGenres: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function fetchGenres() {
      try {
        const [movieGenres, tvGenres] = await Promise.all([
          tmdbService.getMovieGenres(),
          tmdbService.getTVGenres(),
        ]);

        if (!cancelled) {
          setState({
            movieGenres,
            tvGenres,
            loading: false,
            error: null,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err instanceof Error ? err.message : 'Failed to load genres',
          }));
        }
      }
    }

    fetchGenres();

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
import { useState, useEffect } from 'react';
import { tmdbService } from '@/shared/services/tmdb';
import type { TMDBMovieDetails } from '@/shared/types/common';

interface MovieDetailsState {
  data: TMDBMovieDetails | null;
  loading: boolean;
  error: string | null;
}

export function useMovieDetails(movieId: string): MovieDetailsState {
  const [state, setState] = useState<MovieDetailsState>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function fetchDetails() {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        const id = parseInt(movieId, 10);
        if (isNaN(id)) throw new Error('Invalid movie ID');

        const data = await tmdbService.getMovieDetails(id);

        if (!cancelled) {
          setState({ data, loading: false, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: err instanceof Error ? err.message : 'Failed to load movie details',
          });
        }
      }
    }

    fetchDetails();

    return () => {
      cancelled = true;
    };
  }, [movieId]);

  return state;
}
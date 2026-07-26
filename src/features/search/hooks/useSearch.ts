import { useState, useEffect } from 'react';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { tmdbService } from '@/shared/services/tmdb';
import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';
import { DEBOUNCE_MS, SEARCH_MIN_CHARS } from '@/shared/constants/config';

interface SearchState {
  results: (TMDBMovie | TMDBTVShow)[];
  loading: boolean;
  error: string | null;
  hasSearched: boolean;
}

export function useSearch(query: string) {
  const debouncedQuery = useDebounce(query, DEBOUNCE_MS);
  const [state, setState] = useState<SearchState>({
    results: [],
    loading: false,
    error: null,
    hasSearched: false,
  });

  useEffect(() => {
    if (debouncedQuery.length < SEARCH_MIN_CHARS) {
      setState({
        results: [],
        loading: false,
        error: null,
        hasSearched: false,
      });
      return;
    }

    let cancelled = false;

    async function performSearch() {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        const response = await tmdbService.searchMulti(debouncedQuery);

        if (!cancelled) {
          setState({
            results: response.results.filter(
              (item) => item.media_type === 'movie' || item.media_type === 'tv',
            ),
            loading: false,
            error: null,
            hasSearched: true,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            results: [],
            loading: false,
            error: err instanceof Error ? err.message : 'Search failed',
            hasSearched: true,
          });
        }
      }
    }

    performSearch();

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  return state;
}
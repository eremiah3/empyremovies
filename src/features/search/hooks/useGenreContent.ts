import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { tmdbService } from '@/shared/services/tmdb';
import type { TMDBMovie, TMDBTVShow, TMDBGenre } from '@/shared/types/common';

interface GenreContentState {
  items: (TMDBMovie | TMDBTVShow)[];
  genre: TMDBGenre | null;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  page: number;
  totalPages: number;
}

export function useGenreContent(genreId: string): GenreContentState & { loadMore: () => void } {
  const [searchParams] = useSearchParams();
  const mediaType = searchParams.get('type') ?? 'movie';
  const [state, setState] = useState<GenreContentState>({
    items: [],
    genre: null,
    loading: true,
    loadingMore: false,
    error: null,
    page: 1,
    totalPages: 1,
  });

  useEffect(() => {
    let cancelled = false;

    async function fetchContent() {
      setState((prev) => ({ ...prev, loading: true, error: null, items: [], page: 1, totalPages: 1 }));

      try {
        // Handle special category types (anime, nollywood)
        if (genreId === 'anime') {
          if (mediaType === 'movie') {
            const data = await tmdbService.getAnimeMovies();
            if (!cancelled) {
              setState({
                items: data.results,
                genre: { id: 0, name: 'Anime Movies' },
                loading: false,
                loadingMore: false,
                error: null,
                page: data.page,
                totalPages: data.total_pages,
              });
            }
          } else {
            const data = await tmdbService.getAnimeTVShows();
            if (!cancelled) {
              setState({
                items: data.results,
                genre: { id: 0, name: 'Anime TV Shows' },
                loading: false,
                loadingMore: false,
                error: null,
                page: data.page,
                totalPages: data.total_pages,
              });
            }
          }
          return;
        }

        if (genreId === 'nollywood') {
          const data = await tmdbService.getNollywoodMovies();
          if (!cancelled) {
            setState({
              items: data.results,
              genre: { id: 0, name: 'Nollywood' },
              loading: false,
              loadingMore: false,
              error: null,
              page: data.page,
              totalPages: data.total_pages,
            });
          }
          return;
        }

        const id = parseInt(genreId, 10);
        if (isNaN(id)) {
          throw new Error('Invalid genre ID');
        }

        if (mediaType === 'movie') {
          const [data, genres] = await Promise.all([
            tmdbService.getMoviesByGenre(id),
            tmdbService.getMovieGenres(),
          ]);

          if (!cancelled) {
            setState({
              items: data.results,
              genre: genres.find((g) => g.id === id) ?? null,
              loading: false,
              loadingMore: false,
              error: null,
              page: data.page,
              totalPages: data.total_pages,
            });
          }
        } else {
          const [data, genres] = await Promise.all([
            tmdbService.getTVByGenre(id),
            tmdbService.getTVGenres(),
          ]);

          if (!cancelled) {
            setState({
              items: data.results,
              genre: genres.find((g) => g.id === id) ?? null,
              loading: false,
              loadingMore: false,
              error: null,
              page: data.page,
              totalPages: data.total_pages,
            });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            loading: false,
            loadingMore: false,
            error: err instanceof Error ? err.message : 'Failed to load content',
          }));
        }
      }
    }

    fetchContent();

    return () => {
      cancelled = true;
    };
  }, [genreId, mediaType]);

  const loadMore = useCallback(async () => {
    if (state.loadingMore || state.page >= state.totalPages) return;

    setState((prev) => ({ ...prev, loadingMore: true }));

    try {
      const nextPage = state.page + 1;

      let data;
      if (genreId === 'anime') {
        data = mediaType === 'movie'
          ? await tmdbService.getAnimeMovies(nextPage)
          : await tmdbService.getAnimeTVShows(nextPage);
      } else if (genreId === 'nollywood') {
        data = await tmdbService.getNollywoodMovies(nextPage);
      } else {
        const id = parseInt(genreId, 10);
        data = mediaType === 'movie'
          ? await tmdbService.getMoviesByGenre(id, nextPage)
          : await tmdbService.getTVByGenre(id, nextPage);
      }

      setState((prev) => ({
        ...prev,
        items: [...prev.items, ...data.results],
        page: data.page,
        loadingMore: false,
      }));
    } catch {
      setState((prev) => ({ ...prev, loadingMore: false }));
    }
  }, [genreId, mediaType, state.page, state.totalPages, state.loadingMore]);

  return { ...state, loadMore };
}

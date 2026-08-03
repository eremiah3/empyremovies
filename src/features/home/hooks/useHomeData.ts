import { useState, useEffect } from 'react';
import { tmdbService } from '@/shared/services/tmdb';
import { useAuthStore } from '@/features/auth/store/authStore';
import { usePremiumStore } from '@/features/premium/store/premiumStore';
import { getContinueWatching } from '@/features/continue-watching/services/firestoreContinueWatching';
import type {
  TMDBMovie,
  TMDBTVShow,
  TMDBGenre,
} from '@/shared/types/common';

interface HomeData {
  trending: (TMDBMovie | TMDBTVShow)[];
  popularMovies: TMDBMovie[];
  popularTVShows: TMDBTVShow[];
  topRatedMovies: TMDBMovie[];
  topRatedTVShows: TMDBTVShow[];
  nowPlaying: TMDBMovie[];
  actionMovies: TMDBMovie[];
  horrorMovies: TMDBMovie[];
  sciFiMovies: TMDBMovie[];
  popularAnimation: (TMDBMovie | TMDBTVShow)[];
  premiumMovies: (TMDBMovie | TMDBTVShow)[];
  premiumMoviesLoading: boolean;
  recommended: (TMDBMovie | TMDBTVShow)[];
  genres: TMDBGenre[];
  loading: boolean;
  error: string | null;
}

// "Recommended" has no real personalization source without a TMDB user
// account — this approximates it from TMDB's per-title recommendations off
// whatever the user most recently continued watching, falling back to a
// second trending slice when there's nothing to base it on.
async function fetchRecommended(
  userId: string | undefined,
  trendingFallback: (TMDBMovie | TMDBTVShow)[],
): Promise<(TMDBMovie | TMDBTVShow)[]> {
  if (userId) {
    try {
      const recent = await getContinueWatching(userId, 1);
      const item = recent[0];
      if (item) {
        const details = item.mediaType === 'movie'
          ? await tmdbService.getMovieDetails(item.mediaId)
          : await tmdbService.getTVDetails(item.mediaId);
        const recs = details.recommendations?.results;
        if (recs && recs.length > 0) {
          return recs as (TMDBMovie | TMDBTVShow)[];
        }
      }
    } catch {
      // fall through to the trending-based fallback below
    }
  }
  return trendingFallback.slice(6, 16);
}

export function useHomeData(): HomeData {
  const userId = useAuthStore((state) => state.user?.uid);
  const premiumDisplayItems = usePremiumStore((state) => state.displayItems);
  const premiumLoaded = usePremiumStore((state) => state.loaded);
  const premiumLoading = usePremiumStore((state) => state.loading);
  const loadPremium = usePremiumStore((state) => state.load);

  const [data, setData] = useState<HomeData>({
    trending: [],
    popularMovies: [],
    popularTVShows: [],
    topRatedMovies: [],
    topRatedTVShows: [],
    nowPlaying: [],
    actionMovies: [],
    horrorMovies: [],
    sciFiMovies: [],
    popularAnimation: [],
    premiumMovies: [],
    premiumMoviesLoading: true,
    recommended: [],
    genres: [],
    loading: true,
    error: null,
  });

  // The premium store is normally already loading by the time this mounts
  // (triggered on auth state change in AppProviders) — this is just a
  // self-healing fallback for the rare case Home mounts before that fires.
  useEffect(() => {
    if (!premiumLoaded && !premiumLoading) {
      loadPremium();
    }
  }, [premiumLoaded, premiumLoading, loadPremium]);

  // Reactive rather than part of the fetch waterfall below — the premium
  // store updates independently (it may finish loading before or after the
  // rest of the home data), so this just mirrors whatever it currently has.
  useEffect(() => {
    setData((prev) => ({
      ...prev,
      premiumMovies: premiumDisplayItems as unknown as (TMDBMovie | TMDBTVShow)[],
      premiumMoviesLoading: !premiumLoaded,
    }));
  }, [premiumDisplayItems, premiumLoaded]);

  useEffect(() => {
    let cancelled = false;

    async function fetchHomeData() {
      try {
        const [
          trendingRes,
          popularMoviesRes,
          popularTVRes,
          topRatedMoviesRes,
          topRatedTVRes,
          nowPlayingRes,
          actionRes,
          horrorRes,
          sciFiRes,
          animeMoviesRes,
          animeTVRes,
          genresRes,
        ] = await Promise.all([
          tmdbService.getTrending('all', 'week'),
          tmdbService.getPopularMovies(),
          tmdbService.getPopularTVShows(),
          tmdbService.getTopRatedMovies(),
          tmdbService.getTopRatedTVShows(),
          tmdbService.getNowPlaying(),
          tmdbService.getMoviesByGenre(28),   // Action
          tmdbService.getMoviesByGenre(27),   // Horror
          tmdbService.getMoviesByGenre(878),  // Sci-Fi
          tmdbService.getAnimeMovies(),
          tmdbService.getAnimeTVShows(),
          tmdbService.getMovieGenres(),
        ]);

        const recommended = await fetchRecommended(userId, trendingRes.results);

        if (!cancelled) {
          const popularAnimation = [...animeMoviesRes.results, ...animeTVRes.results]
            .sort((a, b) => b.popularity - a.popularity)
            .slice(0, 20);

          setData((prev) => ({
            ...prev,
            trending: trendingRes.results,
            popularMovies: popularMoviesRes.results,
            popularTVShows: popularTVRes.results,
            topRatedMovies: topRatedMoviesRes.results,
            topRatedTVShows: topRatedTVRes.results,
            nowPlaying: nowPlayingRes.results,
            actionMovies: actionRes.results,
            horrorMovies: horrorRes.results,
            sciFiMovies: sciFiRes.results,
            popularAnimation,
            recommended,
            genres: genresRes,
            loading: false,
            error: null,
          }));
        }
      } catch (err) {
        if (!cancelled) {
          setData((prev) => ({
            ...prev,
            loading: false,
            error: err instanceof Error ? err.message : 'Failed to load home data',
          }));
        }
      }
    }

    fetchHomeData();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return data;
}

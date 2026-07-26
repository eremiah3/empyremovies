import { create } from 'zustand';
import type { MediaType } from '@/shared/types/common';
import type { PremiumSelectionItem } from '@/features/premium/services/premiumSelectionService';
import { getPremiumContent } from '@/features/premium/services/premiumService';

const PREMIUM_ROW_SIZE = 20;

function toMediaListItem(item: PremiumSelectionItem): {
  id: number;
  title: string;
  name: string;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average: number;
  popularity: number;
  release_date: string | null;
  first_air_date: string | null;
  overview: string;
  genre_ids: number[];
  original_language: string;
  media_type?: string;
} {
  const base = {
    id: item.tmdbId,
    overview: '',
    poster_path: item.posterPath,
    backdrop_path: item.backdropPath,
    vote_average: item.voteAverage,
    vote_count: 0,
    popularity: item.popularity,
    genre_ids: [] as number[],
    original_language: 'en' as const,
  };

  if (item.mediaType === 'movie') {
    return {
      ...base,
      title: item.title,
      name: item.title,
      release_date: item.releaseDate,
      first_air_date: null,
      media_type: 'movie' as const,
    };
  }

  return {
    ...base,
    title: item.title,
    name: item.title,
    release_date: null,
    first_air_date: item.releaseDate,
    media_type: 'tv' as const,
  };
}

interface PremiumState {
  selection: PremiumSelectionItem[];
  displayItems: Array<{
    id: number;
    title: string;
    name: string;
    poster_path: string | null;
    backdrop_path: string | null;
    vote_average: number;
    popularity: number;
    release_date: string | null;
    first_air_date: string | null;
    overview: string;
    genre_ids: number[];
    original_language: string;
    media_type?: string;
  }>;
  loading: boolean;
  loaded: boolean;
  load: () => Promise<void>;
  isPremium: (tmdbId: number, mediaType?: MediaType) => boolean;
}

export const usePremiumStore = create<PremiumState>()((set, get) => ({
  selection: [],
  displayItems: [],
  loading: false,
  loaded: false,

  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    try {
      const { movies, tvShows, anime } = await getPremiumContent();

      // Build selection items from all three categories
      const selection: PremiumSelectionItem[] = [
        ...movies.map((m) => ({
          tmdbId: m.id,
          mediaType: 'movie' as const,
          score: m.popularity,
          title: (m as any).title ?? (m as any).name ?? 'Unknown',
          posterPath: m.poster_path,
          backdropPath: m.backdrop_path,
          voteAverage: m.vote_average,
          popularity: m.popularity,
          releaseDate: (m as any).release_date ?? null,
        })),
        ...tvShows.map((t) => ({
          tmdbId: t.id,
          mediaType: 'tv' as const,
          score: t.popularity,
          title: (t as any).name ?? (t as any).title ?? 'Unknown',
          posterPath: t.poster_path,
          backdropPath: t.backdrop_path,
          voteAverage: t.vote_average,
          popularity: t.popularity,
          releaseDate: (t as any).first_air_date ?? null,
        })),
        ...anime.map((a) => ({
          tmdbId: a.id,
          mediaType: ('title' in a ? 'movie' : 'tv') as 'movie' | 'tv',
          score: a.popularity,
          title: ('title' in a ? a.title : (a as any).name) ?? 'Unknown',
          posterPath: a.poster_path,
          backdropPath: a.backdrop_path,
          voteAverage: a.vote_average,
          popularity: a.popularity,
          releaseDate: ('title' in a ? a.release_date : (a as any).first_air_date) ?? null,
        })),
      ];

      const displayItems = selection.slice(0, PREMIUM_ROW_SIZE).map(toMediaListItem);

      set({ selection, displayItems, loading: false, loaded: true });
    } catch (err) {
      console.error('[PremiumStore] Failed to load premium content:', err);
      set({ loading: false, loaded: true });
    }
  },

  isPremium: (tmdbId: number, mediaType: MediaType = 'movie') => {
    return get().selection.some(
      (item) => item.tmdbId === tmdbId && item.mediaType === mediaType,
    );
  },
}));
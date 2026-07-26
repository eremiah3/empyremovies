import { getPremiumContent, clearPremiumCache } from './premiumService';
import { db } from '@/shared/services/firebase';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';

export interface PremiumSelectionItem {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  score: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number;
  popularity: number;
  releaseDate: string | null;
}

export interface AdminOverrideItem {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  tier: string;
  title: string | null;
}

// Reads manually pinned premium titles from Firestore for admin overrides.
// These are injected with a high base score so they always appear in the selection.
async function getAdminOverrides(): Promise<AdminOverrideItem[]> {
  try {
    const q = query(collection(db, 'premiumMovies'), orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        tmdbId: data.tmdbId as number,
        mediaType: data.mediaType as 'movie' | 'tv',
        tier: data.tier as string,
        title: data.title as string | null,
      };
    });
  } catch {
    // Non-fatal — admin overrides are optional
    return [];
  }
}

export async function getPremiumSelection(): Promise<PremiumSelectionItem[]> {
  const [content, adminOverrides] = await Promise.all([
    getPremiumContent(),
    getAdminOverrides(),
  ]);

  const { movies, tvShows, anime } = content;
  const items: PremiumSelectionItem[] = [
    // Regular movies
    ...movies.map((m) => ({
      tmdbId: m.id,
      mediaType: 'movie' as const,
      score: m.popularity,
      title: m.title ?? (m as any).name ?? 'Unknown',
      posterPath: m.poster_path,
      backdropPath: m.backdrop_path,
      voteAverage: m.vote_average,
      popularity: m.popularity,
      releaseDate: m.release_date ?? (m as any).first_air_date ?? null,
    })),
    // Regular TV shows
    ...tvShows.map((t) => ({
      tmdbId: t.id,
      mediaType: 'tv' as const,
      score: t.popularity,
      title: t.name ?? (t as any).title ?? 'Unknown',
      posterPath: t.poster_path,
      backdropPath: t.backdrop_path,
      voteAverage: t.vote_average,
      popularity: t.popularity,
      releaseDate: t.first_air_date ?? (t as any).release_date ?? null,
    })),
    // Anime (can be movie or tv)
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
    // Inject admin overrides with high scores so they always appear
    ...adminOverrides.map((o) => ({
      tmdbId: o.tmdbId,
      mediaType: o.mediaType as 'movie' | 'tv',
      score: 9999, // Very high score to guarantee inclusion
      title: o.title ?? `Admin Pinned #${o.tmdbId}`,
      posterPath: null,
      backdropPath: null,
      voteAverage: 10,
      popularity: 9999,
      releaseDate: null,
    })),
  ];

  return items;
}

export async function regenerateNow(): Promise<PremiumSelectionItem[]> {
  clearPremiumCache();
  return getPremiumSelection();
}
/**
 * Premium Selection System — COMPLETELY REDESIGNED
 *
 * Weighted scoring system that selects only the newest, biggest,
 * and highest-demand content. Maintains ~25% Premium ratio.
 *
 * Priority order (highest weight = most likely to be Premium):
 *   1. Movies released within the last 90 days
 *   2. Movies currently playing in cinemas
 *   3. Movies in TMDB "Trending"
 *   4. Movies with popularity > 600
 *   5. Movies with vote_count > 1,500
 *   6. Movies with vote_average > 7.5
 *   7. Blockbuster franchises
 *   8. Highly anticipated Upcoming movies
 *   9. Popular TV Shows currently airing
 *  10. TV Shows with brand-new seasons
 *  11. Trending Anime
 *  12. Popular Anime with newly released episodes
 *
 * Caps:
 *   Movies: 100–250
 *   TV Shows: 50–150
 *   Anime: 30–80
 */

import { tmdbService } from '@/shared/services/tmdb';
import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';

// ─── Types ────────────────────────────────────────────────

interface ScoredItem {
  item: TMDBMovie | TMDBTVShow;
  score: number;
  mediaType: 'movie' | 'tv';
  reason: string; // for debugging
}

export interface PremiumContentResult {
  movies: TMDBMovie[];
  tvShows: TMDBTVShow[];
  anime: (TMDBMovie | TMDBTVShow)[];
  generatedAt: number;
}

// ─── Configuration ────────────────────────────────────────

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

const MOVIE_MIN = 100;
const MOVIE_MAX = 250;
const TV_MIN = 50;
const TV_MAX = 150;
const ANIME_MIN = 30;
const ANIME_MAX = 80;

// Popularity thresholds
const POPULARITY_HIGH = 600;
const VOTE_COUNT_HIGH = 1_500;
const VOTE_AVERAGE_HIGH = 7.5;
const BLOCKBUSTER_POPULARITY = 1_000;
const BLOCKBUSTER_VOTE_COUNT = 2_000;

// ─── Cache ────────────────────────────────────────────────

let premiumCache: PremiumContentResult | null = null;

function isCacheValid(): boolean {
  if (!premiumCache) return false;
  return Date.now() - premiumCache.generatedAt < TWENTY_FOUR_HOURS_MS;
}

// ─── Helpers ──────────────────────────────────────────────

function isMovie(item: TMDBMovie | TMDBTVShow): item is TMDBMovie {
  return 'title' in item;
}

function isTV(item: TMDBMovie | TMDBTVShow): item is TMDBTVShow {
  return 'name' in item;
}

function isWithinDays(dateStr: string | null | undefined, daysMs: number): boolean {
  if (!dateStr) return false;
  const date = new Date(dateStr).getTime();
  if (isNaN(date)) return false;
  return Date.now() - date < daysMs;
}

function isWithin90Days(dateStr: string | null | undefined): boolean {
  return isWithinDays(dateStr, NINETY_DAYS_MS);
}

function isStillInCinemas(releaseDate: string | null | undefined): boolean {
  // A movie is "in cinemas" if it was released within the last 60 days
  // (typical theatrical window)
  if (!releaseDate) return false;
  return isWithinDays(releaseDate, 60 * 24 * 60 * 60 * 1000);
}

function deduplicate<T extends { id: number }>(items: T[]): T[] {
  const seen = new Set<number>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

async function fetchAllPages<T>(
  fetcher: (page: number) => Promise<{ results: T[] }>,
  maxPages = 3,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    try {
      const res = await fetcher(page);
      if (!res.results || res.results.length === 0) break;
      items.push(...res.results);
    } catch {
      break;
    }
  }
  return items;
}

// ─── Scoring ──────────────────────────────────────────────

const SCORE_WEIGHTS = {
  RELEASED_90_DAYS: 1000,
  IN_CINEMAS: 900,
  TRENDING: 800,
  POPULARITY_600: 700,
  VOTE_COUNT_1500: 600,
  VOTE_AVERAGE_7_5: 500,
  BLOCKBUSTER: 400,
  HIGHLY_ANTICIPATED: 300,
  AIRING_NOW: 800, // TV priority
  NEW_SEASON: 700,  // TV priority
  TRENDING_ANIME: 800,
  POPULAR_ANIME: 700,
};

function calculatePremiumScore(
  item: TMDBMovie | TMDBTVShow,
  flags: {
    isRecent90: boolean;
    isInCinemas: boolean;
    isTrending: boolean;
    isPopularHigh: boolean;
    isHighVoteCount: boolean;
    isHighVoteAvg: boolean;
    isBlockbuster: boolean;
    isUpcoming: boolean;
    isAiring: boolean;
    isNewSeason: boolean;
    isTrendingAnime: boolean;
    isPopularAnime: boolean;
    isAnime: boolean;
    mediaType?: 'movie' | 'tv';
  },
): number {
  let score = 0;
  const reasons: string[] = [];

  // Movies get priority 1-8, TV gets 9-10, Anime gets 11-12
  if (flags.isAnime) {
    // Anime scoring - only anime-specific signals
    if (flags.isTrendingAnime) { score += SCORE_WEIGHTS.TRENDING_ANIME; reasons.push('trending_anime'); }
    if (flags.isPopularAnime) { score += SCORE_WEIGHTS.POPULAR_ANIME; reasons.push('popular_anime'); }
    if (flags.isTrending) { score += 100; reasons.push('trending'); }
    if (flags.isPopularHigh) { score += 50; reasons.push('popular'); }
  } else if (flags.mediaType === 'tv' || (!isMovie(item) && !flags.isAnime)) {
    // TV scoring
    if (flags.isAiring) { score += SCORE_WEIGHTS.AIRING_NOW; reasons.push('airing_now'); }
    if (flags.isNewSeason) { score += SCORE_WEIGHTS.NEW_SEASON; reasons.push('new_season'); }
    if (flags.isTrending) { score += 300; reasons.push('trending'); }
    if (flags.isHighVoteAvg) { score += 200; reasons.push('high_rated'); }
    if (flags.isPopularHigh) { score += 100; reasons.push('popular'); }
  } else {
    // Movie scoring
    if (flags.isRecent90) { score += SCORE_WEIGHTS.RELEASED_90_DAYS; reasons.push('recent_90d'); }
    if (flags.isInCinemas) { score += SCORE_WEIGHTS.IN_CINEMAS; reasons.push('in_cinemas'); }
    if (flags.isTrending) { score += SCORE_WEIGHTS.TRENDING; reasons.push('trending'); }
    if (flags.isPopularHigh) { score += SCORE_WEIGHTS.POPULARITY_600; reasons.push('popular_600'); }
    if (flags.isHighVoteCount) { score += SCORE_WEIGHTS.VOTE_COUNT_1500; reasons.push('vote_count_1500'); }
    if (flags.isHighVoteAvg) { score += SCORE_WEIGHTS.VOTE_AVERAGE_7_5; reasons.push('vote_avg_7_5'); }
    if (flags.isBlockbuster) { score += SCORE_WEIGHTS.BLOCKBUSTER; reasons.push('blockbuster'); }
    if (flags.isUpcoming) { score += SCORE_WEIGHTS.HIGHLY_ANTICIPATED; reasons.push('upcoming'); }
  }

  // Add a small popularity bonus for internal ranking within tiers
  score += Math.min(item.popularity / 10, 50);

  return score;
}

// ─── Flag computation helpers ─────────────────────────────

function computeMovieFlags(
  item: TMDBMovie,
  trendingIds: Set<number>,
  nowPlayingIds: Set<number>,
  upcomingIds: Set<number>,
  highPopIds: Set<number>,
  highVoteCountIds: Set<number>,
  highVoteAvgIds: Set<number>,
  blockbusterIds: Set<number>,
) {
  return {
    isRecent90: isWithin90Days(item.release_date),
    isInCinemas: isStillInCinemas(item.release_date) || nowPlayingIds.has(item.id),
    isTrending: trendingIds.has(item.id),
    isPopularHigh: item.popularity > POPULARITY_HIGH || highPopIds.has(item.id),
    isHighVoteCount: (item.vote_count || 0) > VOTE_COUNT_HIGH || highVoteCountIds.has(item.id),
    isHighVoteAvg: (item.vote_average || 0) > VOTE_AVERAGE_HIGH || highVoteAvgIds.has(item.id),
    isBlockbuster: blockbusterIds.has(item.id),
    isUpcoming: upcomingIds.has(item.id),
    isAiring: false,
    isNewSeason: false,
    isTrendingAnime: false,
    isPopularAnime: false,
    isAnime: false,
  };
}

function computeTVFlags(
  item: TMDBTVShow,
  trendingIds: Set<number>,
  airingIds: Set<number>,
  newSeasonIds: Set<number>,
  highPopIds: Set<number>,
  highVoteAvgIds: Set<number>,
) {
  return {
    isRecent90: isWithin90Days(item.first_air_date),
    isInCinemas: false,
    isTrending: trendingIds.has(item.id),
    isPopularHigh: item.popularity > POPULARITY_HIGH || highPopIds.has(item.id),
    isHighVoteCount: (item.vote_count || 0) > VOTE_COUNT_HIGH,
    isHighVoteAvg: (item.vote_average || 0) > VOTE_AVERAGE_HIGH || highVoteAvgIds.has(item.id),
    isBlockbuster: false,
    isUpcoming: false,
    isAiring: airingIds.has(item.id),
    isNewSeason: newSeasonIds.has(item.id),
    isTrendingAnime: false,
    isPopularAnime: false,
    isAnime: false,
  };
}

function computeAnimeFlags(
  item: TMDBMovie | TMDBTVShow,
  animeTrendingIds: Set<number>,
  animePopularIds: Set<number>,
  trendingIds: Set<number>,
  highPopIds: Set<number>,
) {
  return {
    isRecent90: isWithin90Days(isMovie(item) ? item.release_date : item.first_air_date),
    isInCinemas: false,
    isTrending: trendingIds.has(item.id),
    isPopularHigh: highPopIds.has(item.id) || item.popularity > POPULARITY_HIGH,
    isHighVoteCount: (item.vote_count || 0) > VOTE_COUNT_HIGH,
    isHighVoteAvg: (item.vote_average || 0) > VOTE_AVERAGE_HIGH,
    isBlockbuster: false,
    isUpcoming: false,
    isAiring: false,
    isNewSeason: false,
    isTrendingAnime: animeTrendingIds.has(item.id),
    isPopularAnime: animePopularIds.has(item.id),
    isAnime: true,
    mediaType: isMovie(item) ? 'movie' as const : 'tv' as const,
  };
}

// ─── Main selection function ──────────────────────────────

export async function getPremiumContent(): Promise<PremiumContentResult> {
  if (isCacheValid() && premiumCache) {
    return premiumCache;
  }

  // ── Step 1: Fetch source data ──────────────────────────
  const [
    trendingAll,
    popularMovies,
    popularTV,
    nowPlaying,
    upcoming,
    onTheAir,
    topRatedMovies,
    topRatedTV,
    highPopMovies,
    highPopTV,
    animeMovies,
    animeTV,
    trendingAnimeMovies,
    trendingAnimeTV,
  ] = await Promise.all([
    fetchAllPages((p) => tmdbService.getTrending('all', 'week', p)),
    fetchAllPages((p) => tmdbService.getPopularMovies(p)),
    fetchAllPages((p) => tmdbService.getPopularTVShows(p)),
    fetchAllPages((p) => tmdbService.getNowPlaying(p)),
    fetchAllPages((p) => tmdbService.getUpcomingMovies(p)),
    fetchAllPages((p) => tmdbService.getOnTheAirTVShows(p)),
    fetchAllPages((p) => tmdbService.getTopRatedMovies(p)),
    fetchAllPages((p) => tmdbService.getTopRatedTVShows(p)),
    // High popularity movies (for blockbuster detection)
    fetchAllPages((p) => tmdbService.getTopRatedPopularMovies(p)),
    fetchAllPages((p) => tmdbService.getTopRatedPopularTVShows(p)),
    // Anime
    fetchAllPages((p) => tmdbService.getAnimeMovies(p)),
    fetchAllPages((p) => tmdbService.getAnimeTVShows(p)),
    // Trending anime
    fetchAllPages((p) => tmdbService.getTrending('movie', 'week', p)).then(r =>
      r.filter(m => isMovie(m) && (m as TMDBMovie).genre_ids?.includes(16))
    ),
    fetchAllPages((p) => tmdbService.getTrending('tv', 'week', p)).then(r =>
      r.filter(t => (t as TMDBTVShow).genre_ids?.includes(16))
    ),
  ]);

  // ── Step 2: Build lookup sets ──────────────────────────

  // Trending IDs (all media)
  const trendingIds = new Set(trendingAll.map((t) => t.id));

  // Now playing IDs (movies in cinemas)
  const nowPlayingIds = new Set(nowPlaying.map((m) => m.id));

  // Upcoming IDs
  const upcomingIds = new Set(upcoming.map((m) => m.id));

  // On-the-air IDs
  const airingIds = new Set(onTheAir.map((t) => t.id));

  // High popularity IDs
  const highPopMovieIds = new Set(popularMovies.map((m) => m.id));
  const highPopTVIds = new Set(popularTV.map((t) => t.id));
  const allHighPopIds = new Set([...highPopMovieIds, ...highPopTVIds]);

  // High vote count IDs
  const highVoteCountMovieIds = new Set(
    topRatedMovies.filter((m) => m.vote_count > VOTE_COUNT_HIGH).map((m) => m.id),
  );
  const highVoteCountTVIds = new Set(
    topRatedTV.filter((t) => t.vote_count > VOTE_COUNT_HIGH).map((t) => t.id),
  );

  // High vote average IDs
  const highVoteAvgMovieIds = new Set(
    topRatedMovies.filter((m) => m.vote_average > VOTE_AVERAGE_HIGH).map((m) => m.id),
  );
  const highVoteAvgTVIds = new Set(
    topRatedTV.filter((t) => t.vote_average > VOTE_AVERAGE_HIGH).map((t) => t.id),
  );

  // Blockbuster IDs (very high popularity AND high vote count)
  const blockbusterMovieIds = new Set(
    topRatedMovies.filter(
      (m) => m.popularity > BLOCKBUSTER_POPULARITY && m.vote_count > BLOCKBUSTER_VOTE_COUNT,
    ).map((m) => m.id),
  );

  // New season TV shows (from on_the_air list - these are shows with new episodes)
  const newSeasonTVIds = new Set(onTheAir.map((t) => t.id));

  // Anime-specific IDs
  const animeMovieIds = new Set(animeMovies.map((m) => m.id));
  const animeTVIds = new Set(animeTV.map((t) => t.id));
  const trendingAnimeMovieIds = new Set(trendingAnimeMovies.map((m) => m.id));
  const trendingAnimeTVIds = new Set(trendingAnimeTV.map((t) => t.id));
  const allTrendingAnimeIds = new Set([...trendingAnimeMovieIds, ...trendingAnimeTVIds]);
  const allAnimeIds = new Set([...animeMovieIds, ...animeTVIds]);

  // ── Step 3: Score movies ───────────────────────────────
  const moviePool = deduplicate([
    ...popularMovies,
    ...nowPlaying,
    ...upcoming,
    ...topRatedMovies,
    ...highPopMovies,
  ]);

  const scoredMovies = new Map<number, ScoredItem>();
  for (const item of moviePool) {
    const flags = computeMovieFlags(
      item, trendingIds, nowPlayingIds, upcomingIds,
      allHighPopIds, highVoteCountMovieIds, highVoteAvgMovieIds,
      blockbusterMovieIds,
    );

    // Skip if no flags matched (doesn't meet any premium criteria)
    const score = calculatePremiumScore(item, flags);
    if (score <= 50) continue; // Only popularity bonus, not premium-worthy

    const existing = scoredMovies.get(item.id);
    if (!existing || score > existing.score) {
      scoredMovies.set(item.id, { item, score, mediaType: 'movie', reason: '' });
    }
  }

  // ── Step 4: Score TV shows ─────────────────────────────
  const tvPool = deduplicate([
    ...popularTV,
    ...onTheAir,
    ...topRatedTV,
    ...highPopTV,
  ]).filter((t) => !animeTVIds.has(t.id)); // Exclude anime from regular TV

  const scoredTVShows = new Map<number, ScoredItem>();
  for (const item of tvPool) {
    const flags = computeTVFlags(
      item, trendingIds, airingIds, newSeasonTVIds,
      allHighPopIds, highVoteAvgTVIds,
    );

    const score = calculatePremiumScore(item, flags);
    if (score <= 50) continue;

    const existing = scoredTVShows.get(item.id);
    if (!existing || score > existing.score) {
      scoredTVShows.set(item.id, { item, score, mediaType: 'tv', reason: '' });
    }
  }

  // ── Step 5: Score Anime ────────────────────────────────
  const animePool = deduplicate([
    ...animeMovies,
    ...animeTV,
    ...trendingAnimeMovies,
    ...trendingAnimeTV,
  ]);

  const scoredAnime = new Map<number, ScoredItem>();
  for (const item of animePool) {
    const flags = computeAnimeFlags(
      item, allTrendingAnimeIds, allAnimeIds,
      trendingIds, allHighPopIds,
    );

    const score = calculatePremiumScore(item, flags);
    if (score <= 50) continue;

    const existing = scoredAnime.get(item.id);
    if (!existing || score > existing.score) {
      scoredAnime.set(item.id, {
        item, score, mediaType: isMovie(item) ? 'movie' : 'tv', reason: '',
      });
    }
  }

  // ── Step 6: Sort and cap ───────────────────────────────
  let sortedMovies = [...scoredMovies.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MOVIE_MAX)
    .map((s) => s.item as TMDBMovie);

  let sortedTVShows = [...scoredTVShows.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, TV_MAX)
    .map((s) => s.item as TMDBTVShow);

  let sortedAnime = [...scoredAnime.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, ANIME_MAX)
    .map((s) => s.item as TMDBMovie | TMDBTVShow);

  // Ensure minimum counts by adding top remaining if needed
  if (sortedMovies.length < MOVIE_MIN) {
    const existingIds = new Set(sortedMovies.map((m) => m.id));
    const fillers = moviePool.filter((m) => !existingIds.has(m.id));
    for (const filler of fillers) {
      if (sortedMovies.length >= MOVIE_MIN) break;
      sortedMovies.push(filler);
    }
  }

  if (sortedTVShows.length < TV_MIN) {
    const existingIds = new Set(sortedTVShows.map((t) => t.id));
    const fillers = tvPool.filter((t) => !existingIds.has(t.id));
    for (const filler of fillers) {
      if (sortedTVShows.length >= TV_MIN) break;
      sortedTVShows.push(filler);
    }
  }

  if (sortedAnime.length < ANIME_MIN) {
    const existingIds = new Set(sortedAnime.map((a) => a.id));
    const fillers = animePool.filter((a) => !existingIds.has(a.id));
    for (const filler of fillers) {
      if (sortedAnime.length >= ANIME_MIN) break;
      sortedAnime.push(filler);
    }
  }

  // ── Step 7: Build result ────────────────────────────────
  const result: PremiumContentResult = {
    movies: sortedMovies,
    tvShows: sortedTVShows,
    anime: sortedAnime,
    generatedAt: Date.now(),
  };

  premiumCache = result;
  return result;
}

/**
 * Check if a specific item is Premium.
 */
export async function isItemPremium(
  mediaType: 'movie' | 'tv',
  mediaId: number,
): Promise<boolean> {
  const content = await getPremiumContent();
  const { movies, tvShows, anime } = content;

  // Check regular movies
  if (mediaType === 'movie' && movies.some((m) => m.id === mediaId)) return true;
  // Check regular TV shows
  if (mediaType === 'tv' && tvShows.some((t) => t.id === mediaId)) return true;
  // Check anime (can be either movie or tv)
  if (anime.some((a) => a.id === mediaId)) return true;

  return false;
}

/**
 * Clear the premium cache (forces refresh on next call).
 */
export function clearPremiumCache(): void {
  premiumCache = null;
}
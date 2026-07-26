import {
  TMDB_BASE_URL,
  TMDB_API_OPTIONS,
  TMDB_API_KEY,
} from '@/shared/constants/api';
import type {
  TMDBMovie,
  TMDBTVShow,
  TMDBPaginatedResponse,
  TMDBGenre,
  TMDBGenresResponse,
  TMDBMovieDetails,
  TMDBTVDetails,
  TMDBSeason,
  TMDBEpisode,
} from '@/shared/types/common';

const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

class TMDBService {
  private baseUrl = TMDB_BASE_URL;
  private options = TMDB_API_OPTIONS;
  private cache = new Map<string, CacheEntry>();

  private async fetch<T>(endpoint: string): Promise<T> {
    const cached = this.cache.get(endpoint);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }

    const separator = endpoint.includes('?') ? '&' : '?';
    const url = `${this.baseUrl}${endpoint}${separator}api_key=${TMDB_API_KEY}`;
    const response = await fetch(url, this.options);

    if (!response.ok) {
      throw new Error(`TMDB API error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as T;
    this.cache.set(endpoint, { data, expiresAt: Date.now() + CACHE_TTL_MS });
    return data;
  }

  // ─── Trending ──────────────────────────────────────────
  async getTrending(
    mediaType: 'movie' | 'tv' | 'all' = 'all',
    timeWindow: 'day' | 'week' = 'week',
    page: number = 1,
  ): Promise<TMDBPaginatedResponse<TMDBMovie | TMDBTVShow>> {
    return this.fetch(`/trending/${mediaType}/${timeWindow}?page=${page}&language=en-US`);
  }

  // ─── Popular ───────────────────────────────────────────
  async getPopularMovies(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(`/movie/popular?page=${page}&language=en-US`);
  }

  async getPopularTVShows(page: number = 1): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(`/tv/popular?page=${page}&language=en-US`);
  }

  // ─── Top Rated ─────────────────────────────────────────
  async getTopRatedMovies(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(`/movie/top_rated?page=${page}&language=en-US`);
  }

  async getTopRatedTVShows(page: number = 1): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(`/tv/top_rated?page=${page}&language=en-US`);
  }

  // ─── Genres ────────────────────────────────────────────
  async getMovieGenres(): Promise<TMDBGenre[]> {
    const response = await this.fetch<TMDBGenresResponse>('/genre/movie/list?language=en-US');
    return response.genres;
  }

  async getTVGenres(): Promise<TMDBGenre[]> {
    const response = await this.fetch<TMDBGenresResponse>('/genre/tv/list?language=en-US');
    return response.genres;
  }

  // ─── Discover (by genre) ───────────────────────────────
  async getMoviesByGenre(
    genreId: number,
    page: number = 1,
  ): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(
      `/discover/movie?with_genres=${genreId}&page=${page}&language=en-US&sort_by=popularity.desc`,
    );
  }

  async getTVByGenre(
    genreId: number,
    page: number = 1,
  ): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(
      `/discover/tv?with_genres=${genreId}&page=${page}&language=en-US&sort_by=popularity.desc`,
    );
  }

  // ─── Details ───────────────────────────────────────────
  async getMovieDetails(movieId: number): Promise<TMDBMovieDetails> {
    return this.fetch(
      `/movie/${movieId}?language=en-US&append_to_response=credits,videos,recommendations,similar`,
    );
  }

  async getTVDetails(tvId: number): Promise<TMDBTVDetails> {
    return this.fetch(
      `/tv/${tvId}?language=en-US&append_to_response=credits,videos,recommendations,similar`,
    );
  }

  // ─── Seasons & Episodes ────────────────────────────────
  async getTVSeason(tvId: number, seasonNumber: number): Promise<TMDBSeason & { episodes: TMDBEpisode[] }> {
    return this.fetch(`/tv/${tvId}/season/${seasonNumber}?language=en-US`);
  }

  // ─── Search ────────────────────────────────────────────
  async searchMulti(
    query: string,
    page: number = 1,
  ): Promise<TMDBPaginatedResponse<TMDBMovie | TMDBTVShow>> {
    return this.fetch(
      `/search/multi?query=${encodeURIComponent(query)}&page=${page}&language=en-US&include_adult=false`,
    );
  }

  async searchMovies(
    query: string,
    page: number = 1,
  ): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(
      `/search/movie?query=${encodeURIComponent(query)}&page=${page}&language=en-US&include_adult=false`,
    );
  }

  async searchTVShows(
    query: string,
    page: number = 1,
  ): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(
      `/search/tv?query=${encodeURIComponent(query)}&page=${page}&language=en-US&include_adult=false`,
    );
  }

  // ─── Now Playing & Airing ──────────────────────────────
  async getNowPlaying(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(`/movie/now_playing?page=${page}&language=en-US`);
  }

  async getAiringToday(page: number = 1): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(`/tv/airing_today?page=${page}&language=en-US`);
  }

  // TMDB has no direct "new season" flag short of a per-show detail call,
  // so on-the-air (has an episode airing within the next 7 days) also
  // stands in as the "currently airing / new season" signal for scoring.
  async getOnTheAirTVShows(page: number = 1): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(`/tv/on_the_air?page=${page}&language=en-US`);
  }

  // ─── Upcoming ──────────────────────────────────────────
  async getUpcomingMovies(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(`/movie/upcoming?page=${page}&language=en-US`);
  }

  // ─── High-rated + popular (vote_average >= 7, meaningful sample size) ──
  async getTopRatedPopularMovies(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(
      `/discover/movie?vote_average.gte=7&vote_count.gte=100&sort_by=popularity.desc&page=${page}&language=en-US`,
    );
  }

  async getTopRatedPopularTVShows(page: number = 1): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(
      `/discover/tv?vote_average.gte=7&vote_count.gte=100&sort_by=popularity.desc&page=${page}&language=en-US`,
    );
  }

  // ─── Recent (released within the last 12 months) ───────
  async getRecentMovies(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    const since = new Date();
    since.setFullYear(since.getFullYear() - 1);
    return this.fetch(
      `/discover/movie?primary_release_date.gte=${since.toISOString().slice(0, 10)}&sort_by=popularity.desc&page=${page}&language=en-US`,
    );
  }

  async getRecentTVShows(page: number = 1): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    const since = new Date();
    since.setFullYear(since.getFullYear() - 1);
    return this.fetch(
      `/discover/tv?first_air_date.gte=${since.toISOString().slice(0, 10)}&sort_by=popularity.desc&page=${page}&language=en-US`,
    );
  }

  // ─── Nollywood (Nigerian movies) ──────────────────────
  async getNollywoodMovies(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(
      `/discover/movie?with_origin_country=NG&page=${page}&language=en-US&sort_by=popularity.desc`,
    );
  }

  // ─── Anime ─────────────────────────────────────────────
  async getAnimeMovies(page: number = 1): Promise<TMDBPaginatedResponse<TMDBMovie>> {
    return this.fetch(
      `/discover/movie?with_genres=16&with_keywords=210024&page=${page}&language=en-US&sort_by=popularity.desc`,
    );
  }

  async getAnimeTVShows(page: number = 1): Promise<TMDBPaginatedResponse<TMDBTVShow>> {
    return this.fetch(
      `/discover/tv?with_genres=16&with_keywords=210024&page=${page}&language=en-US&sort_by=popularity.desc`,
    );
  }
}

export const tmdbService = new TMDBService();
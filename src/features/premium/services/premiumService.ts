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

import type { TMDBMovie, TMDBTVShow } from '@/shared/types/common';

// ─── Types ────────────────────────────────────────────────

export interface PremiumContentResult {
  movies: TMDBMovie[];
  tvShows: TMDBTVShow[];
  anime: (TMDBMovie | TMDBTVShow)[];
  generatedAt: number;
}

// ─── Cache ────────────────────────────────────────────────

let premiumCache: PremiumContentResult | null = null;

// ─── Main selection function ──────────────────────────────

export async function getPremiumContent(): Promise<PremiumContentResult> {
  // All content is free — premium locks removed
  if (!premiumCache) {
    premiumCache = { movies: [], tvShows: [], anime: [], generatedAt: Date.now() };
  }
  return premiumCache;
}

/**
 * Check if a specific item is Premium. Always returns false since all content is free.
 */
export async function isItemPremium(
  _mediaType: 'movie' | 'tv',
  _mediaId: number,
): Promise<boolean> {
  return false;
}

/**
 * Clear the premium cache (forces refresh on next call).
 */
export function clearPremiumCache(): void {
  premiumCache = null;
}

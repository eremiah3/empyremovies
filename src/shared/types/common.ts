// ─── User Roles ───────────────────────────────────────────
export type UserRole = 'free' | 'premium' | 'admin';

export type MediaType = 'movie' | 'tv';

// ─── Premium ───────────────────────────────────────────────
export type PremiumTier = 'individual' | 'featured' | 'vip';

// ─── Subscriptions ─────────────────────────────────────────
export type SubscriptionStatus = 'free' | 'active' | 'expired';
export type PlanId = 'monthly' | 'quarterly' | 'yearly' | 'vip';
export type PaymentMethod = 'flutterwave' | 'bank_transfer';

// ─── TMDB API Response Types ──────────────────────────────

export interface TMDBMovie {
  id: number;
  title: string;
  original_title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string;
  vote_average: number;
  vote_count: number;
  popularity: number;
  genre_ids: number[];
  adult: boolean;
  original_language: string;
  video: boolean;
  media_type?: string;
}

export interface TMDBTVShow {
  id: number;
  name: string;
  original_name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date: string;
  vote_average: number;
  vote_count: number;
  popularity: number;
  genre_ids: number[];
  origin_country: string[];
  original_language: string;
  media_type?: string;
}

export type TMDBContent = TMDBMovie | TMDBTVShow;

export interface TMDBPaginatedResponse<T> {
  page: number;
  results: T[];
  total_pages: number;
  total_results: number;
}

export interface TMDBGenre {
  id: number;
  name: string;
}

export interface TMDBGenresResponse {
  genres: TMDBGenre[];
}

export interface TMDBMovieDetails extends TMDBMovie {
  genres: TMDBGenre[];
  runtime: number | null;
  budget: number;
  revenue: number;
  status: string;
  tagline: string | null;
  production_companies: Array<{
    id: number;
    name: string;
    logo_path: string | null;
  }>;
  credits: TMDBCredits;
  videos: TMDBVideosResponse;
  recommendations?: TMDBPaginatedResponse<TMDBMovie>;
  similar?: TMDBPaginatedResponse<TMDBMovie>;
}

export interface TMDBTVDetails extends TMDBTVShow {
  genres: TMDBGenre[];
  number_of_seasons: number;
  number_of_episodes: number;
  status: string;
  tagline: string | null;
  seasons: TMDBSeason[];
  created_by: Array<{
    id: number;
    name: string;
    profile_path: string | null;
  }>;
  credits: TMDBCredits;
  videos: TMDBVideosResponse;
  recommendations?: TMDBPaginatedResponse<TMDBTVShow>;
  similar?: TMDBPaginatedResponse<TMDBTVShow>;
}

export interface TMDBSeason {
  id: number;
  season_number: number;
  name: string;
  overview: string;
  poster_path: string | null;
  air_date: string | null;
  episode_count: number;
}

export interface TMDBEpisode {
  id: number;
  name: string;
  overview: string;
  still_path: string | null;
  air_date: string | null;
  episode_number: number;
  season_number: number;
  vote_average: number;
  runtime: number | null;
}

export interface TMDBCastMember {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
  order: number;
}

export interface TMDBCrewMember {
  id: number;
  name: string;
  job: string;
  department: string;
  profile_path: string | null;
}

export interface TMDBCredits {
  cast: TMDBCastMember[];
  crew: TMDBCrewMember[];
}

export interface TMDBVideo {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official: boolean;
}

export interface TMDBVideosResponse {
  results: TMDBVideo[];
}

// ─── Firestore Document Types ─────────────────────────────

import type { Timestamp } from 'firebase/firestore';

export interface UserDocument {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  username: string | null;
  phone: string | null;
  country: string | null;
  role: UserRole;
  subscriptionStatus: SubscriptionStatus;
  subscriptionStartDate: Timestamp | null;
  subscriptionExpiryDate: Timestamp | null;
  paymentReference: string | null;
  paymentMethod: PaymentMethod | null;
  lastRenewalDate: Timestamp | null;
  blocked: boolean;
  blockedReason: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  lastLoginAt: Timestamp;
  emailVerified: boolean;
  provider: 'email' | 'google';
}

export interface PremiumMovieDocument {
  id: string;
  tmdbId: number;
  mediaType: MediaType;
  tier: PremiumTier;
  title: string | null;
  addedAt: Timestamp;
  expiresAt: Timestamp | null;
  active: boolean;
}

export interface ContinueWatchingDocument {
  id: string;
  userId: string;
  mediaType: MediaType;
  mediaId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  season?: number;
  episode?: number;
  progress: number;
  duration: number;
  percentage: number;
  updatedAt: Timestamp;
}

export interface WatchHistoryDocument {
  id: string;
  userId: string;
  mediaType: MediaType;
  mediaId: number;
  title: string;
  posterPath: string | null;
  season?: number;
  episode?: number;
  duration: number;
  completedAt: Timestamp;
}

export interface WatchlistDocument {
  id: string;
  userId: string;
  mediaType: MediaType;
  mediaId: number;
  title: string;
  posterPath: string | null;
  addedAt: Timestamp;
}

export interface FavoritesDocument {
  id: string;
  userId: string;
  mediaType: MediaType;
  mediaId: number;
  title: string;
  posterPath: string | null;
  addedAt: Timestamp;
}

export interface SubscriptionDocument {
  id: string;
  userId: string;
  plan: string;
  provider: 'flutterwave' | 'bank_transfer';
  status: 'active' | 'expired' | 'cancelled' | 'pending';
  startDate: Timestamp;
  endDate: Timestamp;
  amount: number;
  currency: string;
  flutterwaveTransactionId: string | null;
  flutterwaveReference: string | null;
  paymentRequestId: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentRequestDocument {
  id: string;
  userId: string;
  status: 'pending' | 'approved' | 'rejected';
  plan: string;
  amount: number;
  currency: string;
  referenceCode: string;
  proofUrl: string | null;
  notes: string | null;
  adminId: string | null;
  adminNotes: string | null;
  approvedAt: Timestamp | null;
  rejectedAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface NotificationDocument {
  id: string;
  userId: string;
  type:
    | 'payment_approved'
    | 'payment_rejected'
    | 'announcement'
    | 'system'
    | 'premium_expiring'
    | 'premium_activated'
    | 'welcome';
  title: string;
  message: string;
  read: boolean;
  link: string | null;
  createdAt: Timestamp;
}

export interface AnnouncementDocument {
  id: string;
  title: string;
  content: string;
  bannerUrl: string | null;
  priority: 'low' | 'normal' | 'high';
  active: boolean;
  targetAudience: 'all' | 'free' | 'premium';
  startsAt: Timestamp;
  expiresAt: Timestamp | null;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ─── App-level Types ──────────────────────────────────────

// Convenience alias for the auth store
export type User = UserDocument;


export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

export interface PaginationState {
  page: number;
  totalPages: number;
  totalResults: number;
}

export type ThemeMode = 'dark' | 'light';
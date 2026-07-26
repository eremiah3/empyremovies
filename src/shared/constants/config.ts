import type { PlanId } from '@/shared/types/common';
import { PREMIUM_PRICE_NGN } from '@/shared/constants/api';

export const APP_NAME = 'ETMovies';
export const APP_DESCRIPTION = 'Premium streaming platform for movies and TV shows';
export const APP_VERSION = '1.0.0';

export const DEBOUNCE_MS = 400;
export const SEARCH_MIN_CHARS = 2;
export const ITEMS_PER_PAGE = 20;
export const SKELETON_COUNT = 8;

// ─── Subscription Plans ───────────────────────────────────
// Adding a future plan (e.g. a new tier) only requires a new entry here —
// activateSubscription() reads durationDays/priceNGN off this config.
export interface SubscriptionPlanConfig {
  id: PlanId;
  label: string;
  durationDays: number;
  priceNGN: number;
}

export const SUBSCRIPTION_PLANS: Record<PlanId, SubscriptionPlanConfig> = {
  monthly: { id: 'monthly', label: 'Monthly', durationDays: 30, priceNGN: PREMIUM_PRICE_NGN },
  quarterly: { id: 'quarterly', label: 'Quarterly', durationDays: 90, priceNGN: PREMIUM_PRICE_NGN * 3 },
  yearly: { id: 'yearly', label: 'Yearly', durationDays: 365, priceNGN: PREMIUM_PRICE_NGN * 10 },
  vip: { id: 'vip', label: 'VIP', durationDays: 30, priceNGN: PREMIUM_PRICE_NGN * 2 },
};

export const DEFAULT_PLAN_ID: PlanId = 'monthly';
export type PlanId = 'monthly' | 'quarterly' | 'yearly' | 'vip';

export interface PlanConfig {
  id: PlanId;
  durationDays: number;
  priceNGN: number;
}

// Server-side mirror of src/shared/constants/config.ts SUBSCRIPTION_PLANS.
// The client can only ever request activation for a plan listed here — kept
// in sync by hand since the two projects don't share a module graph.
export const SUBSCRIPTION_PLANS: Record<PlanId, PlanConfig> = {
  monthly: { id: 'monthly', durationDays: 30, priceNGN: 3000 },
  quarterly: { id: 'quarterly', durationDays: 90, priceNGN: 9000 },
  yearly: { id: 'yearly', durationDays: 365, priceNGN: 30000 },
  vip: { id: 'vip', durationDays: 30, priceNGN: 6000 },
};

export const DEFAULT_PLAN_ID: PlanId = 'monthly';

import prisma from '../prisma.js';
import { SUBSCRIPTION_PLANS, type PlanConfig } from './flutterwave.js';

// ─── Types ───────────────────────────────────────────────

export interface ActivateSubscriptionParams {
  userId: string;
  transactionId: string;
  planId: string;
  startAt?: Date;
}

export interface SubscriptionResult {
  id: string;
  userId: string;
  planId: string;
  status: string;
  startAt: Date;
  endAt: Date;
}

// ─── Subscription Service ────────────────────────────────

/**
 * Activate a premium subscription for a user.
 * This is the SINGLE source of truth for granting premium access.
 * Both automatic payments and admin approvals use this same function.
 *
 * Never duplicate business logic.
 */
export async function activateSubscription(
  params: ActivateSubscriptionParams,
): Promise<SubscriptionResult> {
  const { userId, transactionId, planId, startAt = new Date() } = params;

  const plan: PlanConfig | null = SUBSCRIPTION_PLANS[planId];
  if (!plan) {
    throw new Error(`Unknown plan: ${planId}`);
  }

  const endAt = new Date(startAt);
  endAt.setDate(endAt.getDate() + plan.durationDays);

  // Create subscription record
  const subscription = await prisma.subscription.create({
    data: {
      userId,
      transactionId,
      planId: plan.id,
      status: 'active',
      startAt,
      endAt,
    },
  });

  // Update user record with cached subscription info
  await prisma.user.update({
    where: { id: userId },
    data: {
      role: 'premium',
      subscriptionStatus: 'active',
      currentPlanId: plan.id,
      subscriptionStartAt: startAt,
      subscriptionEndAt: endAt,
    },
  });

  return {
    id: subscription.id,
    userId: subscription.userId,
    planId: subscription.planId,
    status: subscription.status,
    startAt: subscription.startAt,
    endAt: subscription.endAt,
  };
}

/**
 * Get a user's active subscription.
 */
export async function getActiveSubscription(userId: string) {
  return prisma.subscription.findFirst({
    where: {
      userId,
      status: 'active',
      endAt: { gte: new Date() },
    },
    orderBy: { endAt: 'desc' },
    include: { transaction: true },
  });
}

/**
 * Get all subscriptions for a user (history).
 */
export async function getUserSubscriptions(userId: string) {
  return prisma.subscription.findMany({
    where: { userId },
    orderBy: { startAt: 'desc' },
    include: { transaction: true },
  });
}

/**
 * Get all active subscriptions (for admin).
 */
export async function getAllActiveSubscriptions() {
  return prisma.subscription.findMany({
    where: {
      status: 'active',
      endAt: { gte: new Date() },
    },
    orderBy: { startAt: 'desc' },
    include: { user: true, transaction: true },
  });
}

/**
 * Get all subscriptions (for admin).
 */
export async function getAllSubscriptions() {
  return prisma.subscription.findMany({
    orderBy: { startAt: 'desc' },
    include: { user: true, transaction: true },
  });
}

/**
 * Cancel a subscription.
 */
export async function cancelSubscription(subscriptionId: string): Promise<void> {
  const sub = await prisma.subscription.update({
    where: { id: subscriptionId },
    data: { status: 'cancelled' },
    include: { user: true },
  });

  // Revoke premium only if no other active subscription exists
  const otherActive = await prisma.subscription.findFirst({
    where: {
      userId: sub.userId,
      id: { not: subscriptionId },
      status: 'active',
      endAt: { gte: new Date() },
    },
  });

  if (!otherActive) {
    await prisma.user.update({
      where: { id: sub.userId },
      data: {
        role: 'free',
        subscriptionStatus: 'expired',
        currentPlanId: null,
        subscriptionStartAt: null,
        subscriptionEndAt: null,
      },
    });
  }
}

/**
 * Suspend a subscription (admin action).
 */
export async function suspendSubscription(subscriptionId: string): Promise<void> {
  const sub = await prisma.subscription.update({
    where: { id: subscriptionId },
    data: { status: 'suspended' },
  });

  await prisma.user.update({
    where: { id: sub.userId },
    data: {
      role: 'free',
      subscriptionStatus: 'expired',
    },
  });
}

/**
 * Extend a subscription's end date.
 */
export async function extendSubscription(
  subscriptionId: string,
  additionalDays: number,
): Promise<void> {
  const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
  if (!sub) throw new Error('Subscription not found');

  const currentEnd = sub.endAt;
  const base = currentEnd > new Date() ? currentEnd : new Date();
  const newEnd = new Date(base);
  newEnd.setDate(newEnd.getDate() + additionalDays);

  await prisma.subscription.update({
    where: { id: subscriptionId },
    data: {
      endAt: newEnd,
      status: 'active',
    },
  });

  await prisma.user.update({
    where: { id: sub.userId },
    data: {
      role: 'premium',
      subscriptionStatus: 'active',
      subscriptionEndAt: newEnd,
    },
  });
}

/**
 * Expire a subscription (cron job).
 */
export async function expireSubscription(subscriptionId: string): Promise<void> {
  const sub = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
  });
  if (!sub) return;

  await prisma.subscription.update({
    where: { id: subscriptionId },
    data: { status: 'expired' },
  });

  // Check if user has any other active subscriptions
  const otherActive = await prisma.subscription.findFirst({
    where: {
      userId: sub.userId,
      id: { not: subscriptionId },
      status: 'active',
      endAt: { gte: new Date() },
    },
  });

  if (!otherActive) {
    await prisma.user.update({
      where: { id: sub.userId },
      data: {
        role: 'free',
        subscriptionStatus: 'expired',
      },
    });
  }
}

import { db } from '@/shared/services/firebase';
import { collection, getDocs } from 'firebase/firestore';
import type { UserDocument, SubscriptionDocument } from '@/shared/types/common';

const USERS_COLLECTION = 'users';
const SUBSCRIPTIONS_COLLECTION = 'subscriptions';

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return startOfDay(d);
}

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export interface TrendSeriesPoint {
  label: string;
  value: number;
}

export interface OverviewAnalytics {
  totalUsers: number;
  premiumUsers: number;
  activeSubscriptions: number;
  totalRevenue: number;
  monthlyRevenue: number;
  newUsersToday: number;
  userGrowthPct: number | null;
  revenueGrowthPct: number | null;
  subscriptionGrowthPct: number | null;
  userSeries: TrendSeriesPoint[];
  revenueSeries: TrendSeriesPoint[];
  subscriptionSeries: TrendSeriesPoint[];
}

// Buckets the last `days` days (inclusive of today) for a simple day-by-day
// trend line — used by both the Overview and Analytics charts.
function bucketByDay<T>(
  items: T[],
  getDate: (item: T) => Date | null,
  days: number,
  reduce: (bucketItems: T[]) => number,
): TrendSeriesPoint[] {
  const buckets = Array.from({ length: days }, (_, i) => daysAgo(days - 1 - i));
  const now = new Date();
  return buckets.map((day, i) => {
    const next = i < buckets.length - 1 ? buckets[i + 1]! : new Date(now.getTime() + 1);
    const bucketItems = items.filter((item) => {
      const date = getDate(item);
      return date && date >= day && date < next;
    });
    return {
      label: day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      value: reduce(bucketItems),
    };
  });
}

// periodDays sets the comparison window used for the trend percentages
// (e.g. 7 = "this week vs last week"); the day-bucketed chart series below
// always covers the most recent 14 days regardless of this setting.
export async function getOverviewAnalytics(periodDays: number = 30): Promise<OverviewAnalytics> {
  const [usersSnap, subsSnap] = await Promise.all([
    getDocs(collection(db, USERS_COLLECTION)),
    getDocs(collection(db, SUBSCRIPTIONS_COLLECTION)),
  ]);

  const users = usersSnap.docs.map((d) => d.data() as UserDocument);
  const subs = subsSnap.docs.map((d) => d.data() as SubscriptionDocument);

  const period = periodDays;
  const periodStart = daysAgo(period);
  const priorPeriodStart = daysAgo(period * 2);
  const todayStart = startOfDay(new Date());

  const usersInPeriod = users.filter((u) => u.createdAt && u.createdAt.toDate() >= periodStart);
  const usersInPriorPeriod = users.filter(
    (u) => u.createdAt && u.createdAt.toDate() >= priorPeriodStart && u.createdAt.toDate() < periodStart,
  );

  const subsInPeriod = subs.filter((s) => s.createdAt && s.createdAt.toDate() >= periodStart);
  const subsInPriorPeriod = subs.filter(
    (s) => s.createdAt && s.createdAt.toDate() >= priorPeriodStart && s.createdAt.toDate() < periodStart,
  );

  const revenueInPeriod = subsInPeriod.reduce((sum, s) => sum + (s.amount || 0), 0);
  const revenueInPriorPeriod = subsInPriorPeriod.reduce((sum, s) => sum + (s.amount || 0), 0);

  return {
    totalUsers: users.length,
    premiumUsers: users.filter((u) => u.role === 'premium').length,
    activeSubscriptions: subs.filter((s) => s.status === 'active').length,
    totalRevenue: subs.reduce((sum, s) => sum + (s.amount || 0), 0),
    monthlyRevenue: revenueInPeriod,
    newUsersToday: users.filter((u) => u.createdAt && u.createdAt.toDate() >= todayStart).length,
    userGrowthPct: pctChange(usersInPeriod.length, usersInPriorPeriod.length),
    revenueGrowthPct: pctChange(revenueInPeriod, revenueInPriorPeriod),
    subscriptionGrowthPct: pctChange(subsInPeriod.length, subsInPriorPeriod.length),
    userSeries: bucketByDay(users, (u) => u.createdAt?.toDate() ?? null, 14, (b) => b.length),
    revenueSeries: bucketByDay(
      subs,
      (s) => s.createdAt?.toDate() ?? null,
      14,
      (b) => b.reduce((sum, s) => sum + (s.amount || 0), 0),
    ),
    subscriptionSeries: bucketByDay(subs, (s) => s.createdAt?.toDate() ?? null, 14, (b) => b.length),
  };
}

export interface TopPayingUser {
  userId: string;
  displayName: string;
  email: string;
  totalSpent: number;
  paymentsCount: number;
}

export async function getTopPayingUsers(count: number = 5): Promise<TopPayingUser[]> {
  const [usersSnap, subsSnap] = await Promise.all([
    getDocs(collection(db, USERS_COLLECTION)),
    getDocs(collection(db, SUBSCRIPTIONS_COLLECTION)),
  ]);

  const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data() as UserDocument]));
  const subs = subsSnap.docs.map((d) => d.data() as SubscriptionDocument);

  const totals = new Map<string, { totalSpent: number; paymentsCount: number }>();
  for (const s of subs) {
    const entry = totals.get(s.userId) ?? { totalSpent: 0, paymentsCount: 0 };
    entry.totalSpent += s.amount || 0;
    entry.paymentsCount += 1;
    totals.set(s.userId, entry);
  }

  return Array.from(totals.entries())
    .map(([userId, stats]) => {
      const user = userMap.get(userId);
      return {
        userId,
        displayName: user?.displayName || 'Unknown',
        email: user?.email || '',
        ...stats,
      };
    })
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, count);
}

export async function getPremiumConversionRate(): Promise<number> {
  const usersSnap = await getDocs(collection(db, USERS_COLLECTION));
  const users = usersSnap.docs.map((d) => d.data() as UserDocument);
  if (users.length === 0) return 0;
  return Math.round((users.filter((u) => u.role === 'premium').length / users.length) * 100);
}

import { useState, useEffect, useCallback } from 'react';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Skeleton } from '@/shared/components/Skeleton';
import { StatCard } from '@/features/admin/components/StatCard';
import { LineChart } from '@/features/admin/components/LineChart';
import { BarChart } from '@/features/admin/components/BarChart';
import { PeriodSelect } from '@/features/admin/components/PeriodSelect';
import * as analyticsService from '@/features/admin/services/analyticsService';
import type { OverviewAnalytics, TopPayingUser } from '@/features/admin/services/analyticsService';
import { formatCurrency } from '@/shared/utils/formatters';

export default function AdminAnalyticsPage() {
  const [periodDays, setPeriodDays] = useState(30);
  const [analytics, setAnalytics] = useState<OverviewAnalytics | null>(null);
  const [topUsers, setTopUsers] = useState<TopPayingUser[]>([]);
  const [conversionRate, setConversionRate] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async (days: number) => {
    try {
      setLoading(true);
      const [overview, top, conversion] = await Promise.all([
        analyticsService.getOverviewAnalytics(days),
        analyticsService.getTopPayingUsers(5),
        analyticsService.getPremiumConversionRate(),
      ]);
      setAnalytics(overview);
      setTopUsers(top);
      setConversionRate(conversion);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(periodDays);
  }, [fetchData, periodDays]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between gap-4 mb-8 flex-wrap">
        <div>
          <h1 className="text-display-md font-display font-semibold text-text-primary">Analytics</h1>
          <p className="text-body-sm text-text-muted mt-1">Growth, revenue, and subscriber trends</p>
        </div>
        <PeriodSelect value={periodDays} onChange={setPeriodDays} />
      </div>

      {error && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Premium Conversion Rate"
          value={`${conversionRate}%`}
          loading={loading}
          color="premium"
          icon={<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />}
        />
        <StatCard
          label="Total Revenue"
          value={formatCurrency(analytics?.totalRevenue ?? 0)}
          loading={loading}
          color="accent"
          icon={<path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />}
        />
        <StatCard
          label="User Growth"
          value={`${analytics?.userGrowthPct ?? 0}%`}
          loading={loading}
          color="success"
          trendPct={analytics?.userGrowthPct}
          icon={<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />}
        />
        <StatCard
          label="Active Subscriptions"
          value={analytics?.activeSubscriptions ?? 0}
          loading={loading}
          color="default"
          trendPct={analytics?.subscriptionGrowthPct}
          icon={<rect x="2" y="5" width="20" height="14" rx="2" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <GlassPanel>
          <h2 className="text-body font-semibold text-text-primary mb-4">User Growth</h2>
          {loading || !analytics ? (
            <Skeleton className="h-[220px] w-full rounded-glass" />
          ) : (
            <LineChart data={analytics.userSeries} color="var(--color-accent)" />
          )}
        </GlassPanel>

        <GlassPanel>
          <h2 className="text-body font-semibold text-text-primary mb-4">Revenue</h2>
          {loading || !analytics ? (
            <Skeleton className="h-[220px] w-full rounded-glass" />
          ) : (
            <BarChart data={analytics.revenueSeries} color="var(--color-premium)" formatValue={(v) => formatCurrency(v)} />
          )}
        </GlassPanel>

        <GlassPanel className="lg:col-span-2">
          <h2 className="text-body font-semibold text-text-primary mb-4">Subscription Trends</h2>
          {loading || !analytics ? (
            <Skeleton className="h-[220px] w-full rounded-glass" />
          ) : (
            <LineChart data={analytics.subscriptionSeries} color="var(--color-success)" />
          )}
        </GlassPanel>
      </div>

      <GlassPanel>
        <h2 className="text-body font-semibold text-text-primary mb-4">Top Paying Users</h2>
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-glass" />
            ))}
          </div>
        ) : topUsers.length === 0 ? (
          <p className="text-body-sm text-text-muted py-4">No payments recorded yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="text-left text-text-muted text-body-xs uppercase tracking-wider border-b border-glass-border">
                  <th className="py-2 font-medium">User</th>
                  <th className="py-2 font-medium">Payments</th>
                  <th className="py-2 font-medium text-right">Total Spent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-glass-border">
                {topUsers.map((u) => (
                  <tr key={u.userId}>
                    <td className="py-3">
                      <p className="font-medium text-text-primary">{u.displayName}</p>
                      <p className="text-body-xs text-text-muted">{u.email}</p>
                    </td>
                    <td className="py-3 text-text-secondary">{u.paymentsCount}</td>
                    <td className="py-3 text-right font-medium text-premium-light">{formatCurrency(u.totalSpent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassPanel>
    </div>
  );
}

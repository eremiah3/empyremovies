import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Skeleton } from '@/shared/components/Skeleton';
import { StatCard } from '@/features/admin/components/StatCard';
import { LineChart } from '@/features/admin/components/LineChart';
import { BarChart } from '@/features/admin/components/BarChart';
import { PeriodSelect } from '@/features/admin/components/PeriodSelect';
import * as adminService from '@/features/admin/services/adminService';
import * as analyticsService from '@/features/admin/services/analyticsService';
import * as announcementService from '@/features/announcements/services/announcementService';
import { ROUTES } from '@/shared/constants/routes';
import { getTimeAgo, formatCurrency } from '@/shared/utils/formatters';
import type { UserDocument, PaymentRequestDocument, AnnouncementDocument } from '@/shared/types/common';
import type { OverviewAnalytics } from '@/features/admin/services/analyticsService';

export default function AdminOverviewPage() {
  const [periodDays, setPeriodDays] = useState(30);
  const [analytics, setAnalytics] = useState<OverviewAnalytics | null>(null);
  const [allRequests, setAllRequests] = useState<PaymentRequestDocument[]>([]);
  const [recentUsers, setRecentUsers] = useState<UserDocument[]>([]);
  const [recentPayments, setRecentPayments] = useState<PaymentRequestDocument[]>([]);
  const [recentAnnouncements, setRecentAnnouncements] = useState<AnnouncementDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async (days: number) => {
    try {
      setLoading(true);
      const [analyticsData, requests, usersData, paymentsData, announcementsData] = await Promise.all([
        analyticsService.getOverviewAnalytics(days),
        adminService.getAllPaymentRequests(),
        adminService.getRecentUsers(5),
        adminService.getRecentPaymentRequests(5),
        announcementService.getAllAnnouncements(),
      ]);
      setAnalytics(analyticsData);
      setAllRequests(requests);
      setRecentUsers(usersData);
      setRecentPayments(paymentsData);
      setRecentAnnouncements(announcementsData.slice(0, 4));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll(periodDays);
  }, [fetchAll, periodDays]);

  const pendingRequests = allRequests.filter((r) => r.status === 'pending').length;
  const approvedRequests = allRequests.filter((r) => r.status === 'approved').length;
  const rejectedRequests = allRequests.filter((r) => r.status === 'rejected').length;
  const premiumPct = analytics && analytics.totalUsers > 0
    ? Math.round((analytics.premiumUsers / analytics.totalUsers) * 100)
    : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between gap-4 mb-8 flex-wrap">
        <div>
          <h1 className="text-display-md font-display font-semibold text-text-primary">
            Admin Dashboard
          </h1>
          <p className="text-body-sm text-text-muted mt-1">
            Platform overview and recent activity
          </p>
        </div>
        <PeriodSelect value={periodDays} onChange={setPeriodDays} />
      </div>

      {error && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        <StatCard
          label="Total Users"
          value={analytics?.totalUsers ?? 0}
          loading={loading}
          color="accent"
          trendPct={analytics?.userGrowthPct}
          icon={<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />}
        />
        <StatCard
          label={`Premium Subscribers · ${premiumPct}% of total`}
          value={analytics?.premiumUsers ?? 0}
          loading={loading}
          color="premium"
          icon={<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />}
        />
        <StatCard
          label="Active Subscriptions"
          value={analytics?.activeSubscriptions ?? 0}
          loading={loading}
          color="success"
          trendPct={analytics?.subscriptionGrowthPct}
          icon={<rect x="2" y="5" width="20" height="14" rx="2" />}
        />
        <StatCard
          label="Total Revenue"
          value={formatCurrency(analytics?.totalRevenue ?? 0)}
          loading={loading}
          color="premium"
          icon={<path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />}
        />
        <StatCard
          label="Revenue This Period"
          value={formatCurrency(analytics?.monthlyRevenue ?? 0)}
          loading={loading}
          color="accent"
          trendPct={analytics?.revenueGrowthPct}
          icon={<path d="M3 3v18h18" />}
        />
        <StatCard
          label="New Users Today"
          value={analytics?.newUsersToday ?? 0}
          loading={loading}
          color="success"
          icon={<path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8zM20 8v6M23 11h-6" />}
        />
        <StatCard
          label="Pending Requests"
          value={pendingRequests}
          loading={loading}
          color="premium"
          icon={<path d="M12 8v4l3 3M12 22a10 10 0 100-20 10 10 0 000 20z" />}
        />
        <StatCard
          label="Approved Requests"
          value={approvedRequests}
          loading={loading}
          color="success"
          icon={<path d="M20 6L9 17l-5-5" />}
        />
        <StatCard
          label="Rejected Requests"
          value={rejectedRequests}
          loading={loading}
          color="danger"
          icon={<path d="M18 6L6 18M6 6l12 12" />}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <GlassPanel>
          <h2 className="text-body font-semibold text-text-primary mb-4">User Registrations</h2>
          {loading || !analytics ? (
            <Skeleton className="h-[220px] w-full rounded-glass" />
          ) : (
            <LineChart data={analytics.userSeries} color="var(--color-accent)" />
          )}
        </GlassPanel>

        <GlassPanel>
          <h2 className="text-body font-semibold text-text-primary mb-4">Revenue Overview</h2>
          {loading || !analytics ? (
            <Skeleton className="h-[220px] w-full rounded-glass" />
          ) : (
            <BarChart data={analytics.revenueSeries} color="var(--color-premium)" formatValue={(v) => formatCurrency(v)} />
          )}
        </GlassPanel>

        <GlassPanel className="lg:col-span-2">
          <h2 className="text-body font-semibold text-text-primary mb-4">Subscriptions Overview</h2>
          {loading || !analytics ? (
            <Skeleton className="h-[220px] w-full rounded-glass" />
          ) : (
            <LineChart data={analytics.subscriptionSeries} color="var(--color-success)" />
          )}
        </GlassPanel>
      </div>

      {/* Recent activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <GlassPanel>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-body font-semibold text-text-primary">Latest Users</h2>
            <Link to={ROUTES.ADMIN_USERS} className="text-body-xs text-accent-light hover:underline">
              View all
            </Link>
          </div>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full rounded-glass" />
              ))}
            </div>
          ) : recentUsers.length === 0 ? (
            <p className="text-body-sm text-text-muted py-4">No users yet</p>
          ) : (
            <div className="space-y-1">
              {recentUsers.map((u) => (
                <div key={u.uid} className="flex items-center gap-3 py-2">
                  <div className="w-9 h-9 rounded-full bg-accent/20 flex items-center justify-center text-body-sm font-semibold text-accent-light flex-shrink-0">
                    {u.displayName?.charAt(0)?.toUpperCase() ?? '?'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-medium text-text-primary truncate">
                      {u.displayName || 'Unnamed'}
                    </p>
                    <p className="text-body-xs text-text-muted truncate">{u.email}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-body-xs font-medium flex-shrink-0 ${
                      u.role === 'admin'
                        ? 'bg-accent/20 text-accent-light'
                        : u.role === 'premium'
                          ? 'bg-premium/20 text-premium-light'
                          : 'bg-glass-surface text-text-secondary'
                    }`}
                  >
                    {u.role}
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassPanel>

        <GlassPanel>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-body font-semibold text-text-primary">Latest Payments</h2>
            <Link to={ROUTES.ADMIN_PAYMENT_REQUESTS} className="text-body-xs text-accent-light hover:underline">
              View all
            </Link>
          </div>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full rounded-glass" />
              ))}
            </div>
          ) : recentPayments.length === 0 ? (
            <p className="text-body-sm text-text-muted py-4">No payment requests yet</p>
          ) : (
            <div className="space-y-1">
              {recentPayments.map((p) => (
                <div key={p.id} className="flex items-center gap-3 py-2">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                      p.status === 'pending'
                        ? 'bg-premium/20 text-premium-light'
                        : p.status === 'approved'
                          ? 'bg-success/20 text-success'
                          : 'bg-red-500/20 text-red-400'
                    }`}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-medium text-text-primary truncate">
                      {formatCurrency(p.amount, p.currency)}
                    </p>
                    <p className="text-body-xs text-text-muted truncate">
                      {p.createdAt ? getTimeAgo(p.createdAt.toDate()) : ''}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-body-xs font-medium flex-shrink-0 capitalize ${
                      p.status === 'pending'
                        ? 'bg-premium/20 text-premium-light'
                        : p.status === 'approved'
                          ? 'bg-success/20 text-success'
                          : 'bg-red-500/20 text-red-400'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassPanel>

        <GlassPanel>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-body font-semibold text-text-primary">Latest Announcements</h2>
            <Link to={ROUTES.ADMIN_ANNOUNCEMENTS} className="text-body-xs text-accent-light hover:underline">
              View all
            </Link>
          </div>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full rounded-glass" />
              ))}
            </div>
          ) : recentAnnouncements.length === 0 ? (
            <p className="text-body-sm text-text-muted py-4">No announcements yet</p>
          ) : (
            <div className="space-y-1">
              {recentAnnouncements.map((a) => (
                <div key={a.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-body-sm font-medium text-text-primary truncate">{a.title}</p>
                    <span
                      className={`px-2 py-0.5 rounded text-body-xs font-medium flex-shrink-0 ${
                        a.active ? 'bg-success/20 text-success' : 'bg-glass-surface text-text-secondary'
                      }`}
                    >
                      {a.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-body-xs text-text-muted truncate">{a.content}</p>
                </div>
              ))}
            </div>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}

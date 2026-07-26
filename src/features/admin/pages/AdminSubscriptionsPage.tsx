import { useState, useEffect, useCallback, useMemo } from 'react';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Button } from '@/shared/components/Button';
import { Skeleton } from '@/shared/components/Skeleton';
import * as adminService from '@/features/admin/services/adminService';
import { formatCurrency } from '@/shared/utils/formatters';
import type { SubscriptionDocument, UserDocument } from '@/shared/types/common';

function formatDate(timestamp: SubscriptionDocument['startDate'] | null | undefined): string {
  if (!timestamp) return '—';
  return timestamp.toDate().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

const STATUS_STYLES: Record<SubscriptionDocument['status'], string> = {
  active: 'bg-success/20 text-success',
  expired: 'bg-glass-surface text-text-secondary',
  cancelled: 'bg-red-500/20 text-red-400',
  pending: 'bg-premium/20 text-premium-light',
};

export default function AdminSubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<SubscriptionDocument[]>([]);
  const [users, setUsers] = useState<UserDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [subs, allUsers] = await Promise.all([
        adminService.getAllSubscriptions(),
        adminService.getAllUsers(),
      ]);
      setSubscriptions(subs);
      setUsers(allUsers);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load subscriptions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);

  const stats = useMemo(() => {
    const active = subscriptions.filter((s) => s.status === 'active').length;
    const expiredOrCancelled = subscriptions.filter((s) => s.status === 'expired' || s.status === 'cancelled').length;
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const monthlyRevenue = subscriptions
      .filter((s) => s.createdAt && s.createdAt.toDate() >= thirtyDaysAgo)
      .reduce((sum, s) => sum + (s.amount || 0), 0);
    return { active, expiredOrCancelled, monthlyRevenue };
  }, [subscriptions]);

  const handleExtend = async (sub: SubscriptionDocument) => {
    setActionLoadingId(sub.id);
    try {
      await adminService.extendSubscription(sub.id, sub.userId, 30);
      await fetchData();
    } catch {
      setError('Failed to extend subscription');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCancel = async (sub: SubscriptionDocument) => {
    setActionLoadingId(sub.id);
    try {
      await adminService.cancelSubscription(sub.id, sub.userId);
      await fetchData();
    } catch {
      setError('Failed to cancel subscription');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <h1 className="text-display-md font-display font-semibold text-text-primary">Subscriptions</h1>
        <p className="text-body-sm text-text-muted mt-1">
          {subscriptions.length} subscription{subscriptions.length !== 1 ? 's' : ''} on record
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <GlassPanel>
          <p className="text-body-xs text-text-muted">Active Plans</p>
          {loading ? <Skeleton className="h-7 w-16 mt-1" /> : (
            <p className="text-display-sm font-display font-bold text-success">{stats.active}</p>
          )}
        </GlassPanel>
        <GlassPanel>
          <p className="text-body-xs text-text-muted">Expired / Cancelled</p>
          {loading ? <Skeleton className="h-7 w-16 mt-1" /> : (
            <p className="text-display-sm font-display font-bold text-text-primary">{stats.expiredOrCancelled}</p>
          )}
        </GlassPanel>
        <GlassPanel>
          <p className="text-body-xs text-text-muted">Revenue (Last 30 Days)</p>
          {loading ? <Skeleton className="h-7 w-24 mt-1" /> : (
            <p className="text-display-sm font-display font-bold text-premium-light">{formatCurrency(stats.monthlyRevenue)}</p>
          )}
        </GlassPanel>
      </div>

      {error && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-glass" />
          ))}
        </div>
      ) : subscriptions.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">No subscriptions yet</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-glass-lg border border-glass-border">
          <table className="w-full text-body-sm">
            <thead className="bg-glass-surface sticky top-0">
              <tr className="text-left text-text-muted text-body-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Plan</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Start Date</th>
                <th className="px-4 py-3 font-medium">Expiry Date</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass-border">
              {subscriptions.map((sub) => {
                const user = userMap.get(sub.userId);
                return (
                  <tr key={sub.id} className="hover:bg-glass-surface/50 transition-colors duration-fast">
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary truncate">{user?.displayName || 'Unknown user'}</p>
                      <p className="text-body-xs text-text-muted truncate">{user?.email || sub.userId}</p>
                    </td>
                    <td className="px-4 py-3 text-text-secondary capitalize">
                      {sub.plan} · {formatCurrency(sub.amount, sub.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-body-xs font-medium capitalize ${STATUS_STYLES[sub.status]}`}>
                        {sub.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{formatDate(sub.startDate)}</td>
                    <td className="px-4 py-3 text-text-secondary">{formatDate(sub.endDate)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleExtend(sub)}
                          isLoading={actionLoadingId === sub.id}
                        >
                          Extend
                        </Button>
                        {sub.status === 'active' && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => handleCancel(sub)}
                            isLoading={actionLoadingId === sub.id}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

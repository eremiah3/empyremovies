import { useState, useEffect, useCallback, useMemo } from 'react';
import { Skeleton } from '@/shared/components/Skeleton';
import * as adminService from '@/features/admin/services/adminService';
import { formatCurrency, getTimeAgo } from '@/shared/utils/formatters';
import type { SubscriptionDocument, UserDocument } from '@/shared/types/common';

const METHOD_LABEL: Record<SubscriptionDocument['provider'], string> = {
  flutterwave: 'Card (Flutterwave)',
  bank_transfer: 'Bank Transfer',
};

const STATUS_STYLES: Record<SubscriptionDocument['status'], string> = {
  active: 'bg-success/20 text-success',
  expired: 'bg-glass-surface text-text-secondary',
  cancelled: 'bg-red-500/20 text-red-400',
  pending: 'bg-premium/20 text-premium-light',
};

export default function AdminPaymentLedgerPage() {
  const [payments, setPayments] = useState<SubscriptionDocument[]>([]);
  const [users, setUsers] = useState<UserDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [subs, allUsers] = await Promise.all([
        adminService.getAllSubscriptions(),
        adminService.getAllUsers(),
      ]);
      setPayments(subs);
      setUsers(allUsers);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const totalRevenue = useMemo(() => payments.reduce((sum, p) => sum + (p.amount || 0), 0), [payments]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
        <div>
          <h1 className="text-display-md font-display font-semibold text-text-primary">Payments</h1>
          <p className="text-body-sm text-text-muted mt-1">
            {payments.length} payment{payments.length !== 1 ? 's' : ''} · {formatCurrency(totalRevenue)} total
          </p>
        </div>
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
      ) : payments.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">No payments recorded yet</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-glass-lg border border-glass-border">
          <table className="w-full text-body-sm">
            <thead className="bg-glass-surface sticky top-0">
              <tr className="text-left text-text-muted text-body-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass-border">
              {payments.map((p) => {
                const user = userMap.get(p.userId);
                const reference = p.flutterwaveReference || p.flutterwaveTransactionId || p.paymentRequestId || '—';
                return (
                  <tr key={p.id} className="hover:bg-glass-surface/50 transition-colors duration-fast">
                    <td className="px-4 py-3">
                      <p className="font-medium text-text-primary truncate">{user?.displayName || 'Unknown user'}</p>
                      <p className="text-body-xs text-text-muted truncate">{user?.email || p.userId}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-text-primary">{formatCurrency(p.amount, p.currency)}</td>
                    <td className="px-4 py-3 text-text-secondary truncate max-w-[160px]">{reference}</td>
                    <td className="px-4 py-3 text-text-secondary">{METHOD_LABEL[p.provider]}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-body-xs font-medium capitalize ${STATUS_STYLES[p.status]}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">
                      {p.createdAt ? getTimeAgo(p.createdAt.toDate()) : '—'}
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

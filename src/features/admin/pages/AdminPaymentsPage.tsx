import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import { Button } from '@/shared/components/Button';
import { Skeleton } from '@/shared/components/Skeleton';
import { GlassModal } from '@/shared/components/GlassModal';
import { Input } from '@/shared/components/Input';
import * as adminService from '@/features/admin/services/adminService';
import type { PaymentRequestDocument } from '@/shared/types/common';
import { formatCurrency } from '@/shared/utils/formatters';

export default function AdminPaymentsPage() {
  const currentUser = useAuthStore((state) => state.user);
  const [requests, setRequests] = useState<PaymentRequestDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<PaymentRequestDocument | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchRequests = useCallback(async () => {
    try {
      setLoading(true);
      const data = await adminService.getAllPaymentRequests();
      setRequests(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payment requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleApprove = async (requestId: string) => {
    if (!currentUser) return;
    setActionLoading(true);
    try {
      await adminService.approvePaymentRequest(requestId, currentUser.uid);
      await fetchRequests();
      setSelectedRequest(null);
    } catch {
      setError('Failed to approve payment');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (requestId: string) => {
    if (!currentUser) return;
    setActionLoading(true);
    try {
      await adminService.rejectPaymentRequest(requestId, currentUser.uid, rejectReason);
      await fetchRequests();
      setSelectedRequest(null);
      setRejectReason('');
    } catch {
      setError('Failed to reject payment');
    } finally {
      setActionLoading(false);
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-display-md font-display font-semibold text-text-primary">
            Payment Requests
          </h1>
          <p className="text-body-sm text-text-muted mt-1">
            {pendingCount} pending · {requests.length} total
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
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-glass" />
          ))}
        </div>
      ) : requests.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">No payment requests yet</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-glass-lg border border-glass-border">
          <table className="w-full text-body-sm">
            <thead className="bg-glass-surface sticky top-0">
              <tr className="text-left text-text-muted text-body-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Reference</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass-border">
              {requests.map((req) => (
                <tr key={req.id} className="hover:bg-glass-surface/50 transition-colors duration-fast">
                  <td className="px-4 py-3 font-medium text-text-primary">
                    {formatCurrency(req.amount, req.currency)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-text-secondary">{req.referenceCode}</p>
                    {req.adminNotes && (
                      <p className="text-body-xs text-text-muted mt-0.5">Note: {req.adminNotes}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-body-xs font-medium ${
                      req.status === 'pending' ? 'bg-premium/20 text-premium-light' :
                      req.status === 'approved' ? 'bg-success/20 text-success' :
                      'bg-red-500/20 text-red-400'
                    }`}>
                      {req.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {req.status === 'pending' && (
                      <Button variant="ghost" size="sm" onClick={() => setSelectedRequest(req)}>
                        Review
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Review Modal */}
      <GlassModal
        isOpen={!!selectedRequest}
        onClose={() => { setSelectedRequest(null); setRejectReason(''); }}
        title="Review Payment Request"
        size="sm"
      >
        {selectedRequest && (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Amount:</span>{' '}
                {formatCurrency(selectedRequest.amount, selectedRequest.currency)}
              </p>
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Reference:</span>{' '}
                {selectedRequest.referenceCode}
              </p>
              {selectedRequest.notes && (
                <p className="text-body-sm text-text-secondary">
                  <span className="text-text-primary">User Notes:</span>{' '}
                  {selectedRequest.notes}
                </p>
              )}
              <p className="text-body-sm text-text-secondary">
                <span className="text-text-primary">Proof of Payment:</span>{' '}
                {selectedRequest.proofUrl ? (
                  <a href={selectedRequest.proofUrl} target="_blank" rel="noopener noreferrer" className="text-accent-light hover:underline">
                    View attachment
                  </a>
                ) : (
                  <span className="text-text-muted">No proof submitted</span>
                )}
              </p>
            </div>

            <div className="flex gap-2">
              <Button
                variant="primary"
                onClick={() => handleApprove(selectedRequest.id)}
                isLoading={actionLoading}
                className="flex-1"
              >
                Approve
              </Button>
              <Button
                variant="danger"
                onClick={() => handleReject(selectedRequest.id)}
                isLoading={actionLoading}
                className="flex-1"
              >
                Reject
              </Button>
            </div>

            <Input
              label="Rejection Reason (optional)"
              placeholder="Why is this being rejected?"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
        )}
      </GlassModal>
    </div>
  );
}
import { useState } from 'react';
import { GlassCard } from '@/shared/components/GlassCard';
import { GlassModal } from '@/shared/components/GlassModal';
import { Button } from '@/shared/components/Button';
import { Input } from '@/shared/components/Input';
import { PREMIUM_PRICE_NGN, PREMIUM_DURATION_DAYS } from '@/shared/constants/api';
import { initiateFlutterwavePayment } from '@/features/payments/services/flutterwaveClient';
import { getBankDetails, generateReferenceCode, submitPaymentRequest } from '@/features/payments/services/bankTransferService';
import { useAuthStore } from '@/features/auth/store/authStore';

export function PricingCards() {
  const user = useAuthStore((state) => state.user);
  const updateSubscription = useAuthStore((state) => state.updateSubscription);
  const [showBankTransfer, setShowBankTransfer] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'idle' | 'processing' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [bankNotes, setBankNotes] = useState('');

  const bankDetails = getBankDetails();
  const referenceCode = user ? generateReferenceCode(user.uid) : '';

  const handleFlutterwavePayment = () => {
    if (!user) return;

    setPaymentStatus('processing');
    setStatusMessage('Opening payment gateway...');

    initiateFlutterwavePayment({
      email: user.email ?? '',
      name: user.displayName ?? 'ETMovies User',
      userId: user.uid,
      onSuccess: async (transactionId, reference) => {
        try {
          // The checkout callback firing isn't proof of payment on its own —
          // the Cloud Function independently re-verifies this transaction
          // with Flutterwave before it writes anything.
          const { httpsCallable } = await import('firebase/functions');
          const { functions, db } = await import('@/shared/services/firebase');
          const { doc, getDoc } = await import('firebase/firestore');

          const verifyAndActivate = httpsCallable(functions, 'verifyAndActivateSubscription');
          await verifyAndActivate({ transactionId, txRef: reference });

          const snapshot = await getDoc(doc(db, 'users', user.uid));
          if (snapshot.exists()) {
            const fresh = snapshot.data() as import('@/shared/types/common').UserDocument;
            updateSubscription({
              role: fresh.role,
              subscriptionStatus: fresh.subscriptionStatus,
              subscriptionStartDate: fresh.subscriptionStartDate,
              subscriptionExpiryDate: fresh.subscriptionExpiryDate,
              paymentReference: fresh.paymentReference,
              paymentMethod: fresh.paymentMethod,
              lastRenewalDate: fresh.lastRenewalDate,
            });
          }
          setPaymentStatus('success');
          setStatusMessage('Payment successful! Welcome to Premium.');
        } catch {
          setPaymentStatus('error');
          setStatusMessage('Subscription activation failed. Contact support.');
        }
      },
      onError: (error) => {
        setPaymentStatus('error');
        setStatusMessage(error);
      },
      onClose: () => {
        if (paymentStatus === 'processing') {
          setPaymentStatus('idle');
          setStatusMessage('');
        }
      },
    });
  };

  const handleBankTransferSubmit = async () => {
    if (!user) return;

    setPaymentStatus('processing');
    setStatusMessage('Submitting payment request...');

    try {
      await submitPaymentRequest({
        userId: user.uid,
        referenceCode,
        notes: bankNotes || undefined,
      });

      setPaymentStatus('success');
      setStatusMessage(
        `Payment request submitted! Reference: ${referenceCode}. An admin will review your request shortly.`,
      );
    } catch {
      setPaymentStatus('error');
      setStatusMessage('Failed to submit payment request. Please try again.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Status Messages */}
      {paymentStatus === 'success' && (
        <div className="p-4 rounded-glass bg-green-500/10 border border-green-500/30 text-body-sm text-green-400">
          {statusMessage}
        </div>
      )}
      {paymentStatus === 'error' && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400">
          {statusMessage}
          <button
            type="button"
            onClick={() => { setPaymentStatus('idle'); setStatusMessage(''); }}
            className="block mt-2 text-accent hover:underline"
          >
            Try again
          </button>
        </div>
      )}

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl mx-auto">
        {/* Free Plan */}
        <GlassCard className="text-center p-8">
          <h3 className="text-display-sm font-display font-semibold text-text-primary mb-2">Free</h3>
          <p className="text-body-sm text-text-muted mb-6">Basic access</p>
          <p className="text-display-lg font-display font-bold text-text-primary mb-1">₦0</p>
          <p className="text-body-xs text-text-muted mb-6">Forever free</p>
          <ul className="text-body-sm text-text-secondary space-y-2 mb-8 text-left">
            <li className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400 flex-shrink-0"><path d="M20 6L9 17l-5-5" /></svg>
              Browse movies & TV shows
            </li>
            <li className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400 flex-shrink-0"><path d="M20 6L9 17l-5-5" /></svg>
              Search & discover content
            </li>
            <li className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400 flex-shrink-0"><path d="M20 6L9 17l-5-5" /></svg>
              Create watchlist & favorites
            </li>
            <li className="flex items-center gap-2 text-text-muted">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-text-muted flex-shrink-0"><path d="M18 6L6 18M6 6l12 12" /></svg>
              Premium content access
            </li>
          </ul>
          {user?.role === 'free' && (
            <Button variant="secondary" fullWidth disabled>
              Current Plan
            </Button>
          )}
        </GlassCard>

        {/* Premium Plan */}
        <GlassCard className="text-center p-8 border-accent/30 relative overflow-hidden">
          {/* Popular badge */}
          <div className="absolute top-3 right-3 px-2 py-0.5 rounded-full text-body-xs font-semibold bg-premium/20 text-premium-light border border-premium/30">
            Popular
          </div>

          <h3 className="text-display-sm font-display font-semibold text-text-primary mb-2">Premium</h3>
          <p className="text-body-sm text-text-muted mb-6">Full access</p>
          <p className="text-display-lg font-display font-bold text-premium-light mb-1">₦{PREMIUM_PRICE_NGN.toLocaleString()}</p>
          <p className="text-body-xs text-text-muted mb-6">per {PREMIUM_DURATION_DAYS} days</p>
          <ul className="text-body-sm text-text-secondary space-y-2 mb-8 text-left">
            <li className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400 flex-shrink-0"><path d="M20 6L9 17l-5-5" /></svg>
              Everything in Free
            </li>
            <li className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400 flex-shrink-0"><path d="M20 6L9 17l-5-5" /></svg>
              Stream premium content
            </li>
            <li className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400 flex-shrink-0"><path d="M20 6L9 17l-5-5" /></svg>
              Latest releases & top-rated
            </li>
            <li className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400 flex-shrink-0"><path d="M20 6L9 17l-5-5" /></svg>
              Ad-free experience
            </li>
          </ul>

          {user?.role === 'premium' || user?.role === 'admin' ? (
            <Button variant="secondary" fullWidth disabled>
              Active
            </Button>
          ) : (
            <div className="space-y-3">
              <Button
                variant="primary"
                fullWidth
                onClick={handleFlutterwavePayment}
                isLoading={paymentStatus === 'processing'}
              >
                Pay with Card
              </Button>
              <Button
                variant="secondary"
                fullWidth
                onClick={() => setShowBankTransfer(true)}
              >
                Pay via Bank Transfer
              </Button>
            </div>
          )}
        </GlassCard>
      </div>

      {/* Bank Transfer Modal */}
      <GlassModal
        isOpen={showBankTransfer}
        onClose={() => setShowBankTransfer(false)}
        title="Bank Transfer"
        size="sm"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-glass bg-glass-surface space-y-2">
            <p className="text-body-sm text-text-secondary">
              <span className="text-text-primary font-medium">Bank:</span> {bankDetails.bankName}
            </p>
            <p className="text-body-sm text-text-secondary">
              <span className="text-text-primary font-medium">Account Name:</span> {bankDetails.accountName}
            </p>
            <p className="text-body-sm text-text-secondary">
              <span className="text-text-primary font-medium">Account Number:</span>{' '}
              <span className="text-accent font-mono text-body">{bankDetails.accountNumber}</span>
            </p>
            <p className="text-body-sm text-text-secondary">
              <span className="text-text-primary font-medium">Amount:</span> ₦{PREMIUM_PRICE_NGN.toLocaleString()}
            </p>
          </div>

          <div className="p-4 rounded-glass bg-accent/10 border border-accent/20">
            <p className="text-body-sm text-text-secondary">
              <span className="text-text-primary font-medium">Your Reference Code:</span>{' '}
              <span className="text-accent font-mono text-body font-semibold">{referenceCode}</span>
            </p>
            <p className="text-body-xs text-text-muted mt-1">
              Use this reference when making the transfer. It helps us identify your payment.
            </p>
          </div>

          <Input
            label="Notes (optional)"
            placeholder="Any additional information..."
            value={bankNotes}
            onChange={(e) => setBankNotes(e.target.value)}
          />

          <Button
            fullWidth
            onClick={handleBankTransferSubmit}
            isLoading={paymentStatus === 'processing'}
          >
            I've Made the Transfer
          </Button>

          <p className="text-body-xs text-text-muted text-center">
            After submission, an admin will review and activate your premium access.
          </p>
        </div>
      </GlassModal>
    </div>
  );
}
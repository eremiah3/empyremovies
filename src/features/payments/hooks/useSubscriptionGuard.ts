import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { useAuthStore } from '@/features/auth/store/authStore';
import { checkAndExpireSubscription } from '@/features/payments/services/subscriptionService';
import { db } from '@/shared/services/firebase';
import type { UserDocument } from '@/shared/types/common';

interface SubscriptionGuardResult {
  checking: boolean;
  isEntitled: boolean;
}

// Re-verifies the subscription is still current every time someone
// attempts to watch premium content — catches a session left open past
// its expiry date without waiting for the next login/app refresh.
export function useSubscriptionGuard(active: boolean): SubscriptionGuardResult {
  const user = useAuthStore((state) => state.user);
  const updateSubscription = useAuthStore((state) => state.updateSubscription);
  const [checking, setChecking] = useState(active);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    async function verify() {
      if (!user) {
        setChecking(false);
        return;
      }
      setChecking(true);
      try {
        const snapshot = await getDoc(doc(db, 'users', user.uid));
        if (!cancelled && snapshot.exists()) {
          const fresh = await checkAndExpireSubscription(user.uid, snapshot.data() as UserDocument);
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
      } catch {
        // Non-fatal — fall back to the cached entitlement from auth state.
      } finally {
        if (!cancelled) setChecking(false);
      }
    }

    verify();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, user?.uid]);

  const isEntitled = user?.role === 'premium' || user?.role === 'admin';

  return { checking, isEntitled };
}

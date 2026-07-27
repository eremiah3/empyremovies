import { useEffect, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider } from '@/app/ThemeProvider';
import { useAuthStore, type AuthUser } from '@/features/auth/store/authStore';
import { usePremiumStore } from '@/features/premium/store/premiumStore';
import { checkAndExpireSubscription } from '@/features/payments/services/subscriptionService';
import { syncUserProfile } from '@/features/auth/services/userSyncService';
import { auth } from '@/shared/services/firebase';
import { onAuthStateChanged, getRedirectResult } from 'firebase/auth';
import { startPlatformAdBlocker, injectCSP } from '@/shared/services/adblockService';
import type { UserDocument } from '@/shared/types/common';

function mapUserDocumentToAuthUser(doc: UserDocument): AuthUser {
  return {
    uid: doc.uid,
    email: doc.email,
    displayName: doc.displayName,
    photoURL: doc.photoURL,
    username: doc.username,
    phone: doc.phone,
    country: doc.country,
    role: doc.role,
    subscriptionStatus: doc.subscriptionStatus,
    subscriptionStartDate: doc.subscriptionStartDate,
    subscriptionExpiryDate: doc.subscriptionExpiryDate,
    paymentReference: doc.paymentReference,
    paymentMethod: doc.paymentMethod,
    lastRenewalDate: doc.lastRenewalDate,
    blocked: doc.blocked,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    emailVerified: doc.emailVerified,
  };
}

function createMinimalAuthUser(firebaseUser: { uid: string; email: string | null; displayName: string | null; photoURL: string | null; emailVerified: boolean }): AuthUser {
  return {
    uid: firebaseUser.uid,
    email: firebaseUser.email,
    displayName: firebaseUser.displayName,
    photoURL: firebaseUser.photoURL,
    username: null,
    phone: null,
    country: null,
    role: 'free',
    subscriptionStatus: 'free',
    subscriptionStartDate: null,
    subscriptionExpiryDate: null,
    paymentReference: null,
    paymentMethod: null,
    lastRenewalDate: null,
    blocked: false,
    createdAt: null,
    updatedAt: null,
    emailVerified: firebaseUser.emailVerified,
  };
}

function AuthListener({ children }: { children: ReactNode }) {
  const { setUser, setInitialized, setFirestoreSyncError, logout } = useAuthStore();

  useEffect(() => {
    // Start platform-wide ad blocker
    const stopAdBlocker = startPlatformAdBlocker();
    injectCSP();

    // Handle redirect result for Google sign-in (used when popup is blocked on mobile)
    getRedirectResult(auth).then((result) => {
      if (result?.user) {
        console.log('[AuthListener] Redirect sign-in successful for', result.user.email);
      }
    }).catch((err) => {
      // Only log, don't surface to user — onAuthStateChanged handles the user session
      console.log('[AuthListener] Redirect result handled', err?.code || 'unknown');
    });

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          // Every login, every signup, and every app refresh with a
          // persisted session runs through here — this upserts the
          // users/{uid} doc (creating it if this is the first time we've
          // ever seen this uid) and is the single fix for profiles never
          // being created/updated on login.
          const userData = await syncUserProfile(firebaseUser);
          setFirestoreSyncError(null);

          // Also the one place a lapsed subscription gets caught and
          // rolled back to Free (role + subscriptionStatus), independent
          // of anything the client had cached.
          const freshUserData = await checkAndExpireSubscription(firebaseUser.uid, userData);
          setUser(mapUserDocumentToAuthUser(freshUserData));
        } catch (err) {
          // Firebase Auth already succeeded here — a Firestore failure
          // shouldn't sign the user back out or block them from the app.
          console.error('[AuthListener] Firestore sync failed', err);
          setFirestoreSyncError(
            'We could not sync your profile just now. Some features may be temporarily unavailable.',
          );
          setUser(createMinimalAuthUser(firebaseUser));
        }

        usePremiumStore.getState().load();
      } else {
        logout();
      }

      setInitialized(true);
    });

    return () => {
      unsubscribe();
      stopAdBlocker();
    };
  }, [setUser, setInitialized, setFirestoreSyncError, logout]);

  return <>{children}</>;
}

interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthListener>
          {children}
        </AuthListener>
      </ThemeProvider>
    </BrowserRouter>
  );
}


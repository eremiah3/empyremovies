import { db } from '@/shared/services/firebase';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import type { UserDocument } from '@/shared/types/common';

interface FirebaseAuthUserLike {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerData: Array<{ providerId: string }>;
}

const SYNC_TIMEOUT_MS = 15000;

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(label)), SYNC_TIMEOUT_MS),
    ),
  ]);
}

function detectProvider(firebaseUser: FirebaseAuthUserLike): 'email' | 'google' {
  return firebaseUser.providerData.some((p) => p.providerId === 'google.com') ? 'google' : 'email';
}

// Fields every user document must have. Used both to create a brand-new
// doc and to backfill anything missing from a partial one (e.g. one
// created by a racing merge-write that only set displayName).
function buildDefaults(firebaseUser: FirebaseAuthUserLike, overrides?: { displayName?: string }) {
  return {
    uid: firebaseUser.uid,
    email: firebaseUser.email ?? '',
    displayName: overrides?.displayName ?? firebaseUser.displayName ?? '',
    photoURL: firebaseUser.photoURL,
    username: null,
    phone: null,
    country: null,
    role: 'free' as const,
    subscriptionStatus: 'free' as const,
    subscriptionStartDate: null,
    subscriptionExpiryDate: null,
    paymentReference: null,
    paymentMethod: null,
    lastRenewalDate: null,
    blocked: false,
    blockedReason: null,
    emailVerified: firebaseUser.emailVerified,
    provider: detectProvider(firebaseUser),
  };
}

async function upsertUserDocument(
  firebaseUser: FirebaseAuthUserLike,
  overrides?: { displayName?: string },
): Promise<UserDocument> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const snapshot = await withTimeout(getDoc(userRef), 'Firestore profile read timed out');
  const defaults = buildDefaults(firebaseUser, overrides);

  if (!snapshot.exists()) {
    await withTimeout(
      setDoc(userRef, {
        ...defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      }),
      'Firestore profile create timed out',
    );
    const fresh = await withTimeout(getDoc(userRef), 'Firestore profile re-read timed out');
    return fresh.data() as UserDocument;
  }

  // Self-heals a partial document (e.g. one created by a racing
  // merge-write elsewhere that only set one field) by backfilling any
  // required field that's missing, without touching ones already set —
  // role/subscription state that's already correct is never overwritten.
  // `emailVerified` is deliberately excluded from this backfill-only loop:
  // unlike the other fields, it can legitimately change after the doc
  // already exists (the user clicks the verification link between logins),
  // so it's re-synced from the live Firebase Auth value on every login
  // instead of being frozen at whatever it was on doc creation.
  const existing = snapshot.data() as Partial<UserDocument>;
  const missingDefaults: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(defaults)) {
    if (key === 'emailVerified') continue;
    if (existing[key as keyof UserDocument] === undefined) {
      missingDefaults[key] = value;
    }
  }
  if (existing.createdAt === undefined) {
    missingDefaults.createdAt = serverTimestamp();
  }
  const emailVerifiedChanged = existing.emailVerified !== firebaseUser.emailVerified;

  await withTimeout(
    updateDoc(userRef, {
      ...missingDefaults,
      ...(emailVerifiedChanged ? { emailVerified: firebaseUser.emailVerified } : {}),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    }),
    'Firestore profile update timed out',
  );

  return {
    ...existing,
    ...missingDefaults,
    emailVerified: firebaseUser.emailVerified,
  } as UserDocument;
}

// Called after every successful Firebase Auth event (login, signup, app
// refresh with a persisted session) — creates the users/{uid} doc if it's
// missing (this was the bug: login never wrote one, only the old signup
// flow did, and only for email/password) or bumps updatedAt/lastLoginAt if
// it already exists. Retries once on a transient failure; logs and rethrows
// on a second failure so the caller can surface it — but Firebase Auth has
// already succeeded by the time this runs, so a caller must never use this
// failure to sign the user out or block navigation.
export async function syncUserProfile(
  firebaseUser: FirebaseAuthUserLike,
  overrides?: { displayName?: string },
): Promise<UserDocument> {
  try {
    return await upsertUserDocument(firebaseUser, overrides);
  } catch (firstError) {
    console.error('[userSyncService] Firestore sync failed, retrying once', firstError);
    try {
      return await upsertUserDocument(firebaseUser, overrides);
    } catch (secondError) {
      console.error('[userSyncService] Firestore sync failed after retry', secondError);
      throw secondError instanceof Error
        ? secondError
        : new Error('Failed to synchronize user profile with Firestore');
    }
  }
}

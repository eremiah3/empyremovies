import { db } from '@/shared/services/firebase';
import {
  doc,
  setDoc,
  updateDoc,
  getDocs,
  collection,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import type { Timestamp } from 'firebase/firestore';
import type { SubscriptionDocument, UserDocument, PlanId, PaymentMethod } from '@/shared/types/common';
import { SUBSCRIPTION_PLANS, DEFAULT_PLAN_ID } from '@/shared/constants/config';

const COLLECTION = 'subscriptions';

// Activates (or renews) a user's subscription. A renewal is just another
// call to this function — it always computes a fresh window from *now*,
// it never appends to whatever time was left on the old one.
export async function activateSubscription(params: {
  userId: string;
  provider: PaymentMethod;
  paymentReference: string;
  planId?: PlanId;
  flutterwaveTransactionId?: string;
  paymentRequestId?: string;
}): Promise<string> {
  const {
    userId,
    provider,
    paymentReference,
    planId = DEFAULT_PLAN_ID,
    flutterwaveTransactionId,
    paymentRequestId,
  } = params;
  const plan = SUBSCRIPTION_PLANS[planId];

  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + plan.durationDays);

  const docRef = doc(collection(db, COLLECTION));

  await setDoc(docRef, {
    id: docRef.id,
    userId,
    plan: plan.id,
    provider,
    status: 'active',
    startDate,
    endDate,
    amount: plan.priceNGN,
    currency: 'NGN',
    flutterwaveTransactionId: flutterwaveTransactionId ?? null,
    flutterwaveReference: provider === 'flutterwave' ? paymentReference : null,
    paymentRequestId: paymentRequestId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'users', userId), {
    role: 'premium',
    subscriptionStatus: 'active',
    subscriptionStartDate: startDate,
    subscriptionExpiryDate: endDate,
    paymentReference,
    paymentMethod: provider,
    lastRenewalDate: startDate,
    updatedAt: serverTimestamp(),
  });

  return docRef.id;
}

export async function getUserSubscriptions(userId: string): Promise<SubscriptionDocument[]> {
  const q = query(
    collection(db, COLLECTION),
    where('userId', '==', userId),
    orderBy('startDate', 'desc'),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as SubscriptionDocument));
}

export async function getActiveSubscription(userId: string): Promise<SubscriptionDocument | null> {
  const q = query(
    collection(db, COLLECTION),
    where('userId', '==', userId),
    where('status', '==', 'active'),
    orderBy('startDate', 'desc'),
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return null;
  return { id: snapshot.docs[0]!.id, ...snapshot.docs[0]!.data() } as SubscriptionDocument;
}

// Pure check — admins never expire, and a non-active subscription has
// nothing to expire.
export function isSubscriptionExpired(
  user: Pick<UserDocument, 'role' | 'subscriptionStatus' | 'subscriptionExpiryDate'>,
): boolean {
  if (user.role === 'admin') return false;
  if (user.subscriptionStatus !== 'active') return false;
  if (!user.subscriptionExpiryDate) return false;
  return user.subscriptionExpiryDate.toDate().getTime() < Date.now();
}

// Called on login, app refresh, and before watching premium content.
// If the subscription has lapsed, revokes premium access in Firestore
// (role -> free, status -> expired) and returns the corrected user doc.
// Watchlist/favorites/continue-watching/history are untouched — only
// premium access is revoked.
export async function checkAndExpireSubscription(
  userId: string,
  user: UserDocument,
): Promise<UserDocument> {
  if (!isSubscriptionExpired(user)) return user;

  await updateDoc(doc(db, 'users', userId), {
    role: 'free',
    subscriptionStatus: 'expired',
    updatedAt: serverTimestamp(),
  });

  return { ...user, role: 'free', subscriptionStatus: 'expired' };
}

export function getDaysRemaining(expiryDate: Timestamp | null): number {
  if (!expiryDate) return 0;
  const diffMs = expiryDate.toDate().getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

import { db } from '@/shared/services/firebase';
import {
  doc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import type { UserDocument, PaymentRequestDocument, SubscriptionDocument } from '@/shared/types/common';

const USERS_COLLECTION = 'users';
const PAYMENTS_COLLECTION = 'paymentRequests';
const SUBSCRIPTIONS_COLLECTION = 'subscriptions';

function mapUserDoc(d: { id: string; data(): Record<string, unknown> }): UserDocument {
  return { id: d.id, ...d.data() } as unknown as UserDocument;
}

function mapPaymentDoc(d: { id: string; data(): Record<string, unknown> }): PaymentRequestDocument {
  return { id: d.id, ...d.data() } as unknown as PaymentRequestDocument;
}

// ─── User Management ─────────────────────────────────────

export async function searchUsers(searchQuery: string): Promise<UserDocument[]> {
  const snapshot = await getDocs(collection(db, USERS_COLLECTION));
  const users = snapshot.docs.map(mapUserDoc);

  if (!searchQuery.trim()) return users;

  const q = searchQuery.toLowerCase();
  return users.filter(
    (u) =>
      u.displayName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q),
  );
}

export async function getAllUsers(): Promise<UserDocument[]> {
  const snapshot = await getDocs(
    query(collection(db, USERS_COLLECTION), orderBy('createdAt', 'desc')),
  );
  return snapshot.docs.map(mapUserDoc);
}

export async function getRecentUsers(count: number = 5): Promise<UserDocument[]> {
  const snapshot = await getDocs(
    query(collection(db, USERS_COLLECTION), orderBy('createdAt', 'desc'), limit(count)),
  );
  return snapshot.docs.map(mapUserDoc);
}

export async function getUserById(userId: string): Promise<UserDocument | null> {
  const snapshot = await getDoc(doc(db, USERS_COLLECTION, userId));
  if (!snapshot.exists()) return null;
  return { id: snapshot.id, ...snapshot.data() } as unknown as UserDocument;
}

export async function toggleBlockUser(userId: string, block: boolean, reason?: string): Promise<void> {
  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    blocked: block,
    blockedReason: block ? (reason ?? null) : null,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Permanently deletes a user (Firebase Auth + Prisma DB + Firestore).
 * Uses the Express backend admin API which cascades related records.
 */
export async function deleteUser(userId: string): Promise<void> {
  const authToken = await getAuthToken();
  const baseUrl = import.meta.env.VITE_API_BASE_URL || '';
  const response = await fetch(`${baseUrl}/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(err.error || `HTTP ${response.status}`);
  }

  // Also remove the Firestore user doc (admin bypasses rules via isAdmin())
  await deleteDoc(doc(db, USERS_COLLECTION, userId));
}

export async function updateUserRole(userId: string, role: 'free' | 'premium' | 'admin'): Promise<void> {
  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    role,
    updatedAt: serverTimestamp(),
  });
}

// Blunt reset used from the Users table — revokes premium access regardless
// of which subscription record (if any) currently backs it.
export async function resetUserSubscription(userId: string): Promise<void> {
  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    role: 'free',
    subscriptionStatus: 'expired',
    subscriptionStartDate: null,
    subscriptionExpiryDate: null,
    updatedAt: serverTimestamp(),
  });
}

// ─── Subscriptions ───────────────────────────────────────

export async function getAllSubscriptions(): Promise<SubscriptionDocument[]> {
  const snapshot = await getDocs(
    query(collection(db, SUBSCRIPTIONS_COLLECTION), orderBy('createdAt', 'desc')),
  );
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as SubscriptionDocument));
}

// Cancels a specific subscription record and revokes the user's premium
// access if that record was the one backing it.
// Uses the Express backend admin API to bypass Firestore rule limitations
// around resetting the user doc (isSelfExpiry() rejects extra keys).
export async function cancelSubscription(subscriptionId: string, userId: string): Promise<void> {
  // Cancel via Express backend admin API (Prisma/SQLite)
  const authToken = await getAuthToken();
  const baseUrl = import.meta.env.VITE_API_BASE_URL || '';
  const response = await fetch(`${baseUrl}/api/admin/subscriptions/${subscriptionId}/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(err.error || `HTTP ${response.status}`);
  }

  // Also update Firestore subscription doc so the frontend cache stays in sync
  await updateDoc(doc(db, SUBSCRIPTIONS_COLLECTION, subscriptionId), {
    status: 'cancelled',
    updatedAt: serverTimestamp(),
  });

  // Also update the Firestore user doc directly (admin bypasses rules via isAdmin())
  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    role: 'free',
    subscriptionStatus: 'expired',
    subscriptionStartDate: null,
    subscriptionExpiryDate: null,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Helper: retrieves a Firebase Auth ID token for the currently signed-in user.
 * This is used to authenticate requests to the Express backend API.
 */
async function getAuthToken(): Promise<string> {
  const { auth } = await import('@/shared/services/firebase');
  const user = auth.currentUser;
  if (!user) throw new Error('Not authenticated');
  return user.getIdToken();
}

// Pushes a subscription's end date forward (from "now" if it already lapsed,
// otherwise from whatever time is left) and re-activates the user's access.
export async function extendSubscription(
  subscriptionId: string,
  userId: string,
  days: number = 30,
): Promise<void> {
  const subRef = doc(db, SUBSCRIPTIONS_COLLECTION, subscriptionId);
  const subSnap = await getDoc(subRef);
  if (!subSnap.exists()) throw new Error('Subscription not found');

  const sub = subSnap.data() as SubscriptionDocument;
  const currentEnd = sub.endDate?.toDate();
  const base = currentEnd && currentEnd.getTime() > Date.now() ? currentEnd : new Date();
  const newEnd = new Date(base);
  newEnd.setDate(newEnd.getDate() + days);

  await updateDoc(subRef, {
    endDate: newEnd,
    status: 'active',
    updatedAt: serverTimestamp(),
  });

  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    role: 'premium',
    subscriptionStatus: 'active',
    subscriptionExpiryDate: newEnd,
    updatedAt: serverTimestamp(),
  });
}

// ─── Payment Requests ────────────────────────────────────

export async function getPendingPaymentRequests(): Promise<PaymentRequestDocument[]> {
  const q = query(
    collection(db, PAYMENTS_COLLECTION),
    where('status', '==', 'pending'),
    orderBy('createdAt', 'desc'),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(mapPaymentDoc);
}

export async function getAllPaymentRequests(): Promise<PaymentRequestDocument[]> {
  const q = query(
    collection(db, PAYMENTS_COLLECTION),
    orderBy('createdAt', 'desc'),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(mapPaymentDoc);
}

export async function getRecentPaymentRequests(count: number = 5): Promise<PaymentRequestDocument[]> {
  const q = query(
    collection(db, PAYMENTS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(count),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(mapPaymentDoc);
}

export async function approvePaymentRequest(
  requestId: string,
  adminId: string,
): Promise<void> {
  const requestRef = doc(db, PAYMENTS_COLLECTION, requestId);
  const requestSnap = await getDoc(requestRef);

  if (!requestSnap.exists()) throw new Error('Payment request not found');

  const request = requestSnap.data() as PaymentRequestDocument;

  // Update payment request
  await updateDoc(requestRef, {
    status: 'approved',
    adminId,
    approvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Activate the user's subscription
  const { activateSubscription } = await import('@/features/payments/services/subscriptionService');
  await activateSubscription({
    userId: request.userId,
    provider: 'bank_transfer',
    paymentReference: request.referenceCode,
    paymentRequestId: requestId,
  });
}

export async function rejectPaymentRequest(
  requestId: string,
  adminId: string,
  reason?: string,
): Promise<void> {
  const requestRef = doc(db, PAYMENTS_COLLECTION, requestId);

  await updateDoc(requestRef, {
    status: 'rejected',
    adminId,
    adminNotes: reason ?? null,
    rejectedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

// ─── Analytics ───────────────────────────────────────────

export async function getDashboardMetrics(): Promise<{
  totalUsers: number;
  premiumUsers: number;
  freeUsers: number;
  blockedUsers: number;
  pendingPayments: number;
  adminUsers: number;
}> {
  const snapshot = await getDocs(collection(db, USERS_COLLECTION));
  const users = snapshot.docs.map((d) => d.data() as UserDocument);

  const pendingSnapshot = await getDocs(
    query(
      collection(db, PAYMENTS_COLLECTION),
      where('status', '==', 'pending'),
    ),
  );

  return {
    totalUsers: users.length,
    premiumUsers: users.filter((u) => u.role === 'premium').length,
    freeUsers: users.filter((u) => u.role === 'free').length,
    blockedUsers: users.filter((u) => u.blocked).length,
    pendingPayments: pendingSnapshot.size,
    adminUsers: users.filter((u) => u.role === 'admin').length,
  };
}

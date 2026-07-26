import { db } from '@/shared/services/firebase';
import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import type { PaymentRequestDocument } from '@/shared/types/common';
import { PREMIUM_PRICE_NGN } from '@/shared/constants/api';

const COLLECTION = 'paymentRequests';

const BANK_DETAILS = {
  bankName: 'GTBank',
  accountName: 'ETMovies Premium',
  accountNumber: '0123456789',
};

export function getBankDetails() {
  return BANK_DETAILS;
}

export function generateReferenceCode(userId: string): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const userSuffix = userId.slice(-4).toUpperCase();
  return `ETM-BT-${timestamp}-${userSuffix}`;
}

export async function submitPaymentRequest(params: {
  userId: string;
  referenceCode: string;
  notes?: string;
}): Promise<string> {
  const { userId, referenceCode, notes } = params;

  const docRef = doc(collection(db, COLLECTION));

  await setDoc(docRef, {
    id: docRef.id,
    userId,
    status: 'pending',
    plan: 'premium',
    amount: PREMIUM_PRICE_NGN,
    currency: 'NGN',
    referenceCode,
    proofUrl: null,
    notes: notes ?? null,
    adminId: null,
    adminNotes: null,
    approvedAt: null,
    rejectedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return docRef.id;
}

export async function getPaymentRequests(userId: string): Promise<PaymentRequestDocument[]> {
  const q = query(
    collection(db, COLLECTION),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as PaymentRequestDocument));
}

export async function getPaymentRequestById(requestId: string): Promise<PaymentRequestDocument | null> {
  const snapshot = await getDoc(doc(db, COLLECTION, requestId));
  if (!snapshot.exists()) return null;
  return { id: snapshot.id, ...snapshot.data() } as PaymentRequestDocument;
}
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { flutterwaveSecretKey, verifyFlutterwaveTransaction } from './flutterwave';
import { SUBSCRIPTION_PLANS, DEFAULT_PLAN_ID, type PlanId } from './plans';

initializeApp();
const db = getFirestore();

interface ActivateSubscriptionRequest {
  transactionId: string;
  txRef: string;
  planId?: PlanId;
}

export const verifyAndActivateSubscription = onCall<ActivateSubscriptionRequest>(
  { secrets: [flutterwaveSecretKey] },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in to activate a subscription.');
    }

    const { transactionId, txRef, planId = DEFAULT_PLAN_ID } = request.data ?? {};
    if (!transactionId || !txRef) {
      throw new HttpsError('invalid-argument', 'Missing transactionId or txRef.');
    }

    const plan = SUBSCRIPTION_PLANS[planId];
    if (!plan) {
      throw new HttpsError('invalid-argument', `Unknown plan: ${planId}`);
    }

    const verification = await verifyFlutterwaveTransaction(transactionId);
    const txData = verification.data;

    if (
      verification.status !== 'success' ||
      !txData ||
      txData.status !== 'successful' ||
      txData.tx_ref !== txRef ||
      txData.currency !== 'NGN' ||
      txData.amount < plan.priceNGN
    ) {
      throw new HttpsError('failed-precondition', 'Payment could not be verified.');
    }

    const paymentRef = db.collection('processedPayments').doc(String(txData.id));
    const startDate = Timestamp.now();
    const endDate = Timestamp.fromMillis(
      startDate.toMillis() + plan.durationDays * 24 * 60 * 60 * 1000,
    );

    await db.runTransaction(async (tx) => {
      const existing = await tx.get(paymentRef);
      if (existing.exists) {
        throw new HttpsError('already-exists', 'This payment has already been processed.');
      }

      tx.set(paymentRef, {
        transactionId: txData.id,
        txRef: txData.tx_ref,
        userId: uid,
        processedAt: FieldValue.serverTimestamp(),
      });

      const subscriptionRef = db.collection('subscriptions').doc();
      tx.set(subscriptionRef, {
        id: subscriptionRef.id,
        userId: uid,
        plan: plan.id,
        provider: 'flutterwave',
        status: 'active',
        startDate,
        endDate,
        amount: plan.priceNGN,
        currency: 'NGN',
        flutterwaveTransactionId: String(txData.id),
        flutterwaveReference: txData.tx_ref,
        paymentRequestId: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(db.collection('users').doc(uid), {
        role: 'premium',
        subscriptionStatus: 'active',
        subscriptionStartDate: startDate,
        subscriptionExpiryDate: endDate,
        paymentReference: txData.tx_ref,
        paymentMethod: 'flutterwave',
        lastRenewalDate: startDate,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return {
      subscriptionStatus: 'active' as const,
      subscriptionExpiryDate: endDate.toMillis(),
    };
  },
);

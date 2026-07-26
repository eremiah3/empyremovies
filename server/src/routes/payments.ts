import { Router, Response } from 'express';
import prisma from '../prisma.js';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import {
  initializeCardPayment,
  verifyCardPayment,
  createVirtualAccount,
  verifyTransaction,
  isTransactionProcessed,
  getPlanConfig,
  DEFAULT_PLAN_ID,
  SUBSCRIPTION_PLANS,
  type PlanConfig,
} from '../services/flutterwave.js';
import { activateSubscription } from '../services/subscription.js';
import { generateTransactionReference, generateOrderReference } from '../services/transactionReference.js';
import { recordAuditLog, recordPaymentAudit } from '../services/audit.js';
import { createNotification, notifyPaymentSuccess, notifyPaymentFailed } from '../services/notification.js';
import { checkIdempotency, checkDuplicateTransaction } from '../utils/idempotency.js';
import {
  initializeCardPaymentSchema,
  verifyCardPaymentSchema,
  createVirtualAccountSchema,
  submitManualPaymentSchema,
  paymentStatusSchema,
} from '../validators/payment.js';

const router = Router();

// ─── Utility ─────────────────────────────────────────────

function getIP(req: AuthenticatedRequest): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim()
    ?? req.socket.remoteAddress
    ?? 'unknown';
}

function getUserAgent(req: AuthenticatedRequest): string {
  return (req.headers['user-agent'] as string) ?? 'unknown';
}

// ─── 1. Initialize Card Payment ──────────────────────────
// Backend generates tx_ref, creates pending transaction, returns checkout URL

router.post('/card/initialize', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = initializeCardPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation Error',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { planId, redirectUrl } = parsed.data;
    const plan = getPlanConfig(planId);
    if (!plan) {
      res.status(400).json({ error: `Unknown plan: ${planId}` });
      return;
    }

    const uid = req.user!.uid;
    const email = req.user!.email;

    // Get or create database user
    let dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
    if (!dbUser) {
      dbUser = await prisma.user.create({
        data: {
          firebaseUid: uid,
          email,
          displayName: req.user!.displayName ?? null,
        },
      });
    }

    // Generate secure transaction reference
    const txRef = generateTransactionReference(uid);

    // Create pending transaction in database
    const transaction = await prisma.transaction.create({
      data: {
        userId: dbUser.id,
        provider: 'flutterwave',
        paymentMethod: 'card',
        amount: plan.priceNGN,
        currency: 'NGN',
        planId: plan.id,
        txRef,
        status: 'pending',
      },
    });

    // Initialize payment with Flutterwave
    const flutterwaveResponse = await initializeCardPayment({
      email,
      amount: plan.priceNGN,
      txRef,
      name: req.user!.displayName,
    });

    // Record audit log
    await recordPaymentAudit('payment_initiated', {
      userId: dbUser.id,
      transactionId: transaction.id,
      txRef,
      ipAddress: getIP(req),
      userAgent: getUserAgent(req),
    });

    res.json({
      status: 'success',
      data: {
        transactionId: transaction.id,
        txRef,
        checkoutUrl: flutterwaveResponse.data?.link,
        amount: plan.priceNGN,
        currency: 'NGN',
        planId: plan.id,
      },
    });
  } catch (error) {
    console.error('[Card Initialize] Error:', error);
    res.status(500).json({
      error: 'Failed to initialize payment',
      message: (error as Error).message,
    });
  }
});

// ─── 2. Verify Card Payment ──────────────────────────────
// Only the backend calls Flutterwave's Verify API — never trust the client

router.post('/card/verify', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = verifyCardPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation Error',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { flutterwaveTransactionId, txRef } = parsed.data;
    const uid = req.user!.uid;
    const email = req.user!.email;

    const dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Find the pending transaction
    const transaction = await prisma.transaction.findUnique({
      where: { txRef },
    });

    if (!transaction) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }

    // Check not already processed (replay attack protection)
    if (transaction.status === 'verified') {
      res.status(409).json({
        error: 'Already Processed',
        message: 'This payment has already been verified.',
        data: { subscriptionStatus: 'active' },
      });
      return;
    }

    // Verify with Flutterwave API
    const verification = await verifyCardPayment(
      flutterwaveTransactionId,
      txRef,
      transaction.amount,
      transaction.currency,
      email,
    );

    if (!verification.valid) {
      // Update transaction status to failed
      await prisma.transaction.update({
        where: { id: transaction.id },
        data: { status: 'failed', verificationResult: JSON.stringify(verification) },
      });

      await recordPaymentAudit('payment_failed', {
        userId: dbUser.id,
        transactionId: transaction.id,
        txRef,
        flutterwaveId: flutterwaveTransactionId,
        result: verification.reason,
        ipAddress: getIP(req),
        userAgent: getUserAgent(req),
      });

      await notifyPaymentFailed(dbUser.id, verification.reason ?? 'Verification failed');

      res.status(400).json({
        error: 'Verification Failed',
        message: verification.reason,
      });
      return;
    }

    // Check for duplicate processing (another layer of protection)
    const duplicateCheck = await checkDuplicateTransaction(
      flutterwaveTransactionId,
      txRef,
    );
    if (duplicateCheck.isDuplicate) {
      await recordPaymentAudit('payment_replay_attempt', {
        userId: dbUser.id,
        transactionId: transaction.id,
        txRef,
        flutterwaveId: flutterwaveTransactionId,
        result: 'Duplicate transaction detected',
        ipAddress: getIP(req),
        userAgent: getUserAgent(req),
      });

      res.status(409).json({
        error: 'Duplicate Transaction',
        message: 'This transaction has already been processed.',
      });
      return;
    }

    // Update transaction as verified
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: {
        status: 'verified',
        flutterwaveId: flutterwaveTransactionId,
        flutterwaveRef: verification.verifiedData?.flw_ref,
        verifiedAmount: verification.verifiedData?.amount,
        verifiedCurrency: verification.verifiedData?.currency,
        verifiedCustomerEmail: verification.verifiedData?.customer.email,
        verificationResult: JSON.stringify(verification.verifiedData),
        verificationMethod: 'card_api',
        verifiedAt: new Date(),
      },
    });

    // Activate subscription
    const subscription = await activateSubscription({
      userId: dbUser.id,
      transactionId: transaction.id,
      planId: transaction.planId,
    });

    // Record audit log
    await recordPaymentAudit('payment_verified', {
      userId: dbUser.id,
      transactionId: transaction.id,
      txRef,
      flutterwaveId: flutterwaveTransactionId,
      result: 'Payment verified and subscription activated',
      ipAddress: getIP(req),
      userAgent: getUserAgent(req),
    });

    // Notify user
    await notifyPaymentSuccess(dbUser.id, transaction.amount, txRef);
    await createNotification({
      userId: dbUser.id,
      type: 'premium_activated',
      title: 'Premium Activated! 🎉',
      message: `Your ${transaction.planId} plan is now active. Enjoy unlimited premium content.`,
      link: '/premium',
    });

    res.json({
      status: 'success',
      data: {
        subscriptionId: subscription.id,
        subscriptionStatus: 'active',
        planId: transaction.planId,
        startAt: subscription.startAt,
        endAt: subscription.endAt,
      },
    });
  } catch (error) {
    console.error('[Card Verify] Error:', error);
    res.status(500).json({
      error: 'Failed to verify payment',
      message: (error as Error).message,
    });
  }
});

// ─── 3. Create Virtual Account ───────────────────────────
// For bank transfer (automatic via webhook)

router.post('/virtual-account', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = createVirtualAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation Error',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { planId, phone } = parsed.data;
    const plan = getPlanConfig(planId);
    if (!plan) {
      res.status(400).json({ error: `Unknown plan: ${planId}` });
      return;
    }

    const uid = req.user!.uid;
    const email = req.user!.email;

    let dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
    if (!dbUser) {
      dbUser = await prisma.user.create({
        data: {
          firebaseUid: uid,
          email,
          displayName: req.user!.displayName ?? null,
        },
      });
    }

    // Check if user already has an active virtual account
    const existingVA = await prisma.virtualAccount.findFirst({
      where: {
        userId: dbUser.id,
        status: { in: ['active', 'assigned'] },
      },
    });

    if (existingVA) {
      // Return existing virtual account
      res.json({
        status: 'success',
        data: {
          bankName: existingVA.bankName,
          accountNumber: existingVA.accountNumber,
          amount: existingVA.amount,
          orderRef: existingVA.orderRef,
          note: 'Use the existing virtual account for your transfer',
        },
      });
      return;
    }

    // Generate references
    const txRef = generateTransactionReference(uid);
    const orderRef = generateOrderReference(uid);

    // Create pending transaction
    const transaction = await prisma.transaction.create({
      data: {
        userId: dbUser.id,
        provider: 'flutterwave',
        paymentMethod: 'virtual_account',
        amount: plan.priceNGN,
        currency: 'NGN',
        planId: plan.id,
        txRef,
        status: 'pending',
      },
    });

    // Create virtual account with Flutterwave
    const flutterwaveResponse = await createVirtualAccount({
      email,
      amount: plan.priceNGN,
      txRef,
      orderRef,
      name: req.user!.displayName,
      phone,
    });

    const vaData = flutterwaveResponse.data;
    if (!vaData) {
      throw new Error('Failed to create virtual account');
    }

    // Store virtual account in database
    await prisma.virtualAccount.create({
      data: {
        userId: dbUser.id,
        orderRef: vaData.order_ref,
        flwRef: vaData.flw_ref,
        accountNumber: vaData.account_number,
        bankName: vaData.bank_name,
        amount: vaData.amount ?? plan.priceNGN,
        status: 'active',
        flutterwaveResponse: JSON.stringify(vaData),
      },
    });

    // Record audit log
    await recordPaymentAudit('payment_initiated', {
      userId: dbUser.id,
      transactionId: transaction.id,
      txRef,
      ipAddress: getIP(req),
      userAgent: getUserAgent(req),
    });

    res.json({
      status: 'success',
      data: {
        bankName: vaData.bank_name,
        accountNumber: vaData.account_number,
        amount: plan.priceNGN,
        currency: 'NGN',
        txRef,
        orderRef: vaData.order_ref,
        planId: plan.id,
        note: 'Transfer the exact amount to this account. Your premium will be activated automatically once we confirm the payment.',
      },
    });
  } catch (error) {
    console.error('[Virtual Account] Error:', error);
    res.status(500).json({
      error: 'Failed to create virtual account',
      message: (error as Error).message,
    });
  }
});

// ─── 4. Submit Manual Bank Transfer ───────────────────────
// Receipt upload, admin will review

router.post('/manual', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = submitManualPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation Error',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { planId, receiptUrl, notes } = parsed.data;
    const plan = getPlanConfig(planId);
    if (!plan) {
      res.status(400).json({ error: `Unknown plan: ${planId}` });
      return;
    }

    const uid = req.user!.uid;
    const email = req.user!.email;

    let dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
    if (!dbUser) {
      dbUser = await prisma.user.create({
        data: {
          firebaseUid: uid,
          email,
          displayName: req.user!.displayName ?? null,
        },
      });
    }

    const txRef = generateTransactionReference(uid);

    // Create pending transaction (manual review)
    const transaction = await prisma.transaction.create({
      data: {
        userId: dbUser.id,
        provider: 'bank_transfer',
        paymentMethod: 'manual',
        amount: plan.priceNGN,
        currency: 'NGN',
        planId: plan.id,
        txRef,
        status: 'pending',
        receiptUrl: receiptUrl ?? null,
        notes: notes ?? null,
      },
    });

    // Create payment request record
    await prisma.paymentRequest.create({
      data: {
        userId: dbUser.id,
        amount: plan.priceNGN,
        currency: 'NGN',
        planId: plan.id,
        referenceCode: txRef,
        receiptUrl: receiptUrl ?? null,
        notes: notes ?? null,
        status: 'pending',
      },
    });

    await recordPaymentAudit('payment_initiated', {
      userId: dbUser.id,
      transactionId: transaction.id,
      txRef,
      ipAddress: getIP(req),
      userAgent: getUserAgent(req),
    });

    res.json({
      status: 'success',
      data: {
        transactionId: transaction.id,
        txRef,
        amount: plan.priceNGN,
        currency: 'NGN',
        planId: plan.id,
        status: 'pending',
        message: 'Your payment request has been submitted. An admin will review it shortly.',
      },
    });
  } catch (error) {
    console.error('[Manual Payment] Error:', error);
    res.status(500).json({
      error: 'Failed to submit payment request',
      message: (error as Error).message,
    });
  }
});

// ─── 5. Check Payment Status ─────────────────────────────
// The "I Have Paid" button calls this — it NEVER activates premium

router.post('/status', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = paymentStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation Error',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { txRef } = parsed.data;
    const uid = req.user!.uid;

    const dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const transaction = await prisma.transaction.findUnique({
      where: { txRef },
      include: { subscriptions: true },
    });

    if (!transaction) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }

    // Verify ownership
    if (transaction.userId !== dbUser.id) {
      res.status(403).json({ error: 'Transaction does not belong to this user' });
      return;
    }

    // For virtual account payments, check Flutterwave for updates
    if (transaction.paymentMethod === 'virtual_account' && transaction.status === 'pending') {
      // The webhook handles activation — check if it's been processed
      // by re-checking the database
      const freshTx = await prisma.transaction.findUnique({
        where: { id: transaction.id },
        include: { subscriptions: true },
      });

      if (freshTx?.status === 'verified') {
        res.json({
          status: 'success',
          data: {
            paymentStatus: freshTx.status,
            subscription: freshTx.subscriptions[0]
              ? {
                  id: freshTx.subscriptions[0].id,
                  status: freshTx.subscriptions[0].status,
                  endAt: freshTx.subscriptions[0].endAt,
                }
              : null,
          },
        });
        return;
      }
    }

    // For manual payments, return the review status
    const paymentRequest = transaction.paymentMethod === 'manual'
      ? await prisma.paymentRequest.findFirst({
          where: { referenceCode: txRef },
        })
      : null;

    res.json({
      status: 'success',
      data: {
        paymentStatus: transaction.status,
        paymentMethod: transaction.paymentMethod,
        amount: transaction.amount,
        currency: transaction.currency,
        planId: transaction.planId,
        txRef: transaction.txRef,
        adminReviewStatus: paymentRequest?.status ?? null,
        subscriptions: transaction.subscriptions.map((s: { id: string; status: string; startAt: Date; endAt: Date }) => ({
          id: s.id,
          status: s.status,
          startAt: s.startAt,
          endAt: s.endAt,
        })),
      },
    });
  } catch (error) {
    console.error('[Payment Status] Error:', error);
    res.status(500).json({
      error: 'Failed to check payment status',
      message: (error as Error).message,
    });
  }
});

// ─── 6. Get Plans ────────────────────────────────────────

router.get('/plans', (_req: AuthenticatedRequest, res: Response) => {
  const plans = Object.entries(SUBSCRIPTION_PLANS).map(([id, config]: [string, PlanConfig]) => ({
    id,
    label: config.id.charAt(0).toUpperCase() + config.id.slice(1),
    durationDays: config.durationDays,
    priceNGN: config.priceNGN,
    priceUSD: config.id === 'monthly' ? 5 : config.id === 'quarterly' ? 12 : config.id === 'yearly' ? 40 : 10,
  }));

  res.json({
    status: 'success',
    data: plans,
  });
});

export default router;

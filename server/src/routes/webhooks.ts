import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { verifyWebhookSignature } from '../utils/webhook-signature.js';
import { verifyTransaction, getPlanConfig } from '../services/flutterwave.js';
import { activateSubscription } from '../services/subscription.js';
import { recordAuditLog } from '../services/audit.js';
import { createNotification } from '../services/notification.js';
import { checkDuplicateWebhook } from '../utils/idempotency.js';

const router = Router();

// ─── Webhook Endpoint ────────────────────────────────────
// Flutterwave sends webhooks here for:
// 1. Virtual account payments (bank transfer completed)
// 2. Card payment confirmations (redundant with polling, but useful)
// 3. Chargeback / refund notifications

router.post('/flutterwave', async (req: Request, res: Response) => {
  try {
    const rawBody = JSON.stringify(req.body);
    const signature = req.headers['verif-hash'] as string;
    const eventId = req.body?.data?.id
      ? String(req.body.data.id)
      : req.body?.data?.flw_ref
        ? String(req.body.data.flw_ref)
        : `${Date.now()}-${Math.random()}`;

    // ─── 1. Verify Webhook Signature ─────────────────
    const isValid = verifyWebhookSignature(rawBody, signature);

    if (!isValid) {
      await recordAuditLog({
        eventType: 'invalid_webhook_signature',
        details: {
          eventId,
          headers: {
            'verif-hash': signature?.substring(0, 10) + '...',
            'content-type': req.headers['content-type'],
          },
          ipAddress: req.ip,
        },
        ipAddress: req.ip,
        severity: 'warning',
      });

      // Always respond 200 to Flutterwave to prevent retries,
      // but log the failure for investigation
      res.status(200).json({ status: 'ignored', reason: 'Invalid signature' });
      return;
    }

    // ─── 2. Check for Duplicate Webhook ────────────
    const isDuplicate = await checkDuplicateWebhook(eventId);
    if (isDuplicate) {
      res.status(200).json({ status: 'duplicate', message: 'Already processed' });
      return;
    }

    // Store webhook event (deduplication)
    await prisma.webhookEvent.create({
      data: {
        eventId,
        eventType: req.body.event ?? 'unknown',
        status: 'processing',
        signatureValid: true,
        rawBody,
        ipAddress: req.ip,
      },
    });

    const event = req.body.event;
    const data = req.body.data;

    // ─── 3. Process Based on Event Type ──────────────
    if (event === 'chargeback.completed' || event === 'chargeback.updated') {
      // Handle chargeback — mark transaction as disputed
      await handleChargeback(data, req);
      res.status(200).json({ status: 'processed', event: 'chargeback' });
      return;
    }

    if (event === 'transfer.completed' || event === 'payment.completed') {
      // Handle virtual account payment or card payment confirmation
      await handlePaymentCompleted(data, req);
      res.status(200).json({ status: 'processed', event: 'payment' });
      return;
    }

    if (event === 'refund.completed' || event === 'refund.updated') {
      await handleRefund(data, req);
      res.status(200).json({ status: 'processed', event: 'refund' });
      return;
    }

    // Unknown event type — still acknowledge
    res.status(200).json({ status: 'received', event: event ?? 'unknown' });
  } catch (error) {
    console.error('[Webhook] Error:', error);
    // Always return 200 to Flutterwave
    res.status(200).json({ status: 'error', message: 'Internal processing error' });
  }
});

// ─── Event Handlers ─────────────────────────────────────

async function handlePaymentCompleted(data: any, req: Request) {
  if (!data) return;

  const txRef = data.tx_ref;
  const flutterwaveId = data.id ? String(data.id) : null;
  const flwRef = data.flw_ref;

  if (!txRef && !flutterwaveId) {
    await recordAuditLog({
      eventType: 'webhook_failed',
      details: { data: JSON.stringify(data), reason: 'Missing tx_ref and id' },
      ipAddress: req.ip,
      severity: 'warning',
    });
    return;
  }

  // Find the transaction by tx_ref or flutterwave ID
  let transaction;
  if (txRef) {
    transaction = await prisma.transaction.findUnique({ where: { txRef } });
  }
  if (!transaction && flutterwaveId) {
    transaction = await prisma.transaction.findFirst({
      where: { flutterwaveId },
    });
  }

  if (!transaction) {
    await recordAuditLog({
      eventType: 'webhook_failed',
      details: {
        txRef,
        flutterwaveId,
        reason: 'Transaction not found in database',
        data: JSON.stringify(data),
      },
      ipAddress: req.ip,
      severity: 'warning',
    });
    return;
  }

  // Already processed
  if (transaction.status === 'verified') {
    await recordAuditLog({
      eventType: 'webhook_verified',
      details: { txRef, flutterwaveId, reason: 'Already processed' },
      ipAddress: req.ip,
      severity: 'info',
    });
    return;
  }

  // Verify with Flutterwave API
  if (flutterwaveId) {
    try {
      const verification = await verifyTransaction(flutterwaveId);
      const vData = verification.data;

      if (!vData || vData.status !== 'successful') {
        await recordAuditLog({
          eventType: 'webhook_failed',
          details: {
            txRef,
            flutterwaveId,
            flwRef,
            flutterwaveStatus: vData?.status,
            reason: 'Flutterwave verification failed',
          },
          ipAddress: req.ip,
          severity: 'warning',
        });
        return;
      }

      // Verify amount matches
      if (Math.abs(vData.amount - transaction.amount) > 0.01) {
        await recordAuditLog({
          eventType: 'webhook_failed',
          details: {
            txRef,
            flutterwaveId,
            expectedAmount: transaction.amount,
            receivedAmount: vData.amount,
            reason: 'Amount mismatch',
          },
          ipAddress: req.ip,
          severity: 'error',
        });
        return;
      }

      // Update transaction
      await prisma.transaction.update({
        where: { id: transaction.id },
        data: {
          status: 'verified',
          flutterwaveId,
          flutterwaveRef: vData.flw_ref,
          verifiedAmount: vData.amount,
          verifiedCurrency: vData.currency,
          verifiedCustomerEmail: vData.customer?.email,
          verificationResult: JSON.stringify(vData),
          verificationMethod: 'webhook',
          verifiedAt: new Date(),
        },
      });

      // Activate subscription
      const subscription = await activateSubscription({
        userId: transaction.userId,
        transactionId: transaction.id,
        planId: transaction.planId,
      });

      // Update webhook event status
      await prisma.webhookEvent.updateMany({
        where: { eventId: String(flutterwaveId) },
        data: { status: 'processed', processingResult: 'Subscription activated' },
      });

      // Notify user
      await createNotification({
        userId: transaction.userId,
        type: 'premium_activated',
        title: 'Payment Received! Premium Activated 🎉',
        message: `Your bank transfer of ₦${transaction.amount.toLocaleString()} was confirmed. Your ${transaction.planId} plan is now active.`,
        link: '/dashboard',
      });

      await recordAuditLog({
        eventType: 'webhook_verified',
        details: {
          txRef,
          flutterwaveId,
          flwRef,
          subscriptionId: subscription.id,
          amount: transaction.amount,
          planId: transaction.planId,
        },
        ipAddress: req.ip,
        severity: 'info',
      });
    } catch (error) {
      await recordAuditLog({
        eventType: 'webhook_failed',
        details: {
          txRef,
          flutterwaveId,
          error: (error as Error).message,
          reason: 'API verification error',
        },
        ipAddress: req.ip,
        severity: 'error',
      });
    }
  } else {
    // No Flutterwave ID — mark for review
    await recordAuditLog({
      eventType: 'webhook_failed',
      details: { txRef, reason: 'No Flutterwave transaction ID in webhook' },
      ipAddress: req.ip,
      severity: 'warning',
    });
  }
}

async function handleRefund(data: any, req: Request) {
  if (!data) return;

  const flutterwaveId = String(data.id);
  const transaction = await prisma.transaction.findFirst({
    where: { flutterwaveId },
    include: { subscriptions: true },
  });

  if (!transaction) {
    await recordAuditLog({
      eventType: 'webhook_failed',
      details: { flutterwaveId, reason: 'Transaction not found for refund' },
      ipAddress: req.ip,
      severity: 'warning',
    });
    return;
  }

  // Mark as refunded
  await prisma.transaction.update({
    where: { id: transaction.id },
    data: { status: 'refunded' },
  });

  // Cancel related subscriptions
  for (const sub of transaction.subscriptions) {
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { status: 'expired' },
    });
  }

  // Revoke premium
  await prisma.user.update({
    where: { id: transaction.userId },
    data: {
      role: 'free',
      subscriptionStatus: 'expired',
      currentPlanId: null,
      subscriptionStartAt: null,
      subscriptionEndAt: null,
    },
  });

  await recordAuditLog({
    eventType: 'refund_detected',
    details: {
      flutterwaveId,
      transactionId: transaction.id,
      amount: transaction.amount,
      planId: transaction.planId,
    },
    ipAddress: req.ip,
    severity: 'warning',
  });

  // Notify user
  await createNotification({
    userId: transaction.userId,
    type: 'payment_failed',
    title: 'Payment Refunded',
    message: `Your payment of ₦${transaction.amount.toLocaleString()} has been refunded. Your premium access has been revoked.`,
    link: '/dashboard',
  });
}

async function handleChargeback(data: any, req: Request) {
  if (!data) return;

  const flutterwaveId = String(data.id);
  const transaction = await prisma.transaction.findFirst({
    where: { flutterwaveId },
    include: { subscriptions: true },
  });

  if (!transaction) return;

  // Mark as disputed
  await prisma.transaction.update({
    where: { id: transaction.id },
    data: { status: 'disputed' },
  });

  // Suspend subscription
  for (const sub of transaction.subscriptions) {
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { status: 'suspended' },
    });
  }

  await prisma.user.update({
    where: { id: transaction.userId },
    data: { role: 'free', subscriptionStatus: 'expired' },
  });

  await recordAuditLog({
    eventType: 'fraud_flagged',
    details: {
      flutterwaveId,
      transactionId: transaction.id,
      chargebackData: JSON.stringify(data),
    },
    ipAddress: req.ip,
    severity: 'critical',
  });

  // Notify user
  await createNotification({
    userId: transaction.userId,
    type: 'system',
    title: 'Payment Dispute Filed',
    message: 'A dispute has been filed against your payment. Your premium access has been suspended pending resolution.',
    link: '/dashboard',
  });
}

export default router;

import prisma from '../prisma.js';

/**
 * Idempotency ensures that a transaction can only be processed once,
 * even if the same request is sent multiple times (double-click,
 * network retry, duplicate webhook delivery, etc.).
 *
 * Each transaction is assigned a unique idempotency key at creation.
 * When processing, we check if a transaction with that key already exists
 * and has been processed — if so, we return the existing result instead
 * of processing again.
 */

export interface IdempotencyResult {
  alreadyProcessed: boolean;
  existingTransaction?: any;
}

/**
 * Check if a transaction has already been processed by its idempotency key.
 * If it has, return the existing data so we can short-circuit processing.
 */
export async function checkIdempotency(
  key: string,
): Promise<IdempotencyResult> {
  if (!key) {
    return { alreadyProcessed: false };
  }

  const existingTx = await prisma.transaction.findUnique({
    where: { idempotencyKey: key },
    include: { subscriptions: true },
  });

  if (existingTx) {
    return {
      alreadyProcessed: true,
      existingTransaction: existingTx,
    };
  }

  return { alreadyProcessed: false };
}

/**
 * Check for duplicate transactions by Flutterwave ID or tx_ref.
 * This provides an additional layer of protection beyond idempotency keys.
 */
export async function checkDuplicateTransaction(
  flutterwaveId?: string,
  txRef?: string,
): Promise<{ isDuplicate: boolean; existingTransaction?: any }> {
  if (!flutterwaveId && !txRef) {
    return { isDuplicate: false };
  }

  const where: any[] = [];
  if (flutterwaveId) {
    where.push({ flutterwaveId });
  }
  if (txRef) {
    where.push({ txRef });
  }

  const existing = await prisma.transaction.findFirst({
    where: {
      OR: where,
      status: { in: ['verified', 'pending'] },
    },
    include: { subscriptions: true },
  });

  if (existing) {
    return {
      isDuplicate: true,
      existingTransaction: existing,
    };
  }

  return { isDuplicate: false };
}

/**
 * Check for duplicate webhook events.
 * Flutterwave may deliver the same webhook event multiple times.
 */
export async function checkDuplicateWebhook(
  eventId: string,
): Promise<boolean> {
  const existing = await prisma.webhookEvent.findUnique({
    where: { eventId },
  });

  return !!existing && existing.status === 'processed';
}

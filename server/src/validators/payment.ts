import { z } from 'zod';
import { SUBSCRIPTION_PLANS } from '../services/flutterwave.js';

// ─── Plan ID validation ──────────────────────────────────

const planIds = Object.keys(SUBSCRIPTION_PLANS) as [string, ...string[]];

export const planIdSchema = z.string().refine(
  (val) => planIds.includes(val),
  { message: `Invalid plan. Must be one of: ${planIds.join(', ')}` },
);

// ─── Card Payment ────────────────────────────────────────

export const initializeCardPaymentSchema = z.object({
  planId: planIdSchema,
  redirectUrl: z.string().url().optional(),
});

export const verifyCardPaymentSchema = z.object({
  flutterwaveTransactionId: z.string().min(1, 'Transaction ID is required'),
  txRef: z.string().min(1, 'Transaction reference is required'),
});

// ─── Virtual Account ─────────────────────────────────────

export const createVirtualAccountSchema = z.object({
  planId: planIdSchema,
  phone: z.string().optional(),
});

// ─── Manual Bank Transfer ────────────────────────────────

export const submitManualPaymentSchema = z.object({
  planId: planIdSchema,
  receiptUrl: z.string().url('Please provide a valid receipt URL').optional(),
  notes: z.string().max(500, 'Notes must be under 500 characters').optional(),
});

// ─── Payment Status Check ────────────────────────────────

export const paymentStatusSchema = z.object({
  txRef: z.string().min(1, 'Transaction reference is required'),
});

// ─── Webhook ─────────────────────────────────────────────

export const flutterwaveWebhookSchema = z.object({
  event: z.string(),
  eventType: z.string().optional(),
  data: z.object({
    id: z.number(),
    tx_ref: z.string().optional(),
    flw_ref: z.string().optional(),
    status: z.string().optional(),
    amount: z.number().optional(),
    currency: z.string().optional(),
    customer: z.object({
      email: z.string().email().optional(),
      phone_number: z.string().optional(),
      name: z.string().optional(),
    }).optional(),
  }),
});

// ─── Idempotency ─────────────────────────────────────────

export const idempotencyHeaderSchema = z.string()
  .min(1, 'Idempotency key is required')
  .max(128, 'Idempotency key too long');

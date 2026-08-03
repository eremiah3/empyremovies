import { z } from 'zod';

// ─── Approve / Reject Manual Payment ─────────────────────

export const approvePaymentSchema = z.object({
  transactionId: z.string().min(1, 'Transaction ID is required'),
  notes: z.string().max(500).optional(),
});

export const rejectPaymentSchema = z.object({
  transactionId: z.string().min(1, 'Transaction ID is required'),
  reason: z.string().min(1, 'Rejection reason is required').max(500),
});

// ─── Subscription Management ─────────────────────────────

export const cancelSubscriptionSchema = z.object({
  subscriptionId: z.string().min(1, 'Subscription ID is required'),
});

export const suspendSubscriptionSchema = z.object({
  subscriptionId: z.string().min(1, 'Subscription ID is required'),
  reason: z.string().max(500).optional(),
});

export const extendSubscriptionSchema = z.object({
  subscriptionId: z.string().min(1, 'Subscription ID is required'),
  days: z.number().int().positive('Days must be positive'),
});

// ─── User Management ─────────────────────────────────────

export const updateUserRoleSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
  role: z.enum(['free', 'premium', 'admin']),
});

export const blockUserSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
  reason: z.string().max(500).optional(),
});

export const unblockUserSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
});

export const deleteUserSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
});

// ─── Queries ─────────────────────────────────────────────

export const auditLogQuerySchema = z.object({
  userId: z.string().optional(),
  transactionId: z.string().optional(),
  eventType: z.string().optional(),
  severity: z.string().optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

export const paymentsQuerySchema = z.object({
  status: z.enum(['pending', 'verified', 'failed', 'refunded', 'all']).default('all'),
  method: z.enum(['card', 'virtual_account', 'manual', 'all']).default('all'),
  limit: z.coerce.number().int().positive().max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  search: z.string().optional(),
});

export const subscriptionsQuerySchema = z.object({
  status: z.enum(['active', 'expired', 'cancelled', 'suspended', 'all']).default('all'),
  limit: z.coerce.number().int().positive().max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  search: z.string().optional(),
});

import prisma from '../prisma.js';

// ─── Types ───────────────────────────────────────────────

export type AuditEventType =
  | 'payment_initiated'
  | 'payment_verified'
  | 'payment_failed'
  | 'webhook_received'
  | 'webhook_verified'
  | 'webhook_failed'
  | 'admin_approved'
  | 'admin_rejected'
  | 'subscription_activated'
  | 'subscription_expired'
  | 'subscription_cancelled'
  | 'subscription_suspended'
  | 'refund_detected'
  | 'fraud_flagged'
  | 'payment_replay_attempt'
  | 'invalid_webhook_signature'
  | 'transaction_verified'
  | 'user_soft_deleted'
  | 'user_hard_deleted';

export type AuditSeverity = 'info' | 'warning' | 'error' | 'critical';

export interface AuditLogParams {
  userId?: string | null;
  transactionId?: string | null;
  eventType: AuditEventType;
  details?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  severity?: AuditSeverity;
}

// ─── Audit Service ───────────────────────────────────────

/**
 * Record an immutable audit log entry.
 * These logs are NEVER deleted — they serve as a permanent record
 * for fraud investigation, compliance, and debugging.
 */
export async function recordAuditLog(params: AuditLogParams): Promise<void> {
  const {
    userId,
    transactionId,
    eventType,
    details,
    ipAddress,
    userAgent,
    severity = 'info',
  } = params;

  try {
    await prisma.auditLog.create({
      data: {
        userId: userId ?? null,
        transactionId: transactionId ?? null,
        eventType,
        details: details ? JSON.stringify(details) : null,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ?? null,
        severity,
      },
    });
  } catch (error) {
    // Audit logging must never throw — it's a non-critical background operation
    console.error('[Audit] Failed to write audit log:', error);
  }
}

/**
 * Get audit logs with pagination and filters.
 */
export async function getAuditLogs(params: {
  userId?: string;
  transactionId?: string;
  eventType?: string;
  severity?: string;
  limit?: number;
  offset?: number;
  startDate?: Date;
  endDate?: Date;
}) {
  const where: any = {};

  if (params.userId) where.userId = params.userId;
  if (params.transactionId) where.transactionId = params.transactionId;
  if (params.eventType) where.eventType = params.eventType;
  if (params.severity) where.severity = params.severity;
  if (params.startDate || params.endDate) {
    where.createdAt = {};
    if (params.startDate) where.createdAt.gte = params.startDate;
    if (params.endDate) where.createdAt.lte = params.endDate;
  }

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: params.limit ?? 50,
      skip: params.offset ?? 0,
      include: {
        user: { select: { email: true, displayName: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { logs, total };
}

/**
 * Record a payment-related audit event (convenience wrapper).
 */
export async function recordPaymentAudit(
  eventType: AuditEventType,
  params: {
    userId?: string;
    transactionId?: string;
    txRef?: string;
    flutterwaveId?: string;
    result?: string;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const severity: AuditSeverity =
    eventType.includes('failed') || eventType.includes('replay') || eventType.includes('invalid')
      ? 'warning'
      : eventType.includes('fraud')
        ? 'critical'
        : 'info';

  await recordAuditLog({
    userId: params.userId,
    transactionId: params.transactionId,
    eventType,
    details: {
      txRef: params.txRef,
      flutterwaveId: params.flutterwaveId,
      result: params.result,
      timestamp: new Date().toISOString(),
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    severity,
  });
}

/**
 * Get fraud/suspicious activity reports.
 */
export async function getFraudReports(limit = 50) {
  return prisma.auditLog.findMany({
    where: {
      OR: [
        { severity: 'critical' },
        { eventType: { in: ['fraud_flagged', 'payment_replay_attempt', 'invalid_webhook_signature'] } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      user: { select: { email: true, displayName: true } },
      transaction: true,
    },
  });
}
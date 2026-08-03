import { Router, Response } from 'express';
import prisma from '../prisma.js';
import { authenticate, getFirebaseApp, type AuthenticatedRequest } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import {
  activateSubscription,
  cancelSubscription,
  suspendSubscription,
  extendSubscription,
  getAllSubscriptions,
  getAllActiveSubscriptions,
} from '../services/subscription.js';
import { getAuditLogs, getFraudReports, recordAuditLog, recordPaymentAudit } from '../services/audit.js';
import { createNotification, notifyAdminAction } from '../services/notification.js';
import {
  approvePaymentSchema,
  rejectPaymentSchema,
  cancelSubscriptionSchema,
  suspendSubscriptionSchema,
  extendSubscriptionSchema,
  updateUserRoleSchema,
  blockUserSchema,
  unblockUserSchema,
  deleteUserSchema,
  auditLogQuerySchema,
  paymentsQuerySchema,
  subscriptionsQuerySchema,
} from '../validators/admin.js';

const router = Router();

// All admin routes require authentication + admin role
router.use(authenticate, requireAdmin);

// ─── Dashboard Metrics ──────────────────────────────────

router.get('/dashboard', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [
      totalUsers,
      premiumUsers,
      pendingTransactions,
      verifiedTransactions,
      totalRevenue,
      activeSubscriptions,
      pendingManualPayments,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'premium' } }),
      prisma.transaction.count({ where: { status: 'pending' } }),
      prisma.transaction.count({ where: { status: 'verified' } }),
      prisma.transaction.aggregate({
        where: { status: 'verified' },
        _sum: { amount: true },
      }),
      prisma.subscription.count({
        where: { status: 'active', endAt: { gte: new Date() } },
      }),
      prisma.paymentRequest.count({ where: { status: 'pending' } }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { user: { select: { email: true } } },
      }),
    ]);

    res.json({
      totalUsers,
      premiumUsers,
      freeUsers: totalUsers - premiumUsers,
      pendingTransactions,
      verifiedTransactions,
      totalRevenue: totalRevenue._sum.amount ?? 0,
      activeSubscriptions,
      pendingManualPayments,
      recentActivity: recentAuditLogs,
    });
  } catch (error) {
    console.error('[Admin Dashboard] Error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard metrics' });
  }
});

// ─── Users ──────────────────────────────────────────────

router.get('/users', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const search = (req.query.search as string)?.toLowerCase();
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const offset = Number(req.query.offset) || 0;

    const where: any = {};
    if (search) {
      where.OR = [
        { email: { contains: search } },
        { displayName: { contains: search } },
      ];
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        select: {
          id: true,
          firebaseUid: true,
          email: true,
          displayName: true,
          role: true,
          subscriptionStatus: true,
          currentPlanId: true,
          blocked: true,
          blockedReason: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);

    res.json({ users, total, limit, offset });
  } catch (error) {
    console.error('[Admin Users] Error:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

router.patch('/users/:firebaseUid/role', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = updateUserRoleSchema.safeParse({ ...req.body, userId: req.params.firebaseUid });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { userId, role } = parsed.data;
    await prisma.user.update({
      where: { firebaseUid: userId },
      data: { role },
    });

    await recordAuditLog({
      userId: (await prisma.user.findUnique({ where: { firebaseUid: userId } }))?.id,
      eventType: 'admin_approved',
      details: { action: 'update_role', newRole: role, adminId: req.user!.uid },
      ipAddress: req.ip,
      severity: 'info',
    });

    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

router.patch('/users/:firebaseUid/block', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = blockUserSchema.safeParse({ ...req.body, userId: req.params.firebaseUid });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { userId, reason } = parsed.data;
    const dbUser = await prisma.user.update({
      where: { firebaseUid: userId },
      data: { blocked: true, blockedReason: reason ?? null },
    });

    await notifyAdminAction(dbUser.id, 'blocked', reason);
    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to block user' });
  }
});

router.patch('/users/:firebaseUid/unblock', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = unblockUserSchema.safeParse({ userId: req.params.firebaseUid });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { userId } = parsed.data;
    const dbUser = await prisma.user.update({
      where: { firebaseUid: userId },
      data: { blocked: false, blockedReason: null },
    });

    await notifyAdminAction(dbUser.id, 'unblocked');
    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to unblock user' });
  }
});

router.delete('/users/:firebaseUid', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = deleteUserSchema.safeParse({ userId: req.params.firebaseUid });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { userId } = parsed.data;

    // Prevent admins from deleting themselves
    if (req.user!.uid === userId) {
      res.status(400).json({ error: 'You cannot delete your own account' });
      return;
    }

    const dbUser = await prisma.user.findUnique({ where: { firebaseUid: userId } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // 1. Delete from Firebase Auth (revokes sign-in immediately)
    const app = getFirebaseApp();
    let firebaseDeleted = false;
    try {
      await app.auth().deleteUser(userId);
      firebaseDeleted = true;
    } catch (authErr: unknown) {
      const msg = authErr instanceof Error ? authErr.message : 'Unknown Firebase Auth error';
      console.error('[Admin Delete] Firebase Auth delete error:', msg);
      // If the user doesn't exist in Firebase Auth, continue with DB cleanup
    }

    // 2. Delete related records in a transaction (hard delete).
    //    Transaction.userId is required (FK to User), so transactions must
    //    be removed alongside the user to satisfy the relation constraint.
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId: dbUser.id } }),
      prisma.paymentRequest.deleteMany({ where: { userId: dbUser.id } }),
      prisma.virtualAccount.deleteMany({ where: { userId: dbUser.id } }),
      prisma.subscription.deleteMany({ where: { userId: dbUser.id } }),
      prisma.auditLog.updateMany({ where: { userId: dbUser.id }, data: { userId: null } }),
      prisma.transaction.deleteMany({ where: { userId: dbUser.id } }),
      prisma.user.delete({ where: { id: dbUser.id } }),
    ]);

    // 3. Record audit log (userId detached already via updateMany, but we can log the admin action)
    await recordAuditLog({
      eventType: 'user_hard_deleted',
      details: {
        targetUser: userId,
        targetEmail: dbUser.email,
        deletedBy: req.user!.uid,
        firebaseAuthDeleted: firebaseDeleted,
        timestamp: new Date().toISOString(),
      },
      ipAddress: req.ip,
      severity: 'warning',
    });

    res.json({
      status: 'success',
      data: {
        firebaseAuthDeleted: firebaseDeleted,
      },
    });
  } catch (error) {
    console.error('[Admin Delete] Error:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// ─── Transactions / Payments ────────────────────────────

router.get('/transactions', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = paymentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { status, method, limit, offset, search } = parsed.data;
    const where: any = {};

    if (status !== 'all') where.status = status;
    if (method !== 'all') where.paymentMethod = method;
    if (search) {
      where.OR = [
        { txRef: { contains: search } },
        { flutterwaveId: { contains: search } },
        { user: { email: { contains: search } } },
      ];
    }

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          user: { select: { email: true, displayName: true } },
          subscriptions: true,
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    res.json({ transactions, total, limit, offset });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// ─── Approve Manual Payment ─────────────────────────────

router.post('/transactions/:id/approve', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = approvePaymentSchema.safeParse({ ...req.body, transactionId: req.params.id });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { transactionId, notes } = parsed.data;
    const adminId = req.user!.uid;
    const adminUser = await prisma.user.findUnique({ where: { firebaseUid: adminId } });

    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { user: true },
    });

    if (!transaction) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }

    if (transaction.status !== 'pending') {
      res.status(400).json({ error: `Transaction is already ${transaction.status}` });
      return;
    }

    // Update transaction
    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        status: 'verified',
        verificationMethod: 'admin_review',
        verifiedAt: new Date(),
        adminId: adminUser?.id,
        adminNotes: notes ?? null,
        approvedAt: new Date(),
      },
    });

    // Update payment request
    await prisma.paymentRequest.updateMany({
      where: { referenceCode: transaction.txRef },
      data: {
        status: 'approved',
        adminId: adminUser?.id,
        adminNotes: notes ?? null,
        approvedAt: new Date(),
      },
    });

    // Activate subscription
    const subscription = await activateSubscription({
      userId: transaction.userId,
      transactionId: transaction.id,
      planId: transaction.planId,
    });

    // Notify user
    await createNotification({
      userId: transaction.userId,
      type: 'premium_activated',
      title: 'Payment Approved! Premium Activated 🎉',
      message: `Your manual payment of ₦${transaction.amount.toLocaleString()} has been approved by an admin. Your premium plan is now active.`,
      link: '/dashboard',
    });

    await recordPaymentAudit('admin_approved', {
      userId: transaction.userId,
      transactionId,
      txRef: transaction.txRef,
      result: 'Manual payment approved, subscription activated',
      ipAddress: req.ip,
    });

    res.json({ status: 'success', data: { subscriptionId: subscription.id } });
  } catch (error) {
    console.error('[Admin Approve] Error:', error);
    res.status(500).json({ error: 'Failed to approve payment' });
  }
});

// ─── Reject Manual Payment ──────────────────────────────

router.post('/transactions/:id/reject', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = rejectPaymentSchema.safeParse({ ...req.body, transactionId: req.params.id });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { transactionId, reason } = parsed.data;
    const adminUser = await prisma.user.findUnique({ where: { firebaseUid: req.user!.uid } });

    const transaction = await prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!transaction) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }

    await prisma.transaction.update({
      where: { id: transactionId },
      data: {
        status: 'failed',
        adminId: adminUser?.id,
        adminNotes: reason,
      },
    });

    await prisma.paymentRequest.updateMany({
      where: { referenceCode: transaction.txRef },
      data: {
        status: 'rejected',
        adminId: adminUser?.id,
        adminNotes: reason,
        rejectedAt: new Date(),
      },
    });

    await notifyAdminAction(transaction.userId, 'rejected payment', reason);
    await recordPaymentAudit('admin_rejected', {
      userId: transaction.userId,
      transactionId,
      txRef: transaction.txRef,
      result: `Rejected: ${reason}`,
      ipAddress: req.ip,
    });

    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to reject payment' });
  }
});

// ─── Subscriptions ──────────────────────────────────────

router.get('/subscriptions', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = subscriptionsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const { status, limit, offset, search } = parsed.data;
    const where: any = {};
    if (status !== 'all') where.status = status;
    if (search) {
      where.user = { OR: [{ email: { contains: search } }, { displayName: { contains: search } }] };
    }

    const [subscriptions, total] = await Promise.all([
      prisma.subscription.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: { user: { select: { email: true, displayName: true } }, transaction: true },
      }),
      prisma.subscription.count({ where }),
    ]);

    res.json({ subscriptions, total, limit, offset });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch subscriptions' });
  }
});

router.post('/subscriptions/:id/cancel', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = cancelSubscriptionSchema.safeParse({ subscriptionId: req.params.id });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    await cancelSubscription(parsed.data.subscriptionId);
    await recordAuditLog({
      eventType: 'subscription_cancelled',
      details: { subscriptionId: parsed.data.subscriptionId, adminId: req.user!.uid },
      ipAddress: req.ip,
      severity: 'info',
    });

    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to cancel subscription' });
  }
});

router.post('/subscriptions/:id/suspend', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = suspendSubscriptionSchema.safeParse({ subscriptionId: req.params.id, ...req.body });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    await suspendSubscription(parsed.data.subscriptionId);
    await recordAuditLog({
      eventType: 'subscription_suspended',
      details: { subscriptionId: parsed.data.subscriptionId, reason: parsed.data.reason, adminId: req.user!.uid },
      ipAddress: req.ip,
      severity: 'warning',
    });

    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to suspend subscription' });
  }
});

router.post('/subscriptions/:id/extend', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = extendSubscriptionSchema.safeParse({ subscriptionId: req.params.id, ...req.body });
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    await extendSubscription(parsed.data.subscriptionId, parsed.data.days);
    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to extend subscription' });
  }
});

// ─── Virtual Accounts ───────────────────────────────────

router.get('/virtual-accounts', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const accounts = await prisma.virtualAccount.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { user: { select: { email: true, displayName: true } } },
    });
    res.json({ accounts });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch virtual accounts' });
  }
});

// ─── Manual Payment Requests ─────────────────────────────

router.get('/payment-requests', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const requests = await prisma.paymentRequest.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { email: true, displayName: true } } },
    });
    res.json({ requests });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payment requests' });
  }
});

// ─── Audit Logs ─────────────────────────────────────────

router.get('/audit-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = auditLogQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation Error', details: parsed.error.flatten().fieldErrors });
      return;
    }

    const result = await getAuditLogs({
      userId: parsed.data.userId,
      transactionId: parsed.data.transactionId,
      eventType: parsed.data.eventType,
      severity: parsed.data.severity,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : undefined,
      endDate: parsed.data.endDate ? new Date(parsed.data.endDate) : undefined,
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch audit logs' });
  }
});

// ─── Fraud Reports ──────────────────────────────────────

router.get('/fraud-reports', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const reports = await getFraudReports(100);
    res.json({ reports });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch fraud reports' });
  }
});

export default router;

/**
 * One-time script to reset all subscription/payment data in the dev database.
 *
 * WHAT IT DOES:
 * 1. Expires all active subscriptions → status = 'expired'
 * 2. Reverts verified transactions → status = 'pending'
 * 3. Reverts approved/rejected payment requests → status = 'pending'
 * 4. Resets premium users → role = 'free', subscriptionStatus = 'free'
 * 5. Clears cached subscription fields on users
 * 6. Clears audit logs related to payments/subscriptions
 *
 * Run:   cd server && npx tsx src/scripts/reset-subscriptions.ts
 * CAUTION: This is destructive and irreversible in dev.
 */

import prisma from '../prisma.js';

async function main() {
  console.log('=== Resetting Subscription & Payment Data ===\n');

  // ─── Step 1: Expire all active subscriptions ──────────
  const expiredSubs = await prisma.subscription.updateMany({
    where: { status: 'active' },
    data: { status: 'expired' },
  });
  console.log(`✓ Expired ${expiredSubs.count} active subscriptions`);

  // ─── Step 2: Reset verified transactions back to pending ──
  const resetTx = await prisma.transaction.updateMany({
    where: { status: 'verified' },
    data: {
      status: 'pending',
      verifiedAmount: null,
      verifiedCurrency: null,
      verifiedCustomerEmail: null,
      verificationResult: null,
      verificationMethod: null,
      verifiedAt: null,
      adminId: null,
      adminNotes: null,
      approvedAt: null,
      rejectedAt: null,
    },
  });
  console.log(`✓ Reset ${resetTx.count} verified transactions back to pending`);

  // ─── Step 3: Reset approved/rejected payment requests ──
  const resetRequests = await prisma.paymentRequest.updateMany({
    where: { status: { in: ['approved', 'rejected'] } },
    data: {
      status: 'pending',
      adminId: null,
      adminNotes: null,
      approvedAt: null,
      rejectedAt: null,
    },
  });
  console.log(`✓ Reset ${resetRequests.count} payment requests back to pending`);

  // ─── Step 4: Reset premium users to free ─────────────
  const resetUsers = await prisma.user.updateMany({
    where: { role: 'premium' },
    data: {
      role: 'free',
      subscriptionStatus: 'free',
      currentPlanId: null,
      subscriptionStartAt: null,
      subscriptionEndAt: null,
    },
  });
  console.log(`✓ Reset ${resetUsers.count} premium users to free role`);

  // ─── Step 5: Clear payment/subscription audit logs ───
  const clearedAuditLogs = await prisma.auditLog.deleteMany({
    where: {
      eventType: {
        in: [
          'payment_initiated',
          'payment_verified',
          'payment_failed',
          'admin_approved',
          'admin_rejected',
          'subscription_activated',
          'subscription_expired',
          'subscription_cancelled',
          'subscription_suspended',
        ],
      },
    },
  });
  console.log(`✓ Cleared ${clearedAuditLogs.count} payment/subscription audit logs`);

  // ─── Step 6: Clear notifications related to payments ──
  const clearedNotifications = await prisma.notification.deleteMany({
    where: {
      type: {
        in: ['payment_success', 'payment_failed', 'premium_activated'],
      },
    },
  });
  console.log(`✓ Cleared ${clearedNotifications.count} payment/notification records`);

  console.log('\n=== Reset Complete ===');
}

main()
  .catch((e) => {
    console.error('Reset failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


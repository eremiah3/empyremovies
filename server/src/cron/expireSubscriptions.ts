import cron from 'node-cron';
import prisma from '../prisma.js';
import { expireSubscription } from '../services/subscription.js';
import { recordAuditLog } from '../services/audit.js';

/**
 * Cron job that runs daily at midnight to expire subscriptions
 * that have passed their end date.
 *
 * Schedule: "0 0 * * *" = every day at 00:00
 */
export function startExpiryCron(): void {
  cron.schedule('0 0 * * *', async () => {
    console.log('[Cron] Starting subscription expiry check...');

    try {
      const now = new Date();

      // Find all active subscriptions that have expired
      const expiredSubs = await prisma.subscription.findMany({
        where: {
          status: 'active',
          endAt: { lt: now },
        },
        include: { user: true },
      });

      console.log(`[Cron] Found ${expiredSubs.length} expired subscription(s)`);

      for (const sub of expiredSubs) {
        try {
          await expireSubscription(sub.id);

          await recordAuditLog({
            userId: sub.userId,
            eventType: 'subscription_expired',
            details: {
              subscriptionId: sub.id,
              planId: sub.planId,
              endAt: sub.endAt,
              userId: sub.userId,
            },
            severity: 'info',
          });
        } catch (error) {
          console.error(`[Cron] Failed to expire subscription ${sub.id}:`, error);
        }
      }

      console.log('[Cron] Subscription expiry check complete');
    } catch (error) {
      console.error('[Cron] Error during expiry check:', error);
    }
  });

  console.log('[Cron] Subscription expiry scheduler started (daily at midnight)');
}

/**
 * Also run a separate cron every hour to check for subscriptions
 * expiring within the next 3 days and notify users.
 */
export function startExpiryWarningCron(): void {
  cron.schedule('0 */6 * * *', async () => {
    console.log('[Cron] Checking for soon-to-expire subscriptions...');

    try {
      const now = new Date();
      const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

      const expiringSoon = await prisma.subscription.findMany({
        where: {
          status: 'active',
          endAt: {
            gte: now,
            lte: threeDaysFromNow,
          },
        },
        include: { user: true },
      });

      for (const sub of expiringSoon) {
        const daysRemaining = Math.ceil(
          (sub.endAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24),
        );

        if (daysRemaining <= 0) continue;

        try {
          // Check if notification already sent today
          const existingNotif = await prisma.notification.findFirst({
            where: {
              userId: sub.userId,
              type: 'premium_expiring',
              createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
            },
          });

          if (!existingNotif) {
            const { createNotification } = await import('../services/notification.js');
            await createNotification({
              userId: sub.userId,
              type: 'premium_expiring',
              title: 'Premium Expiring Soon',
              message: `Your premium subscription will expire in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}. Renew now to avoid interruption.`,
              link: '/upgrade',
            });
          }
        } catch (error) {
          console.error(`[Cron] Failed to notify user ${sub.userId}:`, error);
        }
      }
    } catch (error) {
      console.error('[Cron] Error during expiry warning check:', error);
    }
  });

  console.log('[Cron] Expiry warning scheduler started (every 6 hours)');
}

import prisma from '../prisma.js';

// ─── Types ───────────────────────────────────────────────

export type NotificationType =
  | 'payment_success'
  | 'payment_failed'
  | 'premium_activated'
  | 'premium_expiring'
  | 'premium_expired'
  | 'admin_action'
  | 'system';

export interface CreateNotificationParams {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
}

// ─── Notification Service ────────────────────────────────

/**
 * Create an in-app notification for a user.
 */
export async function createNotification(params: CreateNotificationParams): Promise<void> {
  const { userId, type, title, message, link } = params;

  try {
    await prisma.notification.create({
      data: {
        userId,
        type,
        title,
        message,
        link: link ?? null,
      },
    });
  } catch (error) {
    // Notifications should never throw — they're a non-critical UX enhancement
    console.error('[Notification] Failed to create notification:', error);
  }
}

/**
 * Notify a user that their premium subscription has been activated.
 */
export async function notifyPremiumActivated(userId: string, planId: string, endDate: Date) {
  await createNotification({
    userId,
    type: 'premium_activated',
    title: 'Premium Activated! 🎉',
    message: `Your ${planId} plan is now active. Enjoy unlimited premium content until ${endDate.toLocaleDateString()}.`,
    link: '/premium',
  });
}

/**
 * Notify a user that their payment was successful.
 */
export async function notifyPaymentSuccess(userId: string, amount: number, reference: string) {
  await createNotification({
    userId,
    type: 'payment_success',
    title: 'Payment Successful',
    message: `Your payment of ₦${amount.toLocaleString()} (Ref: ${reference}) was received and verified.`,
    link: '/dashboard',
  });
}

/**
 * Notify a user that their payment failed.
 */
export async function notifyPaymentFailed(userId: string, reason: string) {
  await createNotification({
    userId,
    type: 'payment_failed',
    title: 'Payment Failed',
    message: `Your payment could not be processed: ${reason}. Please try again.`,
    link: '/upgrade',
  });
}

/**
 * Notify a user that their premium subscription is expiring soon.
 */
export async function notifyPremiumExpiring(userId: string, daysRemaining: number) {
  await createNotification({
    userId,
    type: 'premium_expiring',
    title: 'Premium Expiring Soon',
    message: `Your premium subscription will expire in ${daysRemaining} days. Renew now to avoid interruption.`,
    link: '/upgrade',
  });
}

/**
 * Notify a user of an admin action on their account.
 */
export async function notifyAdminAction(userId: string, action: string, reason?: string) {
  await createNotification({
    userId,
    type: 'admin_action',
    title: 'Account Update',
    message: reason
      ? `Admin ${action}: ${reason}`
      : `Admin ${action} was performed on your account.`,
    link: '/dashboard',
  });
}

/**
 * Get unread notification count for a user.
 */
export async function getUnreadCount(userId: string): Promise<number> {
  return prisma.notification.count({
    where: { userId, read: false },
  });
}

/**
 * Mark a notification as read.
 */
export async function markAsRead(notificationId: string): Promise<void> {
  await prisma.notification.update({
    where: { id: notificationId },
    data: { read: true },
  });
}

/**
 * Get notifications for a user.
 */
export async function getUserNotifications(userId: string, limit = 20) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

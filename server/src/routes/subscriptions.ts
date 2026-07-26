import { Router, Response } from 'express';
import prisma from '../prisma.js';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import { requirePremium } from '../middleware/requirePremium.js';
import {
  getActiveSubscription,
  getUserSubscriptions,
} from '../services/subscription.js';
import { getUnreadCount, getUserNotifications, markAsRead } from '../services/notification.js';

const router = Router();

// ─── Get Current User's Profile & Subscription ──────────

router.get('/me', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const dbUser = await prisma.user.findUnique({
      where: { firebaseUid: uid },
      select: {
        id: true,
        firebaseUid: true,
        email: true,
        displayName: true,
        role: true,
        subscriptionStatus: true,
        currentPlanId: true,
        subscriptionStartAt: true,
        subscriptionEndAt: true,
        blocked: true,
        createdAt: true,
      },
    });

    if (!dbUser) {
      res.json({
        user: {
          uid,
          email: req.user!.email,
          displayName: req.user!.displayName,
          role: 'free',
          subscriptionStatus: 'free',
        },
        subscription: null,
      });
      return;
    }

    const subscription = await getActiveSubscription(dbUser.id);
    const unreadNotifications = await getUnreadCount(dbUser.id);

    res.json({
      user: dbUser,
      subscription: subscription ? {
        id: subscription.id,
        planId: subscription.planId,
        status: subscription.status,
        startAt: subscription.startAt,
        endAt: subscription.endAt,
        daysRemaining: Math.max(0, Math.ceil(
          (subscription.endAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24),
        )),
      } : null,
      unreadNotifications,
    });
  } catch (error) {
    console.error('[Me] Error:', error);
    res.status(500).json({ error: 'Failed to fetch user profile' });
  }
});

// ─── Get Subscription History ───────────────────────────

router.get('/history', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
    if (!dbUser) {
      res.json({ subscriptions: [] });
      return;
    }

    const subscriptions = await getUserSubscriptions(dbUser.id);
    res.json({ subscriptions });
  } catch (error) {
    console.error('[Subscription History] Error:', error);
    res.status(500).json({ error: 'Failed to fetch subscription history' });
  }
});

// ─── Check Premium Access (for content gate) ────────────

router.get('/check-premium', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const dbUser = await prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: {
        subscriptions: {
          where: { status: 'active', endAt: { gte: new Date() } },
          orderBy: { endAt: 'desc' },
          take: 1,
          include: { transaction: true },
        },
      },
    });

    if (!dbUser) {
      res.json({ hasPremium: false, status: 'no_user' });
      return;
    }

    if (dbUser.role === 'admin') {
      res.json({ hasPremium: true, status: 'admin' });
      return;
    }

    if (dbUser.blocked) {
      res.json({ hasPremium: false, status: 'blocked', reason: dbUser.blockedReason });
      return;
    }

    const activeSub = dbUser.subscriptions[0];
    if (!activeSub) {
      res.json({ hasPremium: false, status: 'no_subscription' });
      return;
    }

    // Check transaction validity
    if (activeSub.transaction) {
      if (['refunded', 'reversed', 'disputed'].includes(activeSub.transaction.status)) {
        res.json({ hasPremium: false, status: 'payment_issue', reason: activeSub.transaction.status });
        return;
      }
    }

    res.json({
      hasPremium: true,
      status: 'active',
      subscription: {
        planId: activeSub.planId,
        endAt: activeSub.endAt,
        daysRemaining: Math.max(0, Math.ceil(
          (activeSub.endAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24),
        )),
      },
    });
  } catch (error) {
    console.error('[Check Premium] Error:', error);
    res.status(500).json({ error: 'Failed to check premium status' });
  }
});

// ─── Notifications ──────────────────────────────────────

router.get('/notifications', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const dbUser = await prisma.user.findUnique({ where: { firebaseUid: uid } });
    if (!dbUser) {
      res.json({ notifications: [] });
      return;
    }

    const notifications = await getUserNotifications(dbUser.id);
    const unreadCount = await getUnreadCount(dbUser.id);
    res.json({ notifications, unreadCount });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

router.patch('/notifications/:id/read', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await markAsRead(req.params.id as string);
    res.json({ status: 'success' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

export default router;

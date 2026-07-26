import { Response, NextFunction } from 'express';
import prisma from '../prisma.js';
import type { AuthenticatedRequest } from './auth.js';

/**
 * Middleware that verifies the user has an active, valid premium subscription.
 *
 * Checks:
 * • User exists in database
 * • User has an active subscription
 * • Subscription has not expired
 * • Subscription is not suspended
 * • Payment has not been refunded or reversed
 *
 * Returns 403 Premium Required if validation fails.
 */
export async function requirePremium(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required',
      });
      return;
    }

    const dbUser = await prisma.user.findUnique({
      where: { firebaseUid: req.user.uid },
      include: {
        subscriptions: {
          where: { status: 'active' },
          orderBy: { endAt: 'desc' },
          take: 1,
          include: {
            transaction: true,
          },
        },
      },
    });

    if (!dbUser) {
      res.status(403).json({
        error: 'Premium Required',
        message: 'No premium subscription found. Please subscribe to access this content.',
      });
      return;
    }

    // Check admin role always has access
    if (dbUser.role === 'admin') {
      next();
      return;
    }

    // Check user is not blocked
    if (dbUser.blocked) {
      const reason = dbUser.blockedReason ?? 'Account suspended';
      res.status(403).json({
        error: 'Account Suspended',
        message: reason,
      });
      return;
    }

    // Check subscription exists
    const activeSub = dbUser.subscriptions[0];
    if (!activeSub) {
      res.status(403).json({
        error: 'Premium Required',
        message: 'No active subscription found. Please subscribe to access this content.',
      });
      return;
    }

    // Check subscription is not expired
    if (activeSub.endAt < new Date()) {
      res.status(403).json({
        error: 'Premium Expired',
        message: 'Your premium subscription has expired. Please renew to continue accessing premium content.',
      });
      return;
    }

    // Check subscription is not suspended
    if (activeSub.status === 'suspended') {
      res.status(403).json({
        error: 'Subscription Suspended',
        message: 'Your subscription has been suspended. Please contact support.',
      });
      return;
    }

    // Check payment is still valid (not refunded/reversed)
    if (activeSub.transaction) {
      if (activeSub.transaction.status === 'refunded') {
        res.status(403).json({
          error: 'Payment Refunded',
          message: 'The payment for this subscription has been refunded.',
        });
        return;
      }
      if (activeSub.transaction.status === 'reversed') {
        res.status(403).json({
          error: 'Payment Reversed',
          message: 'The payment for this subscription has been reversed.',
        });
        return;
      }
    }

    next();
  } catch (error) {
    console.error('[requirePremium] Error:', error);
    res.status(500).json({
      error: 'Internal Error',
      message: 'Failed to verify premium status.',
    });
  }
}

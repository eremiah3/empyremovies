import { Response, NextFunction } from 'express';
import prisma from '../prisma.js';
import type { AuthenticatedRequest } from './auth.js';

/**
 * Middleware that verifies the user has admin role.
 * Must be used after the `authenticate` middleware.
 */
export async function requireAdmin(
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
    });

    if (!dbUser || dbUser.role !== 'admin') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Admin access required',
      });
      return;
    }

    // Belt-and-suspenders: `authenticate` already rejects deleted/blocked
    // accounts, but this route may be reused independently in the future,
    // so don't rely solely on ordering.
    if (dbUser.deletedAt || dbUser.blocked) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Admin access required',
      });
      return;
    }

    // Attach the DB user info for admin routes
    (req as any).adminUser = dbUser;
    next();
  } catch (error) {
    console.error('[requireAdmin] Error:', error);
    res.status(500).json({
      error: 'Internal Error',
      message: 'Failed to verify admin status.',
    });
  }
}
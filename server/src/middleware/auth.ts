import { Request, Response, NextFunction } from 'express';
import * as admin from 'firebase-admin';
import { env } from '../config.js';

// ─── Firebase Admin Initialization ───────────────────────

let firebaseApp: admin.app.App;

export function getFirebaseApp(): admin.app.App {
  if (!firebaseApp) {
    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY,
      }),
    });
  }
  return firebaseApp;
}

// ─── Types ───────────────────────────────────────────────

export interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    displayName?: string;
    photoURL?: string;
    phoneNumber?: string;
  };
}

export interface AdminAuthenticatedRequest extends AuthenticatedRequest {
  user: NonNullable<AuthenticatedRequest['user']> & {
    role: 'admin';
  };
}

// ─── Middleware ──────────────────────────────────────────

/**
 * Express middleware that verifies the Firebase Auth ID token
 * from the Authorization header (Bearer token).
 *
 * Attaches decoded user info to `req.user`.
 */
export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Missing or invalid Authorization header. Expected: Bearer <token>',
      });
      return;
    }

    const idToken = authHeader.split('Bearer ')[1];
    if (!idToken || idToken.trim().length === 0) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Token is empty',
      });
      return;
    }

    const app = getFirebaseApp();
    const decodedToken = await app.auth().verifyIdToken(idToken);

    req.user = {
      uid: decodedToken.uid,
      email: decodedToken.email ?? '',
      emailVerified: decodedToken.email_verified ?? false,
      displayName: decodedToken.name,
      photoURL: decodedToken.picture,
      phoneNumber: decodedToken.phone_number,
    };

    next();
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    if (errorMessage.includes('expired')) {
      res.status(401).json({
        error: 'Token expired',
        message: 'Your session has expired. Please log in again.',
      });
      return;
    }

    if (errorMessage.includes('invalid') || errorMessage.includes('malformed')) {
      res.status(401).json({
        error: 'Invalid token',
        message: 'The provided token is invalid or malformed.',
      });
      return;
    }

    console.error('[Auth Middleware] Unexpected error:', errorMessage);
    res.status(500).json({
      error: 'Internal error',
      message: 'Authentication service temporarily unavailable.',
    });
  }
}


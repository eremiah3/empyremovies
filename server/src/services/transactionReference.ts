import { randomBytes } from 'crypto';

/**
 * Generates a cryptographically secure, unique transaction reference.
 *
 * Format: ETM-{timestamp}-{random 8 bytes hex}-{user suffix}
 *
 * The timestamp ensures chronological ordering.
 * The random component ensures uniqueness even if called concurrently.
 * The user suffix (last 4 chars of UID) aids debugging.
 */
export function generateTransactionReference(userId: string): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = randomBytes(8).toString('hex').toUpperCase();
  const userSuffix = userId.slice(-4).toUpperCase();
  return `ETM-${timestamp}-${random}-${userSuffix}`;
}

/**
 * Generates a unique idempotency key for preventing duplicate processing.
 */
export function generateIdempotencyKey(): string {
  const timestamp = Date.now().toString(36);
  const random = randomBytes(16).toString('hex');
  return `idem-${timestamp}-${random}`;
}

/**
 * Generates an order reference for Flutterwave virtual accounts.
 */
export function generateOrderReference(userId: string): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = randomBytes(4).toString('hex').toUpperCase();
  return `ETM-VA-${timestamp}-${random}-${userId.slice(-4).toUpperCase()}`;
}


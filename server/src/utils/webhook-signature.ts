import { createHmac, timingSafeEqual } from 'crypto';
import { env } from '../config.js';

// ─── Webhook Signature Verification ─────────────────────

/**
 * Verifies the Flutterwave webhook HMAC signature.
 *
 * Flutterwave sends the signature in the "verif-hash" header.
 * The signature is an HMAC-SHA256 of the raw request body,
 * using the webhook secret as the key.
 *
 * Steps:
 * 1. Compute HMAC-SHA256 of the raw body using FLUTTERWAVE_WEBHOOK_SECRET
 * 2. Compare with the "verif-hash" header using constant-time comparison
 *
 * @param rawBody - The raw request body as a string
 * @param signatureHeader - The value of the "verif-hash" header
 * @returns true if the signature is valid
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
): boolean {
  if (!signatureHeader) {
    return false;
  }

  try {
    const expectedSignature = createHmac('sha256', env.FLUTTERWAVE_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    // Use constant-time comparison to prevent timing attacks
    const expectedBuffer = Buffer.from(expectedSignature, 'hex');
    const receivedBuffer = Buffer.from(signatureHeader, 'hex');

    if (expectedBuffer.length !== receivedBuffer.length) {
      return false;
    }

    return timingSafeEqual(expectedBuffer, receivedBuffer);
  } catch (error) {
    console.error('[Webhook Signature] Verification error:', error);
    return false;
  }
}

/**
 * Alternative verification using the "verif-hash" header as-is.
 * Some Flutterwave configurations send the hash directly in the header.
 */
export function verifyWebhookHash(
  rawBody: string,
  hashHeader: string | undefined,
): boolean {
  if (!hashHeader) {
    return false;
  }

  try {
    const computedHash = createHmac('sha256', env.FLUTTERWAVE_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    return computedHash === hashHeader;
  } catch {
    return false;
  }
}

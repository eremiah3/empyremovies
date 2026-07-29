import { Router, type Request, type Response } from 'express';
import { authenticate } from '../middleware/auth.js';
import {
  getBalance,
  processWatchProgress,
  redeemTokens,
} from '../services/tokenService.js';

const router = Router();

// All token routes require authentication
router.use(authenticate);

/**
 * GET /api/tokens/balance
 * Returns the current token balance and today's earnings.
 */
router.get('/balance', async (req: Request, res: Response) => {
  try {
    const firebaseUid = (req as any).user?.uid;
    if (!firebaseUid) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const balance = await getBalance(firebaseUid);
    res.json(balance);
  } catch (err) {
    console.error('[Tokens] Error fetching balance:', err);
    res.status(500).json({ error: 'Failed to fetch token balance' });
  }
});

/**
 * POST /api/tokens/watch-progress
 * Reports watch progress and earns tokens.
 * Body: { watchSeconds: number }
 */
router.post('/watch-progress', async (req: Request, res: Response) => {
  try {
    const firebaseUid = (req as any).user?.uid;
    if (!firebaseUid) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { watchSeconds } = req.body;
    if (typeof watchSeconds !== 'number' || watchSeconds < 0) {
      res.status(400).json({ error: 'Invalid watchSeconds. Must be a positive number.' });
      return;
    }

    const result = await processWatchProgress(firebaseUid, watchSeconds);
    res.json(result);
  } catch (err) {
    console.error('[Tokens] Error processing watch progress:', err);
    res.status(500).json({ error: 'Failed to process watch progress' });
  }
});

/**
 * POST /api/tokens/redeem
 * Redeems available tokens for cash.
 */
router.post('/redeem', async (req: Request, res: Response) => {
  try {
    const firebaseUid = (req as any).user?.uid;
    if (!firebaseUid) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const result = await redeemTokens(firebaseUid);
    res.json(result);
  } catch (err) {
    console.error('[Tokens] Error redeeming tokens:', err);
    res.status(500).json({ error: 'Failed to redeem tokens' });
  }
});

export default router;


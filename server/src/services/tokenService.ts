import prisma from '../prisma.js';

// ─── Constants ────────────────────────────────────────────

const EARN_RATE = 1; // 1 token per interval
const WATCH_INTERVAL_SECONDS = 120; // 2 minutes per token
const DAILY_CAP = 100; // max tokens per day (about 3.3 hours)
const TOKENS_FOR_PREMIUM = 500; // tokens needed for Premium upgrade
const PREMIUM_DURATION_DAYS = 30; // days of Premium per redemption

// ─── Types ────────────────────────────────────────────────

export interface TokenBalance {
  balance: number;
  earnedToday: number;
  earnRate: number;
  dailyCap: number;
}

export interface WatchProgressResult {
  tokensEarned: number;
  totalEarned: number;
  earnedToday: number;
  dailyCapReached: boolean;
}

export interface RedemptionResult {
  success: boolean;
  tokensRedeemed: number;
  premiumDurationDays: number;
  newBalance: number;
  message: string;
}

// ─── Helpers ──────────────────────────────────────────────

function getTodayRange(): { start: Date; end: Date } {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const end = new Date(start.getTime() + 86400000);
  return { start, end };
}

// ─── Token Service ────────────────────────────────────────

export async function getBalance(firebaseUid: string): Promise<TokenBalance> {
  let tokenAccount = await prisma.tokenAccount.findUnique({
    where: { firebaseUid },
  });

  if (!tokenAccount) {
    tokenAccount = await prisma.tokenAccount.create({
      data: {
        firebaseUid,
        balance: 0,
        lifetimeEarned: 0,
      },
    });
  }

  const { start } = getTodayRange();
  const todayEarnings = await prisma.tokenTransaction.aggregate({
    where: {
      firebaseUid,
      type: 'earn',
      createdAt: { gte: start },
    },
    _sum: { amount: true },
  });

  const earnedToday = todayEarnings._sum.amount ?? 0;

  return {
    balance: tokenAccount.balance,
    earnedToday,
    earnRate: EARN_RATE,
    dailyCap: DAILY_CAP,
  };
}

export async function processWatchProgress(
  firebaseUid: string,
  watchSeconds: number,
): Promise<WatchProgressResult> {
  // Calculate tokens earned from this watch session
  const intervals = Math.floor(watchSeconds / WATCH_INTERVAL_SECONDS);
  if (intervals <= 0) {
    const balanceData = await getBalance(firebaseUid);
    return {
      tokensEarned: 0,
      totalEarned: balanceData.balance,
      earnedToday: balanceData.earnedToday,
      dailyCapReached: balanceData.earnedToday >= DAILY_CAP,
    };
  }

  const newTokens = intervals * EARN_RATE;

  // Check daily cap
  const balanceBefore = await getBalance(firebaseUid);
  const remainingCap = Math.max(0, DAILY_CAP - balanceBefore.earnedToday);
  const actualTokens = Math.min(newTokens, remainingCap);

  if (actualTokens <= 0) {
    return {
      tokensEarned: 0,
      totalEarned: balanceBefore.balance,
      earnedToday: balanceBefore.earnedToday,
      dailyCapReached: true,
    };
  }

  // Create earn transaction and update balance
  await prisma.$transaction([
    prisma.tokenTransaction.create({
      data: {
        firebaseUid,
        type: 'earn',
        amount: actualTokens,
        description: `Watched ${watchSeconds} seconds`,
      },
    }),
    prisma.tokenAccount.upsert({
      where: { firebaseUid },
      create: {
        firebaseUid,
        balance: actualTokens,
        lifetimeEarned: actualTokens,
      },
      update: {
        balance: { increment: actualTokens },
        lifetimeEarned: { increment: actualTokens },
      },
    }),
  ]);

  const balanceAfter = await getBalance(firebaseUid);

  return {
    tokensEarned: actualTokens,
    totalEarned: balanceAfter.balance,
    earnedToday: balanceAfter.earnedToday,
    dailyCapReached: balanceAfter.earnedToday >= DAILY_CAP,
  };
}

export async function redeemTokens(firebaseUid: string): Promise<RedemptionResult> {
  const balanceData = await getBalance(firebaseUid);

  if (balanceData.balance < TOKENS_FOR_PREMIUM) {
    return {
      success: false,
      tokensRedeemed: 0,
      premiumDurationDays: 0,
      newBalance: balanceData.balance,
      message: `Minimum ${TOKENS_FOR_PREMIUM} tokens required to upgrade to Premium. You have ${balanceData.balance} tokens.`,
    };
  }

  // Find the user in the database
  const dbUser = await prisma.user.findUnique({ where: { firebaseUid } });
  if (!dbUser) {
    return {
      success: false,
      tokensRedeemed: 0,
      premiumDurationDays: 0,
      newBalance: balanceData.balance,
      message: 'User account not found. Please sign in again.',
    };
  }

  // Only allow 1 unit at a time — deduct tokens and grant premium
  const tokensToRedeem = TOKENS_FOR_PREMIUM;

  // Create a dummy transaction record for audit purposes
  const txRef = `token-upgrade-${firebaseUid}-${Date.now()}`;

  // Use a transaction to ensure atomicity
  await prisma.$transaction([
    // Record token redemption
    prisma.tokenTransaction.create({
      data: {
        firebaseUid,
        type: 'redeem',
        amount: -tokensToRedeem,
        description: `Upgraded to Premium for ${PREMIUM_DURATION_DAYS} days`,
      },
    }),
    // Deduct tokens from account
    prisma.tokenAccount.update({
      where: { firebaseUid },
      data: {
        balance: { decrement: tokensToRedeem },
      },
    }),
  ]);

  // Activate premium subscription
  const startAt = new Date();
  const endAt = new Date(startAt);
  endAt.setDate(endAt.getDate() + PREMIUM_DURATION_DAYS);

  // If user already has an active subscription, extend it instead
  const existingActive = await prisma.subscription.findFirst({
    where: {
      userId: dbUser.id,
      status: 'active',
      endAt: { gte: new Date() },
    },
    orderBy: { endAt: 'desc' },
  });

  if (existingActive) {
    // Extend the existing subscription
    const newEndAt = new Date(existingActive.endAt);
    newEndAt.setDate(newEndAt.getDate() + PREMIUM_DURATION_DAYS);

    await prisma.subscription.update({
      where: { id: existingActive.id },
      data: { endAt: newEndAt },
    });

    await prisma.user.update({
      where: { id: dbUser.id },
      data: {
        role: 'premium',
        subscriptionStatus: 'active',
        subscriptionEndAt: newEndAt,
      },
    });
  } else {
    // Create new subscription
    await prisma.subscription.create({
      data: {
        userId: dbUser.id,
        planId: 'token_redeem',
        status: 'active',
        startAt,
        endAt,
      },
    });

    await prisma.user.update({
      where: { id: dbUser.id },
      data: {
        role: 'premium',
        subscriptionStatus: 'active',
        currentPlanId: 'token_redeem',
        subscriptionStartAt: startAt,
        subscriptionEndAt: endAt,
      },
    });
  }

  // Get updated balance after deduction
  const updatedBalance = balanceData.balance - tokensToRedeem;

  return {
    success: true,
    tokensRedeemed: tokensToRedeem,
    premiumDurationDays: PREMIUM_DURATION_DAYS,
    newBalance: updatedBalance,
    message: `🎉 Success! You've been upgraded to Premium for ${PREMIUM_DURATION_DAYS} days!`,
  };
}

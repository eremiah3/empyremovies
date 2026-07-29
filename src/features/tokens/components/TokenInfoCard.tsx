import { useEffect, useState } from 'react';
import { useTokensStore } from '@/features/tokens/store/tokensStore';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Button } from '@/shared/components/Button';
import { cn } from '@/shared/utils/cn';

const TOKENS_FOR_PREMIUM = 500;
const PREMIUM_DAYS = 30;

export function TokenInfoCard() {
  const { balance, earnedToday, dailyCap, loading, redeemTokens, fetchBalance } = useTokensStore();
  const [redeeming, setRedeeming] = useState(false);
  const [redeemResult, setRedeemResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    fetchBalance();
  }, [fetchBalance]);

  const handleRedeem = async () => {
    setRedeeming(true);
    setRedeemResult(null);
    try {
      const result = await redeemTokens();
      setRedeemResult(result);
      // Refresh balance after successful upgrade
      if (result.success) {
        fetchBalance();
      }
    } finally {
      setRedeeming(false);
    }
  };

  const progress = Math.min((earnedToday / dailyCap) * 100, 100);
  const canRedeem = balance >= TOKENS_FOR_PREMIUM;
  const tokensNeeded = Math.max(0, TOKENS_FOR_PREMIUM - balance);

  return (
    <GlassPanel className="border-amber-500/20">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
        {/* Token stats */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-400">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
            </div>
            <h3 className="text-body font-semibold text-text-primary">Earn Premium Tokens</h3>
          </div>

          <p className="text-body-sm text-text-secondary mb-3">
            Earn <strong className="text-amber-300">1 token</strong> every <strong className="text-amber-300">2 minutes</strong> of watching.
            Redeem <strong className="text-amber-300">{TOKENS_FOR_PREMIUM} tokens</strong> to upgrade to <strong className="text-premium-light">Premium</strong> for <strong className="text-amber-300">{PREMIUM_DAYS} days</strong>!
          </p>

          <div className="flex items-center gap-4 flex-wrap">
            <div>
              <span className="text-body-xs text-text-muted">Balance</span>
              <p className={cn('text-display-sm font-bold', balance >= TOKENS_FOR_PREMIUM ? 'text-amber-300' : 'text-text-primary')}>
                {loading ? '...' : balance} tokens
              </p>
            </div>
            <div className="flex-1 min-w-[120px] max-w-[200px]">
              <div className="flex items-center justify-between text-body-xs text-text-muted mb-1">
                <span>Daily progress</span>
                <span>{earnedToday}/{dailyCap}</span>
              </div>
              <div className="h-1.5 rounded-full bg-amber-500/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-500 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Redeem button */}
        <div className="flex-shrink-0 text-center sm:text-right">
          <Button
            onClick={handleRedeem}
            isLoading={redeeming}
            disabled={!canRedeem || redeeming}
            className={cn(
              canRedeem
                ? 'bg-gradient-to-r from-amber-600 to-purple-600 hover:from-amber-500 hover:to-purple-500'
                : '',
            )}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1.5">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
            {canRedeem ? 'Upgrade to Premium' : `${tokensNeeded} tokens to upgrade`}
          </Button>

          {redeemResult && (
            <p className={cn(
              'text-body-xs mt-2',
              redeemResult.success ? 'text-success' : 'text-red-400',
            )}>
              {redeemResult.message}
            </p>
          )}
        </div>
      </div>
    </GlassPanel>
  );
}

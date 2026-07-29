import { useEffect, useState } from 'react';
import { useTokensStore } from '@/features/tokens/store/tokensStore';
import { useAuthStore } from '@/features/auth/store/authStore';
import { cn } from '@/shared/utils/cn';

export function TokenBalance() {
  const user = useAuthStore((state) => state.user);
  const { balance, earnedToday, dailyCap, fetchBalance } = useTokensStore();
  const [animating, setAnimating] = useState(false);
  const [prevBalance, setPrevBalance] = useState(balance);
  const [showInfo, setShowInfo] = useState(false);

  useEffect(() => {
    if (user) {
      fetchBalance();
      // Poll every 30 seconds
      const interval = setInterval(fetchBalance, 30000);
      return () => clearInterval(interval);
    }
  }, [user, fetchBalance]);

  // Animate when balance increases
  useEffect(() => {
    if (balance > prevBalance) {
      setAnimating(true);
      const timeout = setTimeout(() => setAnimating(false), 2000);
      setPrevBalance(balance);
      return () => clearTimeout(timeout);
    }
  }, [balance, prevBalance]);

  if (!user) return null;

  const progress = Math.min((earnedToday / dailyCap) * 100, 100);

  return (
    <div className="px-3 py-2 relative">
      <div
        className={cn(
          'rounded-glass-lg bg-gradient-to-r from-amber-500/10 to-amber-600/5 border border-amber-500/20 p-3',
          'transition-all duration-300',
          animating && 'ring-2 ring-amber-400/40 shadow-lg shadow-amber-500/20',
        )}
      >
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-400">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 6v6l4 2" />
            </svg>
            <span className="text-body-xs font-semibold text-amber-300">Tokens</span>
            {/* Info button */}
            <button
              type="button"
              onClick={() => setShowInfo(!showInfo)}
              className="ml-1 w-4 h-4 rounded-full bg-amber-400/20 flex items-center justify-center hover:bg-amber-400/40 transition-colors"
              aria-label="What are tokens?"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-amber-300">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4M12 8h.01" />
              </svg>
            </button>
          </div>
          <span className="text-body-sm font-bold text-amber-200">
            {balance}
          </span>
        </div>

        {/* Daily progress bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-body-xs text-amber-400/70">
            <span>Today's earnings</span>
            <span>{earnedToday}/{dailyCap}</span>
          </div>
          <div className="h-1.5 rounded-full bg-amber-500/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Animated badge */}
        {animating && (
          <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 animate-ping" />
        )}
      </div>

      {/* Info tooltip */}
      {showInfo && (
        <div
          className="absolute z-50 left-3 right-3 top-full mt-1 p-3 rounded-glass-lg bg-surface-card border border-amber-500/20 shadow-glass-xl animate-fade-in"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="space-y-2 text-body-xs">
            <h4 className="font-semibold text-amber-300 flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-400">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
              About Tokens
            </h4>
            <p className="text-text-secondary leading-relaxed">
              Tokens are earned by watching content — every <strong className="text-amber-300">2 minutes</strong> of watch time earns <strong className="text-amber-300">1 token</strong>.
            </p>
            <p className="text-text-secondary leading-relaxed">
              You can earn a maximum of <strong className="text-amber-300">{dailyCap} tokens</strong> per day.
            </p>
            <p className="text-text-secondary leading-relaxed">
              Use <strong className="text-amber-300">500 tokens</strong> to <strong className="text-purple-400">upgrade to Premium</strong> for <strong className="text-amber-300">30 days</strong>! The more you watch, the more Premium time you unlock!
            </p>
            <div className="pt-1.5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="text-body-xs text-amber-400 hover:text-amber-300 font-medium transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click outside to close */}
      {showInfo && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowInfo(false)}
        />
      )}
    </div>
  );
}


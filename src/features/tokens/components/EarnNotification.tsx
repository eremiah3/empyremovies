import { useEffect, useState, useCallback } from 'react';
import { cn } from '@/shared/utils/cn';

interface EarnNotificationProps {
  tokensEarned: number;
  onDismiss: () => void;
  duration?: number;
}

export function EarnNotification({
  tokensEarned,
  onDismiss,
  duration = 4000,
}: EarnNotificationProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Trigger entrance animation
    requestAnimationFrame(() => setVisible(true));

    const timer = setTimeout(() => {
      setVisible(false);
      setTimeout(onDismiss, 300); // Wait for exit animation
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onDismiss]);

  return (
    <div
      className={cn(
        'fixed bottom-6 right-6 z-50',
        'transition-all duration-300 ease-glass',
        visible
          ? 'translate-y-0 opacity-100'
          : 'translate-y-4 opacity-0',
      )}
    >
      <div className="flex items-center gap-3 px-4 py-3 rounded-glass-lg bg-gradient-to-r from-amber-600/90 to-amber-500/80 backdrop-blur-glass border border-amber-400/30 shadow-glass-lg">
        <div className="w-8 h-8 rounded-full bg-amber-400/20 flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-200">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
          </svg>
        </div>
        <div>
          <p className="text-body-sm font-semibold text-white">
            +{tokensEarned} tokens earned!
          </p>
          <p className="text-body-xs text-amber-200/80">
            Keep watching to earn more
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setVisible(false);
            setTimeout(onDismiss, 300);
          }}
          className="p-1 rounded-full hover:bg-white/10 transition-colors text-white/60 hover:text-white"
          aria-label="Dismiss"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

// ─── Store-backed hook for showing notifications ─────────

let notifyCallback: ((tokens: number) => void) | null = null;

export function notifyTokensEarned(tokens: number) {
  notifyCallback?.(tokens);
}

export function useEarnNotification() {
  const [notification, setNotification] = useState<{
    tokensEarned: number;
    id: number;
  } | null>(null);

  const show = useCallback((tokens: number) => {
    setNotification({ tokensEarned: tokens, id: Date.now() });
  }, []);

  useEffect(() => {
    notifyCallback = show;
    return () => {
      notifyCallback = null;
    };
  }, [show]);

  const dismiss = useCallback(() => {
    setNotification(null);
  }, []);

  return {
    notification,
    dismiss,
  };
}


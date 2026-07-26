import { cn } from '@/shared/utils/cn';

interface PremiumBadgeProps {
  size?: 'sm' | 'md' | 'lg';
  showLock?: boolean;
  className?: string;
}

export function PremiumBadge({ size = 'sm', showLock = true, className }: PremiumBadgeProps) {
  const sizeClasses = {
    sm: 'text-body-xs px-1.5 py-0.5 gap-1',
    md: 'text-body-sm px-2 py-1 gap-1.5',
    lg: 'text-body px-3 py-1.5 gap-2',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full font-semibold',
        'bg-gradient-to-r from-premium/20 to-premium/10',
        'border border-premium/40 text-premium-light',
        'shadow-sm shadow-premium/10',
        sizeClasses[size],
        className,
      )}
    >
      {showLock && (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
          <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1s3.1 1.39 3.1 3.1v2z" />
        </svg>
      )}
      PREMIUM
    </span>
  );
}
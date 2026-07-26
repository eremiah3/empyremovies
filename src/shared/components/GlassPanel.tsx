import type { ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

interface GlassPanelProps {
  children: ReactNode;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function GlassPanel({ children, className, size = 'md' }: GlassPanelProps) {
  const paddingMap = {
    sm: 'p-glass-inset-sm',
    md: 'p-glass-inset',
    lg: 'p-glass-inset-lg',
  };

  return (
    <div
      className={cn(
        // Glass surface
        'bg-glass-base backdrop-blur-glass-heavy',
        'border border-glass-border',
        'shadow-glass',
        'rounded-glass-lg',
        // Padding
        paddingMap[size],
        className,
      )}
    >
      {children}
    </div>
  );
}
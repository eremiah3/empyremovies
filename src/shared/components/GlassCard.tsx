import type { ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
  as?: 'div' | 'button' | 'a';
  href?: string;
}

export function GlassCard({
  children,
  className,
  hover = false,
  onClick,
  as: Component = 'div',
  href,
}: GlassCardProps) {
  const baseClasses = cn(
    // Glass surface
    'bg-glass-surface backdrop-blur-glass',
    'border border-glass-border',
    'shadow-glass-sm',
    'rounded-glass',
    // Transition
    'transition-all duration-normal ease-glass',
    // Hover
    hover && 'hover:shadow-glass hover:border-glass-border-hover hover:-translate-y-0.5',
    // Cursor
    onClick && 'cursor-pointer',
    // Padding
    'p-glass-inset-sm',
    className,
  );

  if (Component === 'a' && href) {
    return (
      <a href={href} className={baseClasses}>
        {children}
      </a>
    );
  }

  if (Component === 'button') {
    return (
      <button type="button" onClick={onClick} className={baseClasses}>
        {children}
      </button>
    );
  }

  return (
    <div onClick={onClick} className={baseClasses}>
      {children}
    </div>
  );
}
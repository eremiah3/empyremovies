import { cn } from '@/shared/utils/cn';

interface SkeletonProps {
  className?: string;
  variant?: 'text' | 'circular' | 'rectangular' | 'card' | 'poster';
  width?: string | number;
  height?: string | number;
  count?: number;
}

export function Skeleton({
  className,
  variant = 'text',
  width,
  height,
  count = 1,
}: SkeletonProps) {
  const baseClass = 'bg-glass-surface/50 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-glass-surface/50 via-glass-elevated/30 to-glass-surface/50';

  const variantClasses: Record<string, string> = {
    text: 'h-4 rounded',
    circular: 'rounded-full',
    rectangular: 'rounded-glass',
    card: 'rounded-glass h-[200px]',
    poster: 'rounded-glass aspect-[2/3]',
  };

  const style: React.CSSProperties = {};
  if (width) style.width = typeof width === 'number' ? `${width}px` : width;
  if (height) style.height = typeof height === 'number' ? `${height}px` : height;

  const items = Array.from({ length: count }, (_, i) => i);

  if (count > 1) {
    return (
      <div className="flex gap-card-gap">
        {items.map((i) => (
          <div
            key={i}
            className={cn(baseClass, variantClasses[variant], className)}
            style={style}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn(baseClass, variantClasses[variant], className)}
      style={style}
    />
  );
}
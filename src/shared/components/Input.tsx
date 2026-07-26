import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/shared/utils/cn';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, icon, className, id, ...props }, ref) => {
    const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-body-sm font-medium text-text-secondary mb-1.5"
          >
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted">
              {icon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={cn(
              'w-full px-4 py-2.5',
              icon ? 'pl-10' : undefined,
              'bg-glass-surface backdrop-blur-glass',
              'border rounded-glass',
              'text-text-primary placeholder:text-text-muted',
              'transition-all duration-fast ease-glass',
              'focus:outline-none focus:ring-2 focus:ring-accent/50',
              error
                ? 'border-red-500/50 focus:border-red-500'
                : 'border-glass-border focus:border-accent',
              className,
            )}
            {...props}
          />
        </div>
        {error && <p className="mt-1 text-body-xs text-red-400">{error}</p>}
        {helperText && !error && (
          <p className="mt-1 text-body-xs text-text-muted">{helperText}</p>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';
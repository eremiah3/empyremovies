/**
 * Utility for conditionally joining class names.
 * Lightweight replacement for clsx/classnames — uses native template literals.
 */
export function cn(...classes: (string | boolean | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
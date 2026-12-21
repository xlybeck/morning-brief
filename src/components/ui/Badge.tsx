import type { ReactNode } from 'react';

interface BadgeProps {
  variant?: 'numeric' | 'status' | 'success' | 'accent' | 'dot';
  className?: string;
  children?: ReactNode;
  ariaLabel?: string;
}

export function Badge({
  variant = 'status',
  className = '',
  children,
  ariaLabel,
}: BadgeProps) {
  if (variant === 'dot') {
    return (
      <span
        role="status"
        aria-label={ariaLabel || 'Live feed active'}
        className={`inline-block w-2 h-2 rounded-full bg-primary shrink-0 ${className}`.trim()}
      />
    );
  }

  const classes =
    variant === 'numeric'
      ? 'px-gutter-sm py-gutter-xs rounded-full bg-surface-container-high border border-outline-variant text-primary font-mono text-label-sm tabular-nums'
      : variant === 'success'
        ? 'px-gutter-sm py-gutter-xs rounded-sm bg-surface-container-high border border-outline-variant text-success font-mono text-label-sm uppercase'
        : variant === 'accent'
          ? 'px-gutter-sm py-gutter-xs rounded-sm bg-surface-container-high border border-outline-variant text-primary font-mono text-label-sm uppercase'
          : 'px-gutter-sm py-gutter-xs rounded-sm bg-surface-container-high border border-outline-variant text-on-surface-variant font-mono text-label-sm uppercase';

  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${classes} ${className}`.trim()}>
      {children}
    </span>
  );
}

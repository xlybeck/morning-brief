import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLElement> {
  variant?: 'elevated' | 'action' | 'interactive';
  translucent?: boolean;
  children: ReactNode;
}

export function Card({
  variant = 'elevated',
  translucent = false,
  className = '',
  children,
  ...props
}: CardProps) {
  const bg = translucent ? 'bg-surface-container-low/90 backdrop-blur-[2px]' : 'bg-surface-container-low';
  const base = `${bg} border border-outline-variant rounded`;

  const variantClasses =
    variant === 'action'
      ? 'p-gutter-lg flex flex-col justify-between gap-gutter-md'
      : variant === 'interactive'
        ? 'p-gutter-md flex flex-col justify-between gap-gutter-sm transition-colors duration-120 ease-out hover:border-primary hover:bg-surface-container'
        : 'p-gutter-lg flex flex-col gap-gutter-md';

  return (
    <article className={`${base} ${variantClasses} ${className}`.trim()} {...props}>
      {children}
    </article>
  );
}

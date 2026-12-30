'use client';

import { cn } from '@/lib/utils.js';

const TONES = {
  neutral: 'border-border bg-muted/70 text-muted-foreground',
  brand: 'border-brand/25 bg-brand/12 text-brand',
  success: 'border-success/25 bg-success/12 text-success',
  warning: 'border-warning/25 bg-warning/12 text-warning',
  danger: 'border-destructive/25 bg-destructive/12 text-destructive',
  outline: 'border-border bg-transparent text-muted-foreground',
};

export function Badge({ className, tone = 'neutral', children, dot = false, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[2px] text-[10.5px] font-medium leading-[1.5]',
        TONES[tone] || TONES.neutral,
        className,
      )}
      {...props}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" /> : null}
      {children}
    </span>
  );
}

export function Chip({ className, children, ...props }) {
  return (
    <span className={cn('orbit-chip', className)} {...props}>
      {children}
    </span>
  );
}

export default Badge;

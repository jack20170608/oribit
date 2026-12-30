'use client';

import { cn } from '@/lib/utils.js';

export function Segmented({ value, options = [], onChange, size = 'md', className, ariaLabel }) {
  const height = size === 'sm' ? 'h-7 text-[11.5px]' : size === 'lg' ? 'h-10 text-[13px]' : 'h-8 text-xs';
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('inline-flex shrink-0 items-center gap-0.5 rounded-[11px] border border-border bg-soft p-0.5', className)}
      style={{ background: 'color-mix(in srgb, var(--card) 65%, transparent)' }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            title={opt.title}
            onClick={() => onChange?.(opt.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[9px] px-2.5 font-medium transition-all duration-150',
              height,
              active
                ? 'bg-[var(--surface-elevated)] text-foreground shadow-sm ring-1 ring-[var(--border)]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {opt.icon}
            {opt.label ? <span>{opt.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export default Segmented;

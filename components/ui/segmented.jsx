'use client';

import { cn } from '@/lib/utils.js';

export function Segmented({ value, options = [], onChange, size = 'md', className, ariaLabel }) {
  const height = size === 'sm' ? 'h-(--row-height) text-sm' : size === 'lg' ? 'h-(--nav-height) text-base' : 'h-(--control-height) text-md';
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('inline-flex shrink-0 items-center gap-0.5 rounded-[7px] border border-border bg-surface p-0.5', className)}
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
              'inline-flex items-center gap-1.5 rounded-[5px] px-2.5 font-medium transition-colors duration-150',
              height,
              active
                ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.12)] ring-1 ring-border'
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

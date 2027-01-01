'use client';

import { cn } from '@/lib/utils.js';

export function Switch({ checked, onChange, disabled = false, label, className, size = 'md' }) {
  const w = size === 'sm' ? 'w-8 h-[18px]' : 'w-9 h-5';
  const knob = size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-40',
        w,
        checked ? 'border-brand/60 bg-brand' : 'border-border bg-muted',
        className,
      )}
    >
      <span
        className={cn(
          'inline-block rounded-full bg-white shadow-sm transition-transform duration-200',
          knob,
          checked ? 'translate-x-[17px]' : 'translate-x-[3px]',
        )}
      />
    </button>
  );
}

export function Spinner({ className, size = 16 }) {
  return (
    <span
      role="status"
      aria-label="加载中"
      className={cn('inline-block animate-spin-slow rounded-full border-2 border-muted-foreground/25 border-t-brand', className)}
      style={{ width: size, height: size }}
    />
  );
}

export function EmptyState({ icon, title, description, action, className, compact = false }) {
  return (
    <div className={cn('orbit-empty-state', compact && 'py-8', className)}>
      {icon ? (
        <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground">
          {icon}
        </div>
      ) : null}
      {title ? <div className="text-base font-semibold text-foreground">{title}</div> : null}
      {description ? <div className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Select({ className, children, ...props }) {
  return (
    <select
      className={cn(
        'orbit-input cursor-pointer appearance-none bg-[length:12px] bg-[right_10px_center] bg-no-repeat pr-8',
        className,
      )}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238d919b' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
      }}
      {...props}
    >
      {children}
    </select>
  );
}

export function Kbd({ children, className }) {
  return <kbd className={cn('kbd-cap', className)}>{children}</kbd>;
}

export function SectionTitle({ children, action, className, sub }) {
  return (
    <div className={cn('mb-3 flex items-end justify-between gap-3', className)}>
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{children}</h2>
        {sub ? <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ToggleChip({ active, onClick, children, className, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 text-xs font-medium transition-colors',
        active
          ? 'border-brand/35 bg-brand/14 text-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
          : 'border-border/80 bg-transparent text-muted-foreground hover:border-foreground/20 hover:bg-accent/55 hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  );
}

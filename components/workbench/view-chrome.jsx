'use client';

import { cn } from '@/lib/utils.js';
import { ModuleIcon } from './module-icons.jsx';

/**
 * Unified full-bleed desktop view header (Linear / Raycast geometry).
 * Every workbench view shares the exact same edge-to-edge height, gutter and hairline divider
 * so switching modules never jumps between centered and full-width layouts.
 */
export function ViewHeader({ module, icon: Icon, title, meta, actions, children, className }) {
  return (
    <header
      className={cn(
        'orbit-view-header flex min-h-[52px] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/80 bg-background px-4 py-2 sm:px-6',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {module ? (
          <ModuleIcon id={module} size="md" />
        ) : Icon ? (
          <Icon className="h-[17px] w-[17px] shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
        ) : null}
        <h1 className="truncate text-lg font-semibold tracking-tight text-foreground">{title}</h1>
        {meta ? (
          <div className="flex min-w-0 items-center gap-2 text-xs tabular-nums text-muted-foreground">
            {meta}
          </div>
        ) : null}
      </div>
      {actions || children ? (
        <div className="flex flex-wrap items-center gap-2">{actions || children}</div>
      ) : null}
    </header>
  );
}

/**
 * Unified full-bleed flat sub-toolbar strip (replaces floating boxed admin-template filter panels).
 */
export function ViewToolbar({ children, className, ...props }) {
  return (
    <section
      className={cn(
        'orbit-view-toolbar flex shrink-0 flex-wrap items-center gap-2 border-b border-border/65 bg-surface/45 px-4 py-2 sm:px-6',
        className,
      )}
      {...props}
    >
      {children}
    </section>
  );
}

'use client';

import { forwardRef } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '@/lib/utils.js';

const VARIANTS = {
  primary:
    'bg-brand text-brand-foreground hover:bg-brand-hover border border-brand/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(0,0,0,0.16)]',
  secondary:
    'bg-surface text-foreground hover:bg-accent border border-border shadow-[inset_0_1px_0_color-mix(in_srgb,var(--foreground)_4%,transparent)]',
  outline: 'bg-card/60 text-foreground border border-border hover:bg-accent',
  ghost: 'bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground border border-transparent',
  subtle: 'bg-brand/12 text-brand hover:bg-brand/20 border border-brand/15',
  destructive: 'bg-destructive/14 text-destructive hover:bg-destructive/24 border border-destructive/25',
  link: 'bg-transparent text-brand hover:underline border border-transparent px-0',
};

const SIZES = {
  xs: 'h-7 px-2 text-sm gap-1 rounded-md',
  sm: 'h-(--row-height) px-2.5 text-md gap-1.5 rounded-md',
  md: 'h-(--control-height) px-3 text-md gap-1.5 rounded-md',
  lg: 'h-(--nav-height) px-4 text-base gap-2 rounded-md',
  icon: 'h-7 w-7 p-0 rounded-md',
  'icon-sm': 'h-6 w-6 p-0 rounded-md',
  'icon-lg': 'h-8 w-8 p-0 rounded-md',
};

export const Button = forwardRef(function Button(
  { className, variant = 'secondary', size = 'md', type = 'button', asChild = false, children, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button';
  const extra = asChild ? {} : { type };
  return (
    <Comp
      ref={ref}
      {...extra}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45',
        VARIANTS[variant] || VARIANTS.secondary,
        SIZES[size] || SIZES.md,
        !size.startsWith('icon') && '[&>svg.lucide]:size-[1.05em]',
        className,
      )}
      {...props}
    >
      {children}
    </Comp>
  );
});

export const IconButton = forwardRef(function IconButton({ className, variant = 'ghost', size = 'icon', ...props }, ref) {
  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      aria-label={props['aria-label'] || props.title || 'icon'}
      className={className}
      {...props}
    />
  );
});

export default Button;

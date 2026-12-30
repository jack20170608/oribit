'use client';

import { forwardRef } from 'react';
import { cn } from '@/lib/utils.js';

export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn('orbit-input', className)} {...props} />;
});

export const Textarea = forwardRef(function Textarea({ className, rows = 4, ...props }, ref) {
  return <textarea ref={ref} rows={rows} className={cn('orbit-input resize-y leading-relaxed', className)} {...props} />;
});

export const Label = ({ className, children, htmlFor, hint, ...props }) => (
  <label htmlFor={htmlFor} className={cn('mb-1.5 flex items-center justify-between gap-2 text-[11.5px] font-medium text-muted-foreground', className)} {...props}>
    <span>{children}</span>
    {hint ? <span className="text-[10.5px] opacity-70">{hint}</span> : null}
  </label>
);

export const Field = ({ label, hint, htmlFor, children, className }) => (
  <div className={cn('w-full', className)}>
    {label ? (
      <Label htmlFor={htmlFor} hint={hint}>
        {label}
      </Label>
    ) : null}
    {children}
  </div>
);

export default Input;

'use client';

import { useRef } from 'react';
import { createPortal } from 'react-dom';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import { X } from 'lucide-react';
import { Button } from './button.jsx';
import { cn } from '@/lib/utils.js';

const WIDTHS = { sm: '380px', md: '540px', lg: '680px', xl: '860px', full: '960px' };

function Portal({ children }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

function focusDataAutofocus(event) {
  const target = event?.currentTarget?.querySelector?.('[data-autofocus]');
  if (target instanceof HTMLElement) {
    event.preventDefault();
    target.focus();
  }
}

/**
 * Radix Dialog primitive restyled with Orbit's frosted popover tokens.
 * The `.orbit-dialog` class centres via the individual `translate` property,
 * so the entrance animation (`transform`) never overrides centring.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  width,
  className,
  bodyClassName,
  closeOnBackdrop = true,
  headerIcon,
}) {
  const ref = useRef(null);
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose?.();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="orbit-overlay animate-fade-in" />
        <DialogPrimitive.Content
          ref={ref}
          aria-describedby={description ? undefined : undefined}
          className={cn('orbit-dialog animate-fade-in', className)}
          style={{ width: `min(${width || WIDTHS[size] || WIDTHS.md}, calc(100vw - 24px))` }}
          onOpenAutoFocus={focusDataAutofocus}
          onPointerDownOutside={(event) => {
            if (!closeOnBackdrop || !onClose) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (!closeOnBackdrop || !onClose) event.preventDefault();
          }}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
            <div className="flex min-w-0 items-start gap-3">
              {headerIcon ? <div className="mt-0.5 shrink-0 text-brand">{headerIcon}</div> : null}
              <div className="min-w-0">
                <DialogPrimitive.Title asChild>
                  <h2 className="truncate text-lg font-semibold tracking-tight">
                    {title || '对话框'}
                  </h2>
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description asChild>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
                  </DialogPrimitive.Description>
                ) : null}
              </div>
            </div>
            {onClose ? (
              <DialogPrimitive.Close asChild>
                <button
                  type="button"
                  aria-label="关闭"
                  className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X size={15} />
                </button>
              </DialogPrimitive.Close>
            ) : null}
          </div>
          <div className={cn('orbit-scroll min-h-0 flex-1 px-5 py-4', bodyClassName)}>{children}</div>
          {footer ? (
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Drawer({ open, onClose, title, description, children, footer, width = 520, className, headerExtra }) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose?.();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="orbit-overlay animate-fade-in" />
        <DialogPrimitive.Content
          className={cn('orbit-drawer animate-slide-right', className)}
          style={{ width: `min(${width}px, calc(100vw - 20px))` }}
          onOpenAutoFocus={focusDataAutofocus}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
            <div className="min-w-0">
              <DialogPrimitive.Title asChild>
                <h2 className="truncate text-lg font-semibold tracking-tight">{title || '侧边面板'}</h2>
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description asChild>
                  <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <div className="flex items-center gap-1">
              {headerExtra}
              {onClose ? (
                <DialogPrimitive.Close asChild>
                  <button
                    type="button"
                    aria-label="关闭"
                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <X size={15} />
                  </button>
                </DialogPrimitive.Close>
              ) : null}
            </div>
          </div>
          <div className="orbit-scroll min-h-0 flex-1 px-5 py-4">{children}</div>
          {footer ? (
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = '确认操作',
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
  busy = false,
}) {
  return (
    <AlertDialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose?.();
      }}
    >
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="orbit-overlay animate-fade-in" />
        <AlertDialogPrimitive.Content
          className="orbit-dialog animate-fade-in"
          style={{ width: 'min(380px, calc(100vw - 24px))' }}
          onOpenAutoFocus={focusDataAutofocus}
        >
          <div className="border-b border-border px-5 py-3.5">
            <AlertDialogPrimitive.Title asChild>
              <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            </AlertDialogPrimitive.Title>
          </div>
          <div className="px-5 py-4">
            <AlertDialogPrimitive.Description asChild>
              <p className="text-base leading-relaxed text-muted-foreground">{description}</p>
            </AlertDialogPrimitive.Description>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            <AlertDialogPrimitive.Cancel asChild>
              <Button variant="ghost" disabled={busy} data-autofocus>
                {cancelLabel}
              </Button>
            </AlertDialogPrimitive.Cancel>
            <AlertDialogPrimitive.Action asChild>
              <Button variant={danger ? 'destructive' : 'primary'} onClick={onConfirm} disabled={busy}>
                {busy ? '处理中…' : confirmLabel}
              </Button>
            </AlertDialogPrimitive.Action>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

export { Portal };

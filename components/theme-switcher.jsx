'use client';

import { useEffect, useRef, useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { THEMES } from '@/lib/themes.js';
import { IconButton } from '@/components/ui/index.js';
import { cn } from '@/lib/utils.js';

/**
 * ThemeSwitcher — popover with the 11 dark / 5 light themes. Each row shows a
 * three-dot palette preview and a check on the active theme. Theme changes are
 * silent (no toast) and applied by the caller's onChange.
 */
export default function ThemeSwitcher({
  theme,
  onChange,
  buttonClassName,
  align = 'right',
  width = 368,
  label = '切换主题',
  buttonLabel = null,
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const groups = [
    { id: 'dark', label: '暗色 11 套' },
    { id: 'light', label: '亮色 5 套' },
  ];

  return (
    <div ref={ref} className="relative shrink-0">
      {buttonLabel ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card/60 px-2.5 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
            open && 'bg-accent text-foreground',
            buttonClassName,
          )}
          aria-label={label}
          title={label}
        >
          <Palette size={14} strokeWidth={1.75} />
          {buttonLabel}
        </button>
      ) : (
        <IconButton
          title={label}
          aria-label={label}
          onClick={() => setOpen((v) => !v)}
          className={cn(open && 'bg-accent text-foreground', buttonClassName)}
        >
          <Palette size={15} strokeWidth={1.75} />
        </IconButton>
      )}

      {open ? (
        <div
          role="menu"
          aria-label="主题切换器"
          className={cn(
            'animate-pop absolute top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-popover/95 p-1.5 shadow-2xl backdrop-blur-md',
            align === 'right' ? 'right-0' : 'left-0',
          )}
          style={{ width }}
        >
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              外观主题
            </span>
            <span className="font-mono text-[10px] text-muted-foreground/70">
              {THEMES.find((t) => t.id === theme)?.name || ''}
            </span>
          </div>
          <div className="orbit-scroll max-h-[360px] pr-0.5">
            {groups.map((group) => (
              <div key={group.id}>
                <div className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/60">
                  {group.label}
                </div>
                <div className="grid grid-cols-2 gap-0.5">
                  {THEMES.filter((t) => t.family === group.id).map((t) => {
                    const active = theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          onChange?.(t.id);
                          setOpen(false);
                        }}
                        title={t.hint}
                        className={cn(
                          'group flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] transition-colors',
                          active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
                        )}
                      >
                        <span
                          className="flex shrink-0 items-center gap-0.5 rounded-[6px] border border-border/70 p-1"
                          style={{ background: t.palette.bg }}
                        >
                          <span className="h-2 w-2 rounded-full" style={{ background: t.palette.surface }} />
                          <span className="h-2 w-2 rounded-full" style={{ background: t.palette.card }} />
                          <span className="h-2 w-2 rounded-full" style={{ background: t.palette.brand }} />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                        {active ? <Check size={12} className="shrink-0 text-brand" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

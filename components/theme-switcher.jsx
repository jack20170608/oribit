'use client';

import { useEffect, useRef, useState } from 'react';
import { Palette, Check, Moon, Sun } from 'lucide-react';
import { THEMES, ACCENTS, FONTS, themeById } from '@/lib/themes.js';
import { IconButton } from '@/components/ui/index.js';
import { cn } from '@/lib/utils.js';

/**
 * ThemeSwitcher — studio popover with 16 themes (11 dark / 5 light),
 * 8 custom accent dots, and 3 global reading font toggles.
 * Theme changes are silent (no toast) and applied by the caller.
 */
export default function ThemeSwitcher({
  theme,
  accent = 'theme',
  font = 'sans',
  onChange,
  onAccentChange,
  onFontChange,
  buttonClassName,
  align = 'right',
  width = 388,
  label = '切换主题',
  buttonLabel = null,
  showCurrentTheme = false,
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const current = themeById(theme);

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
    { id: 'dark', label: '深色极客系 (11)', Icon: Moon },
    { id: 'light', label: '亮色阅读系 (5)', Icon: Sun },
  ];

  const triggerText = buttonLabel || (showCurrentTheme ? (current?.hint?.replace(/^默认 · /, '') || current?.name) : null);

  return (
    <div ref={ref} className="relative shrink-0">
      {triggerText ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-border bg-card/80 px-2.5 text-sm font-medium text-foreground/85 transition-colors hover:border-foreground/20 hover:bg-accent hover:text-foreground',
            open && 'border-brand/40 bg-accent text-foreground',
            buttonClassName,
          )}
          aria-label={label}
          title={label}
        >
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/15"
            style={{ background: 'var(--brand)' }}
          />
          <span className="hidden max-w-[96px] truncate md:inline">{triggerText}</span>
          <Palette size={13} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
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
            'animate-pop absolute top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-popover/96 p-2.5 shadow-2xl backdrop-blur-md',
            align === 'right' ? 'right-0' : 'left-0',
          )}
          style={{ width }}
        >
          <div className="flex items-center justify-between px-1 pb-1.5">
            <span className="text-sm font-semibold text-foreground">主题配色与排版</span>
            <span className="font-mono text-xs text-muted-foreground">{THEMES.length} 套主题</span>
          </div>
          <div className="orbit-scroll max-h-[380px] pr-0.5">
            {groups.map((group) => (
              <div key={group.id} className="mb-2 last:mb-0">
                <div className="flex items-center gap-1.5 px-1 pb-1 pt-1 text-xs font-medium text-muted-foreground">
                  <group.Icon size={11} strokeWidth={1.8} />
                  <span>{group.label}</span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {THEMES.filter((t) => t.family === group.id).map((t) => {
                    const active = theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        aria-label={t.name}
                        onClick={() => {
                          onChange?.(t.id);
                          setOpen(false);
                        }}
                        title={`${t.name} · ${t.hint}`}
                        className={cn(
                          'group flex items-center gap-2 rounded-[8px] border px-2 py-1.5 text-left text-xs transition-colors',
                          active
                            ? 'border-brand/35 bg-brand/12 font-medium text-brand'
                            : 'border-transparent text-foreground/80 hover:border-border/80 hover:bg-accent/70 hover:text-foreground',
                        )}
                      >
                        <span
                          className="flex h-4 w-6 shrink-0 overflow-hidden rounded-[4px] border border-border/80"
                          style={{ background: t.palette.bg }}
                        >
                          <span className="h-full w-1/2" style={{ background: t.palette.surface }} />
                          <span className="h-full w-1/2" style={{ background: t.palette.brand }} />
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

          {onAccentChange ? (
            <div className="mt-2 border-t border-border/80 pt-2">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-xs font-medium text-muted-foreground">自定义强调色 (Accent)</span>
                <button
                  type="button"
                  onClick={() => onAccentChange('theme')}
                  className={cn(
                    'text-xs transition-colors',
                    accent === 'theme' ? 'font-medium text-brand' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  跟随主题
                </button>
              </div>
              <div className="flex items-center justify-between gap-1 px-1">
                {ACCENTS.map((a) => {
                  const selected = (accent || 'theme') === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      title={a.name}
                      aria-label={`强调色：${a.name}`}
                      aria-pressed={selected}
                      onClick={() => onAccentChange(a.id)}
                      className={cn(
                        'relative flex h-6 w-6 items-center justify-center rounded-full transition-transform hover:scale-110',
                        selected && 'ring-2 ring-foreground/70 ring-offset-2 ring-offset-popover',
                      )}
                      style={{
                        background:
                          a.id === 'theme'
                            ? 'conic-gradient(#6366f1, #0ea5e9, #10b981, #f59e0b, #f43f5e, #8b5cf6, #6366f1)'
                            : a.color,
                      }}
                    >
                      {selected ? <Check size={11} strokeWidth={2.6} className="text-white drop-shadow" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {onFontChange ? (
            <div className="mt-2.5 border-t border-border/80 pt-2">
              <div className="mb-1.5 px-1 text-xs font-medium text-muted-foreground">全局阅读字体</div>
              <div className="grid grid-cols-3 gap-1">
                {FONTS.map((f) => {
                  const selected = (font || 'sans') === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onFontChange(f.id)}
                      className={cn(
                        'rounded-[7px] border px-2 py-1.5 text-center text-xs transition-colors',
                        selected
                          ? 'border-brand/35 bg-brand/12 font-semibold text-brand'
                          : 'border-border/70 bg-card/60 text-muted-foreground hover:bg-accent hover:text-foreground',
                      )}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

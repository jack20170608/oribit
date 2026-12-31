'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Portal } from '@/components/ui/dialog.jsx';
import { renderMarkdownCached } from '@/lib/markdown-lexer-cache.js';
import { observeMermaidIn } from '@/components/mermaid-diagram.jsx';
import { hydrateOrbitQueryBlocks } from '@/lib/markdown-render.js';
import { ChevronLeft, ChevronRight, LayoutGrid, X, Maximize2 } from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { cn } from '@/lib/utils.js';

function splitSlides(content) {
  const body = String(content || '').trim();
  if (!body) return [''];
  let slides = body
    .split(/\n\s*---\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (slides.length <= 1) {
    const parts = body
      .split(/\n(?=##\s)/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 1) slides = parts;
  }
  return slides.length ? slides : [''];

  // `---` slides win; otherwise split on level-2 headings.
}

export default function NoteSlidesModal({ open, onClose, title, content }) {
  const { themeFamily, toast } = useWorkbench();
  const slides = useMemo(() => splitSlides(content), [content]);
  const [index, setIndex] = useState(0);
  const [grid, setGrid] = useState(false);
  const [rendered, setRendered] = useState([]);
  const theme = themeFamily === 'light' ? 'light' : 'dark';

  const htmlList = useMemo(
    () =>
      slides.map((slide) => {
        try {
          return renderMarkdownCached(slide);
        } catch {
          return `<pre>${String(slide).replace(/</g, '&lt;')}</pre>`;
        }
      }),
    [slides],
  );

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setGrid(false);
    setRendered(htmlList);
  }, [open, htmlList]);

  const go = useCallback(
    (delta) => {
      setIndex((i) => {
        const next = Math.max(0, Math.min(slides.length - 1, i + delta));
        if (next !== i) setGrid(false);
        return next;
      });
    },
    [slides.length],
  );

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      const target = e.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (typing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (grid) setGrid(false);
        else onClose?.();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        go(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setIndex(slides.length - 1);
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGrid((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, grid, go, onClose, slides.length]);

  // Hydrate current slide (mermaid + orbit-query)
  useEffect(() => {
    if (!open || grid) return undefined;
    const container = document.getElementById('orbit-slide-stage');
    if (!container) return undefined;
    let cancelled = false;
    let cleanup = null;
    const timer = setTimeout(async () => {
      await hydrateOrbitQueryBlocks(container);
      if (cancelled) return;
      const res = observeMermaidIn(container, { theme });
      if (typeof res === 'function') cleanup = res;
    }, 30);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (typeof cleanup === 'function') cleanup();
    };
  }, [open, grid, index, htmlList, theme]);

  if (!open || typeof document === 'undefined') return null;

  const current = htmlList[index] || '';
  const progress = slides.length > 1 ? ((index + 1) / slides.length) * 100 : 100;

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`幻灯片演示：${title || '未命名笔记'}`}
        data-theme="linear-dark"
        data-theme-family="dark"
        className="animate-fade-in fixed inset-0 z-[80] flex flex-col overflow-hidden bg-background text-foreground"
        style={{
          background:
            'radial-gradient(1100px 520px at 15% -10%, color-mix(in srgb, var(--brand) 16%, transparent), transparent 60%), radial-gradient(900px 500px at 95% 110%, color-mix(in srgb, var(--brand) 8%, transparent), transparent 60%), var(--background)',
        }}
      >
        <div className="flex h-12 shrink-0 items-center gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2 text-[12px] font-medium text-muted-foreground">
            <Maximize2 size={14} className="text-brand" />
            <span className="max-w-[40vw] truncate">{title || '未命名笔记'}</span>
            <span className="rounded-full border border-border/70 bg-card/60 px-2 py-0.5 text-[11px] tabular-nums">
              {index + 1} / {slides.length}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => setGrid((v) => !v)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] transition-colors',
                grid ? 'bg-brand/15 text-brand' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
              title="网格缩略图 (G)"
            >
              <LayoutGrid size={13} /> 总览
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="退出演示"
              title="退出演示 (Esc)"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="h-[2px] w-full shrink-0 bg-border/50">
          <div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>

        {grid ? (
          <div className="orbit-scroll min-h-0 flex-1 px-4 py-5 sm:px-6" onClick={() => setGrid(false)}>
            <div className="mx-auto grid max-w-[1300px] grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {htmlList.map((html, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIndex(i);
                    setGrid(false);
                  }}
                  className={cn(
                    'group flex aspect-[16/10] flex-col overflow-hidden rounded-2xl border bg-card text-left transition-all hover:-translate-y-0.5 hover:border-brand/40',
                    i === index ? 'border-brand/60 ring-2 ring-brand/20' : 'border-border',
                  )}
                >
                  <div className="flex items-center justify-between border-b border-border/70 px-3 py-2 text-[11px] text-muted-foreground">
                    <span>第 {i + 1} 页</span>
                    {i === index ? <span className="rounded-full bg-brand/15 px-1.5 py-0.5 text-brand">当前</span> : null}
                  </div>
                  <div
                    className="md-preview pointer-events-none min-h-0 flex-1 overflow-hidden p-4 text-[11px] leading-snug"
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="relative min-h-0 flex-1">
              <div className="orbit-scroll h-full w-full px-5 py-6 sm:px-10 lg:px-16">
                <div
                  id="orbit-slide-stage"
                  key={index}
                  className="animate-rise md-preview mx-auto min-h-[68vh] max-w-5xl rounded-2xl border border-border bg-card/90 px-8 py-10 text-[17px] leading-[1.75] shadow-2xl sm:px-10"
                  style={{ fontSize: 'clamp(16px, 1.45vw, 22px)', lineHeight: 1.75 }}
                  dangerouslySetInnerHTML={{ __html: current }}
                />
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-center gap-3 px-4 pb-5 pt-2">
              <button
                type="button"
                onClick={() => go(-1)}
                disabled={index === 0}
                aria-label="上一页"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-card/60 text-foreground transition-colors hover:border-brand/40 hover:text-brand disabled:opacity-30"
              >
                <ChevronLeft size={17} />
              </button>
              <div className="flex items-center gap-1.5">
                {slides.length <= 24 ? (
                  slides.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`第 ${i + 1} 页`}
                      onClick={() => setIndex(i)}
                      className={cn(
                        'h-1.5 rounded-full transition-all',
                        i === index ? 'w-5 bg-brand' : 'w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/60',
                      )}
                    />
                  ))
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    {index + 1} / {slides.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => go(1)}
                disabled={index === slides.length - 1}
                aria-label="下一页"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-card/60 text-foreground transition-colors hover:border-brand/40 hover:text-brand disabled:opacity-30"
              >
                <ChevronRight size={17} />
              </button>
            </div>
            <div className="pointer-events-none absolute bottom-4 right-5 hidden items-center gap-2 text-[11px] text-muted-foreground lg:flex">
              <span className="orbit-kbd">←</span>
              <span className="orbit-kbd">→</span>
              <span>翻页</span>
              <span className="orbit-kbd">G</span>
              <span>总览</span>
              <span className="orbit-kbd">Esc</span>
              <span>退出</span>
            </div>
          </>
        )}
      </div>
    </Portal>
  );
}

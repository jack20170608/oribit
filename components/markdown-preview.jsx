'use client';

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { renderMarkdownCached } from '@/lib/markdown-lexer-cache.js';
import { hydrateOrbitQueryBlocks } from '@/lib/markdown-render.js';
import { observeMermaidIn } from './mermaid-diagram.jsx';
import { Portal } from '@/components/ui/dialog.jsx';
import { downloadBlob } from '@/lib/api.js';

function downloadSvgAsPng(svgHtml, name = 'mermaid') {
  try {
    const blob = new Blob([svgHtml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 500) * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--background').trim() || 'Canvas';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((out) => {
        if (out) downloadBlob(out, `${name}.png`, 'image/png');
      }, 'image/png');
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  } catch {
    /* ignore */
  }
}

/**
 * High-performance preview: cached Markdown HTML, lazy Mermaid (with z-80
 * lightbox + PNG export), orbit-query hydration, wikilink / folder-chip
 * navigation, editable checklists and code copy buttons.
 */
const MarkdownPreview = forwardRef(function MarkdownPreview(
  {
    content = '',
    noteTitles = [],
    onWikilink,
    onFolder,
    onScrollRatio,
    onScrollInfo,
    onToggleTask,
    theme = 'dark',
    className = '',
    emptyText = '还没有内容，切回编辑模式开始写作吧。',
  },
  ref,
) {
  const containerRef = useRef(null);
  const onScrollRatioRef = useRef(onScrollRatio);
  const onScrollInfoRef = useRef(onScrollInfo);
  const onWikilinkRef = useRef(onWikilink);
  const onFolderRef = useRef(onFolder);
  const onToggleTaskRef = useRef(onToggleTask);
  onScrollRatioRef.current = onScrollRatio;
  onScrollInfoRef.current = onScrollInfo;
  onWikilinkRef.current = onWikilink;
  onFolderRef.current = onFolder;
  onToggleTaskRef.current = onToggleTask;
  const [lightbox, setLightbox] = useState(null);

  const html = useMemo(() => {
    try {
      return renderMarkdownCached(content, { noteTitles });
    } catch (err) {
      return `<div class="callout" data-callout="danger"><div class="callout-title">渲染失败</div><div class="callout-body"><p>${String(err?.message || err).replace(/</g, '&lt;')}</p></div></div>`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, noteTitles]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToRatio: (ratio) => {
        const el = containerRef.current;
        if (!el) return;
        const max = el.scrollHeight - el.clientHeight;
        if (max > 0) el.scrollTop = Math.max(0, Math.min(1, ratio)) * max;
      },
      getScrollRatio: () => {
        const el = containerRef.current;
        if (!el) return 0;
        const max = el.scrollHeight - el.clientHeight;
        return max > 0 ? el.scrollTop / max : 0;
      },
      getContainer: () => containerRef.current,
    }),
    [],
  );

  // Hydrate dynamic blocks / mermaid / interactive checkboxes after each render.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    let cleanupMermaid = null;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      // Enable task checkboxes and index them for markdown toggle callbacks.
      el.querySelectorAll('input[type="checkbox"]').forEach((box, index) => {
        box.disabled = false;
        box.dataset.taskIndex = String(index);
        box.style.cursor = 'pointer';
      });
      await hydrateOrbitQueryBlocks(el);
      if (cancelled) return;
      const res = observeMermaidIn(el, { theme });
      if (typeof res === 'function') cleanupMermaid = res;
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (typeof cleanupMermaid === 'function') cleanupMermaid();
    };
  }, [html, theme]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const onScroll = () => {
      const max = el.scrollHeight - el.clientHeight;
      const ratio = max > 0 ? el.scrollTop / max : 0;
      onScrollRatioRef.current?.(ratio);
      if (onScrollInfoRef.current) {
        const headings = el.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]');
        let activeHeadingId = '';
        const threshold = el.scrollTop + 60;
        for (const h of headings) {
          if (h.offsetTop <= threshold) activeHeadingId = h.id;
          else break;
        }
        if (!activeHeadingId && headings.length) activeHeadingId = headings[0].id;
        onScrollInfoRef.current({ ratio, activeHeadingId, scrollable: max > 24 });
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!lightbox) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const handleClick = (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const copyBtn = target.closest('.code-block-copy');
    if (copyBtn) {
      const pre = copyBtn.closest('.code-block')?.querySelector('pre');
      const text = pre?.textContent || '';
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          const old = copyBtn.textContent;
          copyBtn.textContent = '已复制';
          setTimeout(() => {
            copyBtn.textContent = old || '复制';
          }, 1400);
        });
      }
      return;
    }
    const link = target.closest('a.wikilink, a[data-wikilink]');
    if (link) {
      e.preventDefault();
      const title = link.getAttribute('data-wikilink') || '';
      const heading = link.getAttribute('data-wikilink-heading') || '';
      if (onWikilinkRef.current) onWikilinkRef.current(title, heading);
      return;
    }
    const folderLink = target.closest('a[href^="orbit://folder/"]');
    if (folderLink) {
      e.preventDefault();
      const id = folderLink.getAttribute('href').slice('orbit://folder/'.length);
      if (onFolderRef.current) onFolderRef.current(id);
      return;
    }
    const mermaidBox = target.closest('.mermaid-block');
    if (mermaidBox) {
      const svg = mermaidBox.querySelector('svg');
      if (svg) setLightbox({ kind: 'mermaid', svg: svg.outerHTML, title: 'Mermaid 图表' });
      return;
    }
    const img = target.closest('img');
    if (img && img.getAttribute('src') && !target.closest('a')) {
      const src = img.getAttribute('src');
      const alt = img.getAttribute('alt') || '图片预览';
      setLightbox({ kind: 'image', src, alt, title: alt });
    }
  };

  const handleChange = (e) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.type !== 'checkbox') return;
    const idx = Number(target.dataset.taskIndex);
    if (Number.isFinite(idx)) onToggleTaskRef.current?.(idx, target.checked);
  };

  return (
    <>
      <div
        ref={containerRef}
        className={`md-preview orbit-scroll h-full min-h-0 overflow-y-auto ${className}`}
        onClick={handleClick}
        onChange={handleChange}
      >
        {content && content.trim() ? (
          <div dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <div className="orbit-empty-state">
            <div className="text-xs">{emptyText}</div>
          </div>
        )}
      </div>

      {lightbox && typeof document !== 'undefined' ? (
        <Portal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lightbox.kind === 'image' ? `图片预览：${lightbox.title}` : 'Mermaid 图表预览'}
            className="animate-fade-in fixed inset-0 z-[80] flex flex-col bg-background/92 backdrop-blur-md"
            onClick={() => setLightbox(null)}
          >
            <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4" onClick={(e) => e.stopPropagation()}>
              <span className="min-w-0 flex-1 truncate text-md font-semibold text-foreground">
                {lightbox.title || (lightbox.kind === 'image' ? '图片预览' : 'Mermaid 图表')}
              </span>
              {lightbox.kind === 'image' ? (
                <a
                  href={lightbox.src}
                  download={lightbox.alt || 'image'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-(--row-height) items-center gap-1.5 rounded-md border border-border px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <Download size={12} strokeWidth={1.75} /> 下载原图
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => downloadSvgAsPng(lightbox.svg, 'orbit-mermaid')}
                  className="inline-flex h-(--row-height) items-center gap-1.5 rounded-md border border-border px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <Download size={12} strokeWidth={1.75} /> 下载 PNG
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="inline-flex h-(--row-height) items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X size={13} strokeWidth={1.75} /> 关闭
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center p-6" onClick={(e) => e.stopPropagation()}>
              {lightbox.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={lightbox.src}
                  alt={lightbox.alt}
                  className="max-h-[82vh] max-w-[92vw] rounded-xl border border-border bg-card object-contain shadow-2xl"
                />
              ) : (
                <div
                  className="max-h-full max-w-full overflow-auto rounded-xl border border-border bg-card p-6 shadow-2xl [&_svg]:max-h-[76vh] [&_svg]:w-auto [&_svg]:max-w-full"
                  dangerouslySetInnerHTML={{ __html: lightbox.svg }}
                />
              )}
            </div>
          </div>
        </Portal>
      ) : null}
    </>
  );
});

export default MarkdownPreview;

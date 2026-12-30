'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Folder,
  Info,
  Link2,
  ListTree,
  Lock,
  Pin,
  X,
} from 'lucide-react';
import { renderMarkdown, extractToc, hydrateOrbitQueryBlocks } from '@/lib/markdown-render.js';
import { renderMermaidIn } from '@/components/mermaid-diagram.jsx';
import { formatDate } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';
import { GardenMark, SERIF } from './garden-cards.jsx';

/* -------------------------------------------------------------------------- */
/*  Constants                                                                  */
/* -------------------------------------------------------------------------- */

const WIDTH_STORAGE_KEY = 'orbit:garden:reader-width';
const FONT_STORAGE_KEY = 'orbit:garden:reader-font';

const WIDTH_ORDER = ['narrow', 'medium', 'wide'];
const WIDTHS = {
  narrow: { label: '标准', px: 720, title: '标准 · 约 720px' },
  medium: { label: '宽屏', px: 860, title: '宽屏 · 约 860px' },
  wide: { label: '极宽', px: 1040, title: '极宽 · 约 1040px' },
};

const FONT_ORDER = ['sm', 'md', 'lg'];
const FONTS = {
  sm: { label: 'S', px: 15, title: '小号正文' },
  md: { label: 'M', px: 16.5, title: '标准正文' },
  lg: { label: 'L', px: 18.5, title: '大号正文' },
};

/** Scoped editorial typography for the reading surface (overrides .md-preview locally). */
const READER_CSS = `
.garden-prose {
  font-family: var(--font-content-serif);
  line-height: 1.9;
  color: var(--foreground);
  overflow-wrap: anywhere;
}
.garden-prose > :first-child { margin-top: 0; }
.garden-prose p { margin: 1em 0; }
.garden-prose h1,
.garden-prose h2,
.garden-prose h3,
.garden-prose h4,
.garden-prose h5,
.garden-prose h6 {
  font-family: var(--font-content-serif);
  letter-spacing: -0.012em;
  scroll-margin-top: 96px;
}
.garden-prose h2 {
  border-bottom-color: color-mix(in srgb, var(--border) 60%, transparent);
  padding-bottom: 0.35em;
}
.garden-prose blockquote {
  font-family: var(--font-content-serif);
}
.garden-prose img {
  display: block;
  margin: 1.5em auto;
}
.garden-prose hr {
  width: 56%;
  margin: 2.4em auto;
  border-top-color: var(--border);
}
.garden-prose .code-block-copy { cursor: pointer; }
.garden-prose .mermaid-block,
.garden-prose div.mermaid { background: var(--card); }
.garden-prose .wikilink:focus-visible,
.garden-prose a:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
  border-radius: 4px;
}
`;

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function readStored(key, allowed, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const value = window.localStorage.getItem(key);
    return value && allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable (private mode); the session state still works */
  }
}

function seriesKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function normalizeTitle(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

/** Copy helper that also works on non-secure origins (e.g. a LAN address). */
async function copyToClipboard(text) {
  if (typeof window === 'undefined' || !text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to the legacy path */
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Side panel (TOC / series chapters)                                         */
/* -------------------------------------------------------------------------- */

function ReaderSidePanel({
  panelTab,
  onPanelTab,
  toc,
  activeHeading,
  onHeading,
  seriesName,
  chapters,
  currentId,
  onOpenNote,
  className,
}) {
  return (
    <div
      className={cn('flex min-h-0 flex-col overflow-hidden rounded-2xl border', className)}
      style={{ borderColor: 'var(--border)', background: 'var(--card)' }}
    >
      <div
        className="flex shrink-0 items-center gap-1 border-b p-1.5"
        style={{ borderColor: 'var(--border)' }}
        role="tablist"
        aria-label="阅读导航"
      >
        <button
          type="button"
          role="tab"
          aria-selected={panelTab === 'toc'}
          onClick={() => onPanelTab('toc')}
          className={cn(
            'inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
            panelTab === 'toc' ? 'bg-brand/12 text-brand' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
          )}
        >
          <ListTree size={13} aria-hidden="true" />
          目录
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={panelTab === 'series'}
          onClick={() => onPanelTab('series')}
          className={cn(
            'inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
            panelTab === 'series' ? 'bg-brand/12 text-brand' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
          )}
        >
          <BookOpen size={13} aria-hidden="true" />
          系列
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {panelTab === 'toc' ? (
          toc.length ? (
            <nav aria-label="文章目录">
              <ol className="space-y-0.5">
                {toc.map((item, idx) => {
                  const depth = Math.min(Math.max((Number(item.depth) || 1) - 1, 0), 3);
                  const active = activeHeading === item.id;
                  return (
                    <li key={`${item.id}-${idx}`} className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onHeading(item.id)}
                        aria-current={active ? 'location' : undefined}
                        className={cn(
                          'flex w-full min-w-0 items-start gap-2 rounded-lg py-1.5 pr-2 text-left text-[12.5px] leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
                          active ? 'bg-brand/10 font-medium text-brand' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                        )}
                        style={{ paddingLeft: 8 + depth * 12 }}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-[7px] h-1 w-1 shrink-0 rounded-full',
                            active ? 'bg-brand' : 'bg-current opacity-30',
                          )}
                        />
                        <span className="min-w-0 break-words">{item.text}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>
          ) : (
            <p className="px-3 py-4 text-[12px] leading-relaxed text-muted-foreground">
              这篇文章没有小标题，直接向下阅读即可。
            </p>
          )
        ) : chapters.length ? (
          <nav aria-label="系列章节">
            <div className="px-2 pb-2 pt-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">专题</div>
              <div className="mt-0.5 break-words text-[13.5px] font-semibold leading-snug text-foreground" style={SERIF}>
                {seriesName || '未命名专题'}
              </div>
            </div>
            <ol className="space-y-0.5">
              {chapters.map((chapter, idx) => {
                const active = chapter.id === currentId;
                const order = chapter.seriesOrder ?? idx + 1;
                return (
                  <li key={chapter.id} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!active) onOpenNote?.(chapter.id);
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex w-full min-w-0 items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
                        active ? 'bg-brand/10' : 'hover:bg-surface',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-[2px] w-5 shrink-0 text-right font-mono text-[10.5px] tabular-nums',
                          active ? 'text-brand' : 'text-muted-foreground/65',
                        )}
                        aria-hidden="true"
                      >
                        {String(order).padStart(2, '0')}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 flex-1 break-words text-[12.5px] leading-snug',
                          active ? 'font-medium text-brand' : 'text-foreground/80',
                        )}
                      >
                        {chapter.title || '未命名章节'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : (
          <p className="px-3 py-4 text-[12px] leading-relaxed text-muted-foreground">
            这篇文章还没有归入任何专题。
          </p>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Reader                                                                     */
/* -------------------------------------------------------------------------- */

export default function GardenArticleReader({
  note,
  notes = [],
  series = [],
  folders = [],
  author = '',
  noteTitles = [],
  themeFamily = 'dark',
  includePrivate = false,
  initialPanel = 'toc',
  onClose,
  onOpenNote,
  onBackToList,
  onTagClick,
}) {
  const scrollerRef = useRef(null);
  const bodyRef = useRef(null);
  const closeRef = useRef(null);
  const restoreFocusRef = useRef(null);
  const rafRef = useRef(0);

  const [widthKey, setWidthKey] = useState(() => readStored(WIDTH_STORAGE_KEY, WIDTH_ORDER, 'medium'));
  const [fontKey, setFontKey] = useState(() => readStored(FONT_STORAGE_KEY, FONT_ORDER, 'md'));
  const [panelTab, setPanelTab] = useState(initialPanel === 'series' ? 'series' : 'toc');
  const [panelOpen, setPanelOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [activeHeading, setActiveHeading] = useState('');
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState(null);

  /* ------------------------------ derived data ---------------------------- */

  // The reader header already prints the title; drop a duplicated leading H1.
  const displayContent = useMemo(() => {
    const raw = note?.content || '';
    const match = /^\s*#\s+(.+?)\s*\r?\n/.exec(raw);
    if (match && match[1].trim().toLowerCase() === String(note?.title || '').trim().toLowerCase()) {
      return raw.slice(match[0].length);
    }
    return raw;
  }, [note]);

  const rendered = useMemo(() => {
    if (!note) return { html: '', error: '' };
    try {
      return { html: renderMarkdown(displayContent, { noteTitles }), error: '' };
    } catch {
      return { html: '', error: '正文渲染失败，请稍后重试，或回到工作台查看这篇笔记。' };
    }
  }, [note, noteTitles, displayContent]);

  const toc = useMemo(() => {
    if (!note) return [];
    try {
      return extractToc(displayContent, { maxDepth: 3 }) || [];
    } catch {
      return [];
    }
  }, [note]);

  const folderPath = useMemo(() => {
    if (!note?.folderId) return '';
    return folders.find((item) => item.id === note.folderId)?.path || '';
  }, [note, folders]);

  const seriesInfo = useMemo(() => {
    if (!note) return { name: '', chapters: [], order: null, inSeries: false };
    let matched = series.find((item) => (item.notes || []).some((chapter) => chapter.id === note.id));
    if (!matched && note.series) {
      matched = series.find((item) => seriesKey(item.name) === seriesKey(note.series));
    }
    const chapters = (matched?.notes || [])
      .slice()
      .sort((a, b) => (a.seriesOrder ?? 9999) - (b.seriesOrder ?? 9999));
    const index = chapters.findIndex((chapter) => chapter.id === note.id);
    return {
      name: matched?.name || note.series || '',
      chapters: index >= 0 ? chapters : [],
      order: index >= 0 ? chapters[index].seriesOrder ?? index + 1 : note.seriesOrder ?? null,
      inSeries: index >= 0,
    };
  }, [note, series]);

  const panelChapters = useMemo(() => {
    if (seriesInfo.chapters.length) return seriesInfo.chapters;
    if (!note) return [];
    if (note.series) return [{ id: note.id, title: note.title || '未命名文章', seriesOrder: note.seriesOrder ?? null }];
    return [];
  }, [seriesInfo, note]);

  const { prevNote, nextNote } = useMemo(() => {
    if (!note) return { prevNote: null, nextNote: null };
    if (seriesInfo.inSeries) {
      const idx = seriesInfo.chapters.findIndex((chapter) => chapter.id === note.id);
      return {
        prevNote: idx > 0 ? seriesInfo.chapters[idx - 1] : null,
        nextNote: idx >= 0 && idx < seriesInfo.chapters.length - 1 ? seriesInfo.chapters[idx + 1] : null,
      };
    }
    const ordered = (notes || [])
      .slice()
      .sort((a, b) => (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0));
    const idx = ordered.findIndex((item) => item.id === note.id);
    return {
      prevNote: idx > 0 ? ordered[idx - 1] : null,
      nextNote: idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null,
    };
  }, [note, notes, seriesInfo]);

  /* ------------------------------- callbacks ------------------------------ */

  const showNotice = useCallback((message) => {
    setNotice({ id: `${Date.now()}-${Math.random()}`, message });
  }, []);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max > 8 ? Math.min(100, Math.max(0, (el.scrollTop / max) * 100)) : 100;
    setProgress(Math.round(pct));

    const body = bodyRef.current;
    if (!body) return;
    const headings = body.querySelectorAll('h1[id], h2[id], h3[id]');
    let current = '';
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top - 128 <= 0) current = heading.id;
      else break;
    }
    setActiveHeading((prev) => (prev === current ? prev : current));
  }, []);

  const handleScroll = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = 0;
      updateScrollState();
    });
  }, [updateScrollState]);

  const findHeading = useCallback((id) => {
    const body = bodyRef.current;
    if (!body) return null;
    const candidates = body.querySelectorAll('[id]');
    for (const el of candidates) {
      if (el.id === id) return el;
    }
    return null;
  }, []);

  const goToHeading = useCallback(
    (id) => {
      const el = findHeading(id);
      if (!el) return;
      setPanelOpen(false);
      setActiveHeading(id);
      el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    },
    [findHeading],
  );

  const handleBodyClick = useCallback(
    (event) => {
      const start = event.target instanceof Element ? event.target : null;
      if (!start) return;

      const copyBtn = start.closest('.code-block-copy');
      if (copyBtn) {
        const code = copyBtn.closest('.code-block')?.querySelector('pre code');
        const text = code?.textContent || '';
        if (!text) return;
        const previous = copyBtn.textContent;
        copyToClipboard(text).then((ok) => {
          if (!ok) {
            showNotice('复制失败，请手动选择代码。');
            return;
          }
          copyBtn.textContent = '已复制';
          window.setTimeout(() => {
            copyBtn.textContent = previous || '复制';
          }, 1500);
        });
        return;
      }

      const wikilink = start.closest('.wikilink');
      if (wikilink) {
        event.preventDefault();
        const title = (wikilink.getAttribute('data-wikilink') || '').trim();
        const target = (notes || []).find((item) => normalizeTitle(item.title) === normalizeTitle(title));
        if (target) onOpenNote?.(target.id);
        else showNotice(`没有找到与「${title}」对应的公开文章`);
        return;
      }

      const anchor = start.closest('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (href.startsWith('orbit://folder/')) {
        event.preventDefault();
        showNotice('目录索引请回到 Orbit 工作台查看');
        return;
      }
      if (href === '#' || href === '') event.preventDefault();
    },
    [notes, onOpenNote, showNotice],
  );

  const copyLink = useCallback(async () => {
    if (!note || typeof window === 'undefined') return;
    const params = new URLSearchParams();
    if (includePrivate) params.set('private', '1');
    params.set('post', note.id);
    const url = `${window.location.origin}/showcase?${params.toString()}`;
    const ok = await copyToClipboard(url);
    if (!ok) {
      showNotice('复制失败，请手动复制地址栏中的链接。');
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }, [note, includePrivate, showNotice]);

  /* -------------------------------- effects ------------------------------- */

  useEffect(() => {
    writeStored(WIDTH_STORAGE_KEY, widthKey);
  }, [widthKey]);

  useEffect(() => {
    writeStored(FONT_STORAGE_KEY, fontKey);
  }, [fontKey]);

  // Focus management: remember the trigger, focus the close button, restore on close.
  useEffect(() => {
    restoreFocusRef.current = typeof document !== 'undefined' ? document.activeElement : null;
    const timer = window.setTimeout(() => {
      try {
        closeRef.current?.focus({ preventScroll: true });
      } catch {
        closeRef.current?.focus();
      }
    }, 30);
    return () => {
      window.clearTimeout(timer);
      const previous = restoreFocusRef.current;
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
        try {
          previous.focus({ preventScroll: true });
        } catch {
          /* element may have been removed */
        }
      }
    };
  }, []);

  // Keyboard: Esc closes the panel / reader, ← → move through prev / next.
  useEffect(() => {
    function onKeyDown(event) {
      if (event.defaultPrevented) return;
      const target = event.target;
      const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
      const typing =
        tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable);
      if (typing) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        if (panelOpen) {
          setPanelOpen(false);
          return;
        }
        onClose?.();
        return;
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const destination = event.key === 'ArrowLeft' ? prevNote : nextNote;
        if (destination) {
          event.preventDefault();
          onOpenNote?.(destination.id);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panelOpen, onClose, onOpenNote, prevNote, nextNote]);

  // A new article: back to the top, clear transient UI.
  useEffect(() => {
    const el = scrollerRef.current;
    if (el) el.scrollTop = 0;
    setProgress(0);
    setActiveHeading('');
    setPanelOpen(false);
    setNotice(null);
    setCopied(false);
  }, [note?.id]);

  // After every render of the body: hydrate diagrams / dynamic blocks.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return undefined;

    const queryBlocks = body.querySelectorAll('[data-orbit-query]');
    if (queryBlocks.length) {
      if (includePrivate) {
        // Local preview only: dynamic queries are safe to execute on the loopback server.
        hydrateOrbitQueryBlocks(body).catch(() => {});
      } else {
        queryBlocks.forEach((el) => {
          el.dataset.hydrated = '1';
          el.innerHTML =
            '<div style="padding:12px 14px;font-size:12px;line-height:1.6;color:var(--muted-foreground)">动态查询结果仅在工作台中显示。</div>';
        });
      }
    }

    renderMermaidIn(body, { theme: themeFamily === 'light' ? 'light' : 'dark' }).catch(() => {});

    const raf = window.requestAnimationFrame(() => updateScrollState());
    return () => window.cancelAnimationFrame(raf);
  }, [rendered.html, themeFamily, includePrivate, note?.id, updateScrollState]);

  // Auto-dismiss inline notices.
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Keep the progress bar honest when the window is resized / rotated.
  useEffect(() => {
    const onResize = () => updateScrollState();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [updateScrollState]);

  if (!note) return null;

  const widthPx = WIDTHS[widthKey].px;
  const fontPx = FONTS[fontKey].px;
  const tags = Array.isArray(note.tags) ? note.tags : [];
  const chapterLabel = seriesInfo.order ?? null;
  const labelPrev = seriesInfo.inSeries ? '上一章' : '上一篇';
  const labelNext = seriesInfo.inSeries ? '下一章' : '下一篇';

  return (
    <div
      ref={scrollerRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="garden-reader-title"
      className="fixed inset-0 z-[120] overflow-x-hidden overflow-y-auto overscroll-contain"
      style={{ background: 'var(--background)', color: 'var(--foreground)' }}
      onScroll={handleScroll}
    >
      <style>{READER_CSS}</style>

      {/* ------------------------------ top bar ------------------------------ */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          borderColor: 'color-mix(in srgb, var(--border) 80%, transparent)',
          background: 'color-mix(in srgb, var(--background) 88%, transparent)',
          backdropFilter: 'saturate(1.3) blur(18px)',
          WebkitBackdropFilter: 'saturate(1.3) blur(18px)',
        }}
      >
        <div className="mx-auto flex h-14 w-full max-w-[1420px] items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-5 lg:px-8">
          <button
            ref={closeRef}
            type="button"
            onClick={() => onClose?.()}
            aria-label="关闭阅读器，返回列表"
            title="关闭（Esc）"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-surface text-foreground transition-colors hover:border-brand/50 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <ArrowLeft size={17} aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="hidden min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
              {folderPath ? (
                <>
                  <Folder size={11} className="shrink-0" aria-hidden="true" />
                  <span className="max-w-[38%] truncate">{folderPath}</span>
                </>
              ) : null}
              {folderPath && seriesInfo.name ? (
                <span className="shrink-0 text-muted-foreground/40" aria-hidden="true">
                  /
                </span>
              ) : null}
              {seriesInfo.name ? (
                <>
                  <BookOpen size={11} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 truncate">{seriesInfo.name}</span>
                </>
              ) : null}
              {!folderPath && !seriesInfo.name ? <span>文章</span> : null}
            </div>
            <div className="truncate text-[13px] font-medium text-foreground" style={SERIF}>
              {note.title || '未命名文章'}
            </div>
          </div>

          {/* font size */}
          <div
            className="hidden shrink-0 items-center rounded-lg border border-border/70 bg-surface p-0.5 sm:flex"
            role="group"
            aria-label="正文字号"
          >
            {FONT_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFontKey(key)}
                aria-pressed={fontKey === key}
                title={FONTS[key].title}
                className={cn(
                  'h-7 w-7 rounded-md text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
                  fontKey === key ? 'bg-brand/15 text-brand' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {FONTS[key].label}
              </button>
            ))}
          </div>

          {/* reading width */}
          <div
            className="hidden shrink-0 items-center rounded-lg border border-border/70 bg-surface p-0.5 md:flex"
            role="group"
            aria-label="阅读栏宽"
          >
            {WIDTH_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setWidthKey(key)}
                aria-pressed={widthKey === key}
                title={WIDTHS[key].title}
                className={cn(
                  'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
                  widthKey === key ? 'bg-brand/15 text-brand' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {WIDTHS[key].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={copyLink}
            aria-label={copied ? '链接已复制' : '复制本文链接'}
            title={copied ? '链接已复制' : '复制本文链接'}
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
              copied
                ? 'border-brand/40 bg-brand/12 text-brand'
                : 'border-border/70 bg-surface text-muted-foreground hover:border-brand/50 hover:text-foreground',
            )}
          >
            {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            aria-label="打开目录与系列"
            title="目录与系列"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-surface text-muted-foreground transition-colors hover:border-brand/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 lg:hidden"
          >
            <ListTree size={15} aria-hidden="true" />
          </button>
        </div>

        <div
          role="progressbar"
          aria-label="阅读进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="absolute inset-x-0 bottom-0 h-[2px]"
          style={{ background: 'color-mix(in srgb, var(--border) 45%, transparent)' }}
        >
          <div
            className="h-full"
            style={{
              width: `${progress}%`,
              background: 'var(--brand)',
              transition: 'width 120ms linear',
            }}
          />
        </div>
      </header>

      {/* ------------------------------ content ----------------------------- */}
      <div className="mx-auto w-full max-w-[1420px] px-4 pb-20 pt-8 sm:px-6 sm:pt-12 lg:px-8">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_264px] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_280px] xl:gap-14">
          <main className="min-w-0">
            <article className="mx-auto w-full min-w-0" style={{ maxWidth: widthPx }}>
              <header>
                <div className="flex flex-wrap items-center gap-2">
                  {seriesInfo.name ? (
                    <>
                      <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-brand/25 bg-brand/10 px-2.5 py-1 text-[11px] font-medium text-brand">
                        <BookOpen size={11} className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{seriesInfo.name}</span>
                      </span>
                      {chapterLabel !== null ? (
                        <span className="rounded-full border border-border/80 bg-surface px-2.5 py-1 text-[11px] text-muted-foreground">
                          第 {chapterLabel} 章
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="rounded-full border border-border/80 bg-surface px-2.5 py-1 text-[11px] text-muted-foreground">
                      随笔
                    </span>
                  )}
                  {note.pinned ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand/10 px-2.5 py-1 text-[11px] font-medium text-brand">
                      <Pin size={11} className="fill-current" aria-hidden="true" />
                      置顶
                    </span>
                  ) : null}
                  {note.isPublic === false ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-muted-foreground">
                      <Lock size={11} aria-hidden="true" />
                      私密草稿
                    </span>
                  ) : null}
                </div>

                <h1
                  id="garden-reader-title"
                  className="mt-5 break-words text-balance text-[30px] font-semibold leading-[1.16] tracking-[-0.02em] text-foreground sm:text-[40px] lg:text-[46px]"
                  style={SERIF}
                >
                  {note.title || '未命名文章'}
                </h1>

                {note.excerpt ? (
                  <p className="mt-4 max-w-[62ch] break-words text-[14.5px] leading-[1.8] text-muted-foreground sm:text-[15.5px]">
                    {note.excerpt}
                  </p>
                ) : null}

                <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-muted-foreground">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <GardenMark size={20} className="text-foreground/70" />
                    <span className="max-w-full truncate font-medium text-foreground/85">{author || 'Orbit'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <CalendarDays size={13} aria-hidden="true" />
                    {formatDate(note.updatedAt)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={13} aria-hidden="true" />
                    {note.readingMinutes || 1} 分钟阅读
                  </span>
                  {folderPath ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Folder size={13} className="shrink-0" aria-hidden="true" />
                      <span className="max-w-[240px] truncate">{folderPath}</span>
                    </span>
                  ) : null}
                </div>

                {tags.length ? (
                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      Tags
                    </span>
                    {tags.map((tag) =>
                      onTagClick ? (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => onTagClick(tag)}
                          title={`查看所有 #${tag} 相关文章`}
                          className="max-w-full truncate rounded-full border border-border/70 bg-surface px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-brand/50 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                        >
                          #{tag}
                        </button>
                      ) : (
                        <span
                          key={tag}
                          className="max-w-full truncate rounded-full border border-border/70 bg-surface px-2.5 py-1 text-[11px] text-muted-foreground"
                        >
                          #{tag}
                        </span>
                      ),
                    )}
                  </div>
                ) : null}
              </header>

              <div
                aria-hidden="true"
                className="my-8 h-px w-full"
                style={{ background: 'linear-gradient(90deg, var(--border), transparent)' }}
              />

              {rendered.error ? (
                <p
                  role="alert"
                  className="rounded-2xl border border-border bg-card px-5 py-6 text-[13px] leading-relaxed text-muted-foreground"
                >
                  {rendered.error}
                </p>
              ) : (
                <div
                  ref={bodyRef}
                  className="md-preview garden-prose"
                  style={{ fontFamily: 'var(--font-content-serif)', fontSize: `${fontPx}px` }}
                  onClick={handleBodyClick}
                  dangerouslySetInnerHTML={{ __html: rendered.html }}
                />
              )}

              {/* end ornament */}
              <div className="mt-12 flex items-center justify-center gap-3" aria-hidden="true">
                <span
                  className="h-px w-14 sm:w-20"
                  style={{ background: 'linear-gradient(90deg, transparent, var(--border))' }}
                />
                <GardenMark size={18} className="text-foreground/70" />
                <span
                  className="h-px w-14 sm:w-20"
                  style={{ background: 'linear-gradient(90deg, var(--border), transparent)' }}
                />
              </div>

              {/* prev / next */}
              <nav aria-label="上下篇导航" className="mt-8 grid gap-3 sm:grid-cols-2">
                {prevNote ? (
                  <button
                    type="button"
                    onClick={() => onOpenNote?.(prevNote.id)}
                    className="group flex min-w-0 items-start gap-3 rounded-2xl border border-border/80 bg-card p-4 text-left transition-colors hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
                  >
                    <ChevronLeft
                      size={16}
                      className="mt-0.5 shrink-0 text-muted-foreground transition-colors group-hover:text-brand"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                        {labelPrev}
                      </span>
                      <span
                        className="mt-1 line-clamp-2 break-words text-[14.5px] font-semibold leading-snug text-foreground transition-colors group-hover:text-brand"
                        style={SERIF}
                      >
                        {prevNote.title || '未命名文章'}
                      </span>
                    </span>
                  </button>
                ) : (
                  <div className="hidden sm:block" aria-hidden="true" />
                )}

                {nextNote ? (
                  <button
                    type="button"
                    onClick={() => onOpenNote?.(nextNote.id)}
                    className="group flex min-w-0 items-start gap-3 rounded-2xl border border-border/80 bg-card p-4 text-left transition-colors hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 sm:text-right"
                  >
                    <span className="order-2 min-w-0 flex-1 sm:order-1">
                      <span className="block text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                        {labelNext}
                      </span>
                      <span
                        className="mt-1 line-clamp-2 break-words text-[14.5px] font-semibold leading-snug text-foreground transition-colors group-hover:text-brand"
                        style={SERIF}
                      >
                        {nextNote.title || '未命名文章'}
                      </span>
                    </span>
                    <ChevronRight
                      size={16}
                      className="order-1 mt-0.5 shrink-0 text-muted-foreground transition-colors group-hover:text-brand sm:order-2"
                      aria-hidden="true"
                    />
                  </button>
                ) : null}
              </nav>

              <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (onBackToList) onBackToList();
                    else onClose?.();
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-[12.5px] font-medium text-foreground transition-colors hover:border-brand/50 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  返回文章列表
                </button>
                <button
                  type="button"
                  onClick={copyLink}
                  className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
                >
                  {copied ? <Check size={14} className="text-brand" aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
                  {copied ? '链接已复制' : '复制本文链接'}
                </button>
              </div>
            </article>
          </main>

          <aside className="hidden lg:block">
            <div className="sticky top-[88px] max-h-[calc(100dvh-112px)]">
              <ReaderSidePanel
                className="max-h-[calc(100dvh-112px)]"
                panelTab={panelTab}
                onPanelTab={setPanelTab}
                toc={toc}
                activeHeading={activeHeading}
                onHeading={goToHeading}
                seriesName={seriesInfo.name}
                chapters={panelChapters}
                currentId={note.id}
                onOpenNote={onOpenNote}
              />
            </div>
          </aside>
        </div>
      </div>

      {/* --------------------------- mobile drawer --------------------------- */}
      {panelOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="目录与系列">
          <button
            type="button"
            aria-label="关闭目录与系列"
            onClick={() => setPanelOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default"
            style={{ background: 'var(--overlay)' }}
          />
          <div
            className="absolute inset-y-0 right-0 flex w-[min(88vw,360px)] flex-col border-l shadow-2xl"
            style={{ borderColor: 'var(--border)', background: 'var(--background)' }}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3"
              style={{ borderColor: 'var(--border)' }}
            >
              <span className="text-[14px] font-semibold text-foreground" style={SERIF}>
                目录与系列
              </span>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="关闭面板"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden p-3">
              <ReaderSidePanel
                className="h-full"
                panelTab={panelTab}
                onPanelTab={setPanelTab}
                toc={toc}
                activeHeading={activeHeading}
                onHeading={goToHeading}
                seriesName={seriesInfo.name}
                chapters={panelChapters}
                currentId={note.id}
                onOpenNote={onOpenNote}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* ------------------------------- notice ------------------------------ */}
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4" aria-live="polite">
        {notice ? (
          <div
            className="pointer-events-auto flex max-w-full items-start gap-2 rounded-2xl border px-4 py-2.5 text-[12.5px] shadow-xl"
            style={{
              background: 'var(--surface-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--foreground)',
            }}
          >
            <Info size={14} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0 break-words">{notice.message}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

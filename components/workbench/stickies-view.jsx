'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FilePlus2,
  Globe,
  LayoutGrid,
  ListPlus,
  Loader2,
  Lock,
  Pin,
  Plus,
  RefreshCw,
  Search,
  StickyNote,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { Button, ConfirmDialog, ToggleChip } from '@/components/ui/index.js';
import { api, formatDate, relativeTime } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';

const STICKY_COLORS = ['amber', 'sky', 'emerald', 'rose', 'violet', 'slate'];

const COLOR_META = {
  amber: { label: '琥珀', bg: 'var(--sticky-amber-bg)', border: 'var(--sticky-amber-border)', dot: 'var(--sticky-amber-dot)' },
  sky: { label: '天蓝', bg: 'var(--sticky-sky-bg)', border: 'var(--sticky-sky-border)', dot: 'var(--sticky-sky-dot)' },
  emerald: { label: '翡翠', bg: 'var(--sticky-emerald-bg)', border: 'var(--sticky-emerald-border)', dot: 'var(--sticky-emerald-dot)' },
  rose: { label: '玫瑰', bg: 'var(--sticky-rose-bg)', border: 'var(--sticky-rose-border)', dot: 'var(--sticky-rose-dot)' },
  violet: { label: '紫罗兰', bg: 'var(--sticky-violet-bg)', border: 'var(--sticky-violet-border)', dot: 'var(--sticky-violet-dot)' },
  slate: { label: '石墨', bg: 'var(--sticky-slate-bg)', border: 'var(--sticky-slate-border)', dot: 'var(--sticky-slate-dot)' },
};

/* Free-desktop geometry. Keep these in sync with lib/store/stickies.js limits. */
const CARD_DEFAULT_WIDTH = 280;
const CARD_DEFAULT_HEIGHT = 220;
const CARD_MIN_WIDTH = 210;
const CARD_MAX_WIDTH = 680;
const CARD_MIN_HEIGHT = 150;
const CARD_MAX_HEIGHT = 620;
const BOARD_GAP = 16;
const BOARD_PAD = 20;
const SAVE_DEBOUNCE_MS = 700;

function toneOf(color) {
  return COLOR_META[color] || COLOR_META.amber;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function splitTags(raw) {
  const seen = new Set();
  const out = [];
  for (const part of String(raw || '').split(/[,，]+/)) {
    const t = part.trim().replace(/^#/, '');
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t.slice(0, 40));
  }
  return out;
}

/** Read persisted x/y/width/height; return null when the sticky has never been placed. */
function readStoredGeometry(sticky) {
  const x = Number(sticky?.x);
  const y = Number(sticky?.y);
  const width = Number(sticky?.width);
  const height = Number(sticky?.height);
  if (![x, y, width, height].every(Number.isFinite)) return null;
  if (width <= 0 || height <= 0) return null;
  return {
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y)),
    width: clamp(Math.round(width), CARD_MIN_WIDTH, CARD_MAX_WIDTH),
    height: clamp(Math.round(height), CARD_MIN_HEIGHT, CARD_MAX_HEIGHT),
  };
}

function rectsOverlap(a, b, gap = BOARD_GAP) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

/** Find the first non-overlapping grid slot for a brand-new sticky. */
function findFreeSpot(layout, viewportWidth) {
  const available = Math.max(360, viewportWidth || 1200);
  const cols = Math.max(
    1,
    Math.floor((available - BOARD_PAD * 2 + BOARD_GAP) / (CARD_DEFAULT_WIDTH + BOARD_GAP)),
  );
  const rects = [...layout.values()];
  for (let row = 0; row < 200; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const candidate = {
        x: BOARD_PAD + col * (CARD_DEFAULT_WIDTH + BOARD_GAP),
        y: BOARD_PAD + row * (CARD_DEFAULT_HEIGHT + BOARD_GAP),
        width: CARD_DEFAULT_WIDTH,
        height: CARD_DEFAULT_HEIGHT,
      };
      if (!rects.some((rect) => rectsOverlap(candidate, rect))) {
        return { x: candidate.x, y: candidate.y };
      }
    }
  }
  const maxBottom = rects.reduce((max, rect) => Math.max(max, rect.y + rect.height + BOARD_GAP), BOARD_PAD);
  return { x: BOARD_PAD, y: maxBottom };
}

/**
 * Merge server geometry into the local map. Existing local entries always win
 * (they may be mid-drag / just-saved), and unplaced stickies receive a free slot.
 */
function computeLayout(current, items, viewportWidth) {
  const next = new Map(current);
  let changed = false;

  for (const sticky of items) {
    if (next.has(sticky.id)) continue;
    const stored = readStoredGeometry(sticky);
    if (stored) {
      next.set(sticky.id, stored);
      changed = true;
    }
  }

  const updates = [];
  if (viewportWidth > 0) {
    for (const sticky of items) {
      if (next.has(sticky.id)) continue;
      const spot = findFreeSpot(next, viewportWidth);
      const geo = {
        x: spot.x,
        y: spot.y,
        width: CARD_DEFAULT_WIDTH,
        height: CARD_DEFAULT_HEIGHT,
      };
      next.set(sticky.id, geo);
      changed = true;
      updates.push({ id: sticky.id, ...geo });
    }
  }

  return { next: changed ? next : null, updates };
}

/** Wrap current card sizes row by row using a 16px gap. */
function computeTidyLayout(items, layout, viewportWidth) {
  const availableWidth = Math.max(320, viewportWidth || 1200) - BOARD_PAD * 2;
  const sorted = [...items].sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    const ay = layout.get(a.id)?.y ?? 0;
    const by = layout.get(b.id)?.y ?? 0;
    if (ay !== by) return ay - by;
    return (layout.get(a.id)?.x ?? 0) - (layout.get(b.id)?.x ?? 0);
  });

  let x = BOARD_PAD;
  let y = BOARD_PAD;
  let rowHeight = 0;
  const updates = [];
  for (const sticky of sorted) {
    const current = layout.get(sticky.id) || {
      x: BOARD_PAD,
      y: BOARD_PAD,
      width: CARD_DEFAULT_WIDTH,
      height: CARD_DEFAULT_HEIGHT,
    };
    const width = clamp(current.width, CARD_MIN_WIDTH, CARD_MAX_WIDTH);
    const height = clamp(current.height, CARD_MIN_HEIGHT, CARD_MAX_HEIGHT);
    if (x > BOARD_PAD && x + width > BOARD_PAD + availableWidth) {
      x = BOARD_PAD;
      y += rowHeight + BOARD_GAP;
      rowHeight = 0;
    }
    updates.push({ id: sticky.id, x, y, width, height });
    x += width + BOARD_GAP;
    rowHeight = Math.max(rowHeight, height);
  }
  return updates;
}

function SearchField({ value, onChange, placeholder, ariaLabel, className }) {
  return (
    <div
      className={cn(
        'flex h-8 min-w-0 items-center gap-2 rounded-[10px] border border-border bg-card/60 px-2.5 transition-[border-color,box-shadow] duration-150 focus-within:border-brand/60 focus-within:ring-2 focus-within:ring-brand/15',
        className,
      )}
    >
      <Search size={13} className="shrink-0 text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="min-w-0 flex-1 bg-transparent text-[12px] text-foreground outline-none placeholder:text-muted-foreground/75 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="清空搜索"
          className="rounded-md p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X size={12} />
        </button>
      ) : null}
    </div>
  );
}

function ColorDots({ value, onChange, size = 20, withAll = false, allActive = false, onAll, allLabel = '全部' }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="便利贴颜色">
      {withAll ? (
        <button
          type="button"
          onClick={onAll}
          aria-pressed={allActive}
          className={cn(
            'h-6 rounded-full border px-2 text-[10.5px] font-medium transition-colors',
            allActive
              ? 'border-brand/35 bg-brand/14 text-brand'
              : 'border-border text-muted-foreground hover:border-foreground/25 hover:text-foreground',
          )}
        >
          {allLabel}
        </button>
      ) : null}
      {STICKY_COLORS.map((c) => {
        const tone = toneOf(c);
        const active = value === c;
        return (
          <button
            key={c}
            type="button"
            onClick={() => onChange(active && withAll ? '' : c)}
            aria-label={`${tone.label}${active ? '（已选）' : ''}`}
            aria-pressed={active}
            title={tone.label}
            className={cn(
              'flex shrink-0 items-center justify-center rounded-full border transition-transform duration-150 hover:scale-110',
              active ? 'ring-2 ring-brand/50 ring-offset-2 ring-offset-[var(--background)]' : '',
            )}
            style={{ width: size, height: size, background: tone.bg, borderColor: active ? tone.dot : tone.border }}
          >
            <span
              className="flex items-center justify-center rounded-full"
              style={{ width: Math.max(8, size - 12), height: Math.max(8, size - 12), background: tone.dot, color: 'var(--background)' }}
            >
              {active ? <Check size={Math.max(8, size - 13)} strokeWidth={3.2} /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function StickiesView() {
  const { stickies, nav, refresh, toast, openNote } = useWorkbench();

  /* ------------------------------- filters ------------------------------- */
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [color, setColor] = useState('');
  const [tag, setTag] = useState('');
  const [publicOnly, setPublicOnly] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const [items, setItems] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [listError, setListError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  /* ---------------------------- composer / state -------------------------- */
  const [draft, setDraft] = useState({ content: '', color: 'amber' });
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const composerRef = useRef(null);

  const [highlightId, setHighlightId] = useState('');
  const [convertingId, setConvertingId] = useState('');
  const convertingRef = useRef('');
  const [busyIds, setBusyIds] = useState(() => new Set());
  const busyRef = useRef(new Set());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  /* --------------------------- desktop geometry --------------------------- */
  const [layout, setLayout] = useState(() => new Map());
  const layoutRef = useRef(layout);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const [interaction, setInteraction] = useState(null);
  const [zMap, setZMap] = useState(() => new Map());
  const zRef = useRef(100);
  const cleanupRef = useRef(null);

  const [drafts, setDrafts] = useState(() => new Map());
  const draftsRef = useRef(drafts);
  const [dirtyIds, setDirtyIds] = useState(() => new Set());
  const dirtyRef = useRef(new Set());
  const [savingIds, setSavingIds] = useState(() => new Set());
  const savingRef = useRef(new Set());
  const saveTimersRef = useRef(new Map());
  const savePromisesRef = useRef(new Map());
  const saveStickyContentRef = useRef(null);

  const [tagEditorId, setTagEditorId] = useState(null);
  const [tagDraft, setTagDraft] = useState('');
  const [pendingFocus, setPendingFocus] = useState(null);

  const boardScrollRef = useRef(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  /* ------------------------------ derived -------------------------------- */
  const touchItem = useCallback(
    (updater) => {
      setItems((prev) => {
        const next = updater(prev);
        itemsRef.current = next;
        return next;
      });
    },
    [],
  );

  const visibleItems = useMemo(
    () => (pinnedOnly ? items.filter((s) => s.pinned) : items),
    [items, pinnedOnly],
  );

  const allStickies = stickies || [];
  const allCount = allStickies.length;
  const publicCount = useMemo(() => allStickies.filter((s) => s.isPublic).length, [allStickies]);
  const pinnedCount = useMemo(() => allStickies.filter((s) => s.pinned).length, [allStickies]);
  const hasFilters = Boolean(query.trim() || color || tag || publicOnly || pinnedOnly);
  const hasFiltersRef = useRef(hasFilters);
  hasFiltersRef.current = hasFilters;

  const boardSize = useMemo(() => {
    let extentW = 0;
    let extentH = 0;
    for (const sticky of visibleItems) {
      const geo = layout.get(sticky.id);
      if (!geo) continue;
      extentW = Math.max(extentW, geo.x + geo.width + BOARD_PAD);
      extentH = Math.max(extentH, geo.y + geo.height + BOARD_PAD);
    }
    return {
      w: Math.max(viewport.w, extentW, 320),
      h: Math.max(viewport.h, extentH, 280),
    };
  }, [visibleItems, layout, viewport.w, viewport.h]);
  const boardSizeRef = useRef(boardSize);
  boardSizeRef.current = boardSize;

  const tagOptions = useMemo(() => {
    const counts = new Map();
    for (const s of allStickies) {
      for (const t of s.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
    }
    const sorted = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh-CN'))
      .map(([t]) => t);
    const list = sorted.slice(0, 16);
    if (tag && !list.includes(tag)) list.unshift(tag);
    return list;
  }, [allStickies, tag]);

  /* ------------------------------- helpers -------------------------------- */
  const focusComposer = useCallback(() => {
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    composerRef.current?.focus({ preventScroll: true });
  }, []);

  const setLayoutBoth = useCallback((next) => {
    layoutRef.current = next;
    setLayout(next);
  }, []);

  const updateGeometry = useCallback(
    (id, patch) => {
      const current = layoutRef.current.get(id);
      if (!current) return;
      const next = new Map(layoutRef.current);
      next.set(id, { ...current, ...patch });
      layoutRef.current = next;
      setLayout(next);
    },
    [],
  );

  const bringToFront = useCallback((id) => {
    zRef.current += 1;
    const z = zRef.current;
    setZMap((prev) => {
      const next = new Map(prev);
      next.set(id, z);
      return next;
    });
  }, []);

  const setDirtyFlag = useCallback((id, dirty) => {
    const next = new Set(dirtyRef.current);
    if (dirty) next.add(id);
    else next.delete(id);
    dirtyRef.current = next;
    setDirtyIds(next);
  }, []);

  const persistGeometry = useCallback(
    async (updates) => {
      if (!updates?.length) return;
      try {
        await api.put('/api/stickies/layout', { updates });
      } catch (err) {
        toast.error(err?.message || '保存便利贴位置失败');
      }
    },
    [toast],
  );

  const reloadList = useCallback(() => setReloadKey((k) => k + 1), []);

  const clearFilters = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    setColor('');
    setTag('');
    setPublicOnly(false);
    setPinnedOnly(false);
  }, []);

  const cleanupLocal = useCallback(
    (id) => {
      const timer = saveTimersRef.current.get(id);
      if (timer) {
        clearTimeout(timer);
        saveTimersRef.current.delete(id);
      }
      if (draftsRef.current.has(id)) {
        const nextDrafts = new Map(draftsRef.current);
        nextDrafts.delete(id);
        draftsRef.current = nextDrafts;
        setDrafts(nextDrafts);
      }
      if (dirtyRef.current.has(id)) setDirtyFlag(id, false);
      if (savingRef.current.has(id)) {
        savingRef.current.delete(id);
        setSavingIds(new Set(savingRef.current));
      }
      if (layoutRef.current.has(id)) {
        const nextLayout = new Map(layoutRef.current);
        nextLayout.delete(id);
        setLayoutBoth(nextLayout);
      }
      touchItem((prev) => prev.filter((s) => s.id !== id));
    },
    [setDirtyFlag, setLayoutBoth, touchItem],
  );

  const setDirty = useCallback(
    (id, dirty) => {
      setDirtyFlag(id, dirty);
    },
    [setDirtyFlag],
  );

  /* -------------------------- content autosave ---------------------------- */
  const saveStickyContent = useCallback(
    async (id, options = {}) => {
      const timer = saveTimersRef.current.get(id);
      if (timer) {
        clearTimeout(timer);
        saveTimersRef.current.delete(id);
      }
      if (!dirtyRef.current.has(id)) return;
      const item = itemsRef.current.find((s) => s.id === id);
      const raw = draftsRef.current.has(id) ? draftsRef.current.get(id) : item?.content || '';
      const value = String(raw || '').trim();
      if (!value) {
        if (options.fromBlur) {
          const original = item?.content || '';
          const nextDrafts = new Map(draftsRef.current);
          nextDrafts.set(id, original);
          draftsRef.current = nextDrafts;
          setDrafts(nextDrafts);
          setDirty(id, false);
          toast.error('便利贴内容不能为空');
        }
        return;
      }
      if (savingRef.current.has(id)) {
        const pending = savePromisesRef.current.get(id);
        if (pending) await pending;
        return;
      }

      savingRef.current.add(id);
      setSavingIds(new Set(savingRef.current));
      const run = (async () => {
        try {
          const res = await api.put(`/api/stickies/${id}`, { content: value });
          const saved = res.data?.sticky;
          const savedContent = saved?.content ?? value;
          touchItem((prev) =>
            prev.map((s) => (s.id === id ? { ...s, ...(saved || {}), content: savedContent } : s)),
          );

          const latestRaw = draftsRef.current.has(id) ? draftsRef.current.get(id) : savedContent;
          const latest = String(latestRaw || '').trim();
          const nextDrafts = new Map(draftsRef.current);
          nextDrafts.set(id, latest === savedContent ? savedContent : latestRaw);
          draftsRef.current = nextDrafts;
          setDrafts(nextDrafts);

          if (latest === savedContent) {
            setDirty(id, false);
          } else {
            const nextTimer = setTimeout(() => {
              saveTimersRef.current.delete(id);
              saveStickyContentRef.current?.(id);
            }, 400);
            saveTimersRef.current.set(id, nextTimer);
          }
        } catch (err) {
          toast.error(err?.message || '保存便利贴失败');
        } finally {
          savingRef.current.delete(id);
          setSavingIds(new Set(savingRef.current));
          savePromisesRef.current.delete(id);
        }
      })();
      savePromisesRef.current.set(id, run);
      await run;
    },
    [setDirty, toast, touchItem],
  );
  saveStickyContentRef.current = saveStickyContent;

  const handleStickyTextChange = useCallback(
    (id, value) => {
      const nextDrafts = new Map(draftsRef.current);
      nextDrafts.set(id, value);
      draftsRef.current = nextDrafts;
      setDrafts(nextDrafts);
      setDirtyFlag(id, true);
      const timer = saveTimersRef.current.get(id);
      if (timer) clearTimeout(timer);
      saveTimersRef.current.set(
        id,
        setTimeout(() => {
          saveTimersRef.current.delete(id);
          saveStickyContentRef.current?.(id);
        }, SAVE_DEBOUNCE_MS),
      );
    },
    [setDirtyFlag],
  );

  const handleStickyBlur = useCallback((id) => {
    if (dirtyRef.current.has(id)) {
      saveStickyContentRef.current?.(id, { fromBlur: true });
    }
  }, []);

  /* ----------------------------- content sync ----------------------------- */
  useEffect(() => {
    const next = new Map(draftsRef.current);
    let changed = false;
    for (const sticky of items) {
      if (!dirtyRef.current.has(sticky.id) && next.get(sticky.id) !== sticky.content) {
        next.set(sticky.id, sticky.content);
        changed = true;
      }
    }
    if (changed) {
      draftsRef.current = next;
      setDrafts(next);
    }
  }, [items]);

  /* ---------------------------- search debounce --------------------------- */
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 240);
    return () => clearTimeout(timer);
  }, [query]);

  /* ------------------------------ list fetch ------------------------------ */
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoadingList(true);
      setListError('');
      try {
        const params = new URLSearchParams();
        if (debouncedQuery) params.set('q', debouncedQuery);
        if (tag) params.set('tag', tag);
        if (color) params.set('color', color);
        if (publicOnly) params.set('publicOnly', '1');
        const suffix = params.toString();
        const res = await api.get(`/api/stickies${suffix ? `?${suffix}` : ''}`);
        if (cancelled) return;
        const rawList = Array.isArray(res?.data?.stickies) ? res.data.stickies : [];
        // Never let a stale list response overwrite content that was saved locally
        // more recently than the snapshot the server returned.
        const localById = new Map(itemsRef.current.map((s) => [s.id, s]));
        const list = rawList.map((s) => {
          const local = localById.get(s.id);
          if (!local) return s;
          const localTime = Date.parse(local.updatedAt) || 0;
          const serverTime = Date.parse(s.updatedAt) || 0;
          if (localTime > serverTime) {
            return { ...s, content: local.content, updatedAt: local.updatedAt, createdAt: local.createdAt || s.createdAt };
          }
          return s;
        });
        setItems(list);
        itemsRef.current = list;
      } catch (err) {
        if (!cancelled) setListError(err?.message || '加载便利贴失败');
      } finally {
        if (!cancelled) {
          setLoadingList(false);
          setLoadedOnce(true);
        }
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, tag, color, publicOnly, reloadKey]);

  /* ------------------------- board viewport observer ---------------------- */
  useEffect(() => {
    const el = boardScrollRef.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    } else {
      window.addEventListener('resize', measure);
    }
    return () => {
      if (observer) observer.disconnect();
      else window.removeEventListener('resize', measure);
    };
  }, []);

  /* --------------------- auto-place legacy stickies ----------------------- */
  useEffect(() => {
    const { next, updates } = computeLayout(layoutRef.current, visibleItems, viewportRef.current.w);
    if (next) setLayoutBoth(next);
    if (updates.length) persistGeometry(updates);
  }, [visibleItems, viewport.w, setLayoutBoth, persistGeometry]);

  /* ---------------------------------- nav --------------------------------- */
  useEffect(() => {
    if (!nav?.createNonce || nav?.stickyId) return;
    focusComposer();
  }, [nav?.createNonce, nav?.stickyId, focusComposer]);

  useEffect(() => {
    if (!nav?.stickyId) return undefined;
    const id = nav.stickyId;
    clearFilters();
    setHighlightId(id);
    setPendingFocus({ id, select: true });
    const timer = setTimeout(() => setHighlightId(''), 4200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav?.stickyId, nav?._nonce]);

  useEffect(() => {
    if (!pendingFocus) return undefined;
    if (!visibleItems.some((s) => s.id === pendingFocus.id)) return undefined;
    const timer = setTimeout(() => {
      bringToFront(pendingFocus.id);
      const card = document.getElementById(`sticky-card-${pendingFocus.id}`);
      card?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      const textarea = card?.querySelector('textarea[data-sticky-content]');
      if (textarea instanceof HTMLTextAreaElement) {
        textarea.focus();
        if (pendingFocus.select) textarea.select();
      }
      setPendingFocus(null);
    }, 60);
    return () => clearTimeout(timer);
  }, [pendingFocus, visibleItems, bringToFront]);

  /* ----------------------- unmount cleanup (drag/timers) ------------------ */
  useEffect(
    () => () => {
      cleanupRef.current?.();
      for (const timer of saveTimersRef.current.values()) clearTimeout(timer);
      saveTimersRef.current.clear();
    },
    [],
  );

  /* ------------------------------ bindings -------------------------------- */
  const patchSticky = useCallback(
    async (sticky, patch, message) => {
      if (!sticky || busyRef.current.has(sticky.id)) return;
      const previous = itemsRef.current.find((s) => s.id === sticky.id) || null;
      busyRef.current.add(sticky.id);
      setBusyIds(new Set(busyRef.current));
      touchItem((prev) => prev.map((s) => (s.id === sticky.id ? { ...s, ...patch } : s)));
      try {
        const res = await api.put(`/api/stickies/${sticky.id}`, patch);
        const saved = res.data?.sticky;
        if (saved) {
          // Content is owned by the autosave path; keep the local draft/timestamp.
          touchItem((prev) => prev.map((s) => (s.id === sticky.id ? { ...s, ...saved, content: s.content } : s)));
        }
        if (message) toast.success(message);
        refresh({ silent: true }).catch(() => {});
        if (hasFiltersRef.current) reloadList();
      } catch (err) {
        if (previous) touchItem((prev) => prev.map((s) => (s.id === sticky.id ? previous : s)));
        toast.error(err?.message || '更新便利贴失败');
      } finally {
        busyRef.current.delete(sticky.id);
        setBusyIds(new Set(busyRef.current));
      }
    },
    [refresh, reloadList, toast, touchItem],
  );

  const togglePin = useCallback(
    (sticky) => patchSticky(sticky, { pinned: !sticky.pinned }, sticky.pinned ? '已取消置顶' : '已置顶'),
    [patchSticky],
  );

  const togglePublic = useCallback(
    (sticky) =>
      patchSticky(
        sticky,
        { isPublic: !sticky.isPublic },
        sticky.isPublic ? '已设为私密，不再出现在数字花园' : '已公开，将出现在数字花园「随想闪念」',
      ),
    [patchSticky],
  );

  const copySticky = useCallback(
    async (sticky) => {
      try {
        await navigator.clipboard.writeText(sticky.content || '');
        toast.success('已复制便利贴内容');
      } catch {
        toast.error('复制失败，请检查剪贴板权限');
      }
    },
    [toast],
  );

  const commitTags = useCallback(
    async (stickyId, value) => {
      const target = itemsRef.current.find((s) => s.id === stickyId);
      setTagEditorId(null);
      if (!target) return;
      const tags = splitTags(value);
      const before = (target.tags || []).join('\u0000');
      if (tags.join('\u0000') === before) return;
      await patchSticky(target, { tags });
    },
    [patchSticky],
  );

  const openTagEditor = useCallback((sticky) => {
    setTagDraft((sticky.tags || []).join(', '));
    setTagEditorId(sticky.id);
  }, []);

  /* ----------------------------- create sticky ---------------------------- */
  const createStickyFrom = useCallback(
    async (colorValue, contentValue) => {
      const content = String(contentValue || '').trim();
      if (!content) {
        toast.error('先写点什么再保存');
        composerRef.current?.focus();
        return;
      }
      if (creatingRef.current) return;
      creatingRef.current = true;
      setCreating(true);
      const spot = findFreeSpot(layoutRef.current, viewportRef.current.w || 1200);
      const geometry = {
        x: spot.x,
        y: spot.y,
        width: CARD_DEFAULT_WIDTH,
        height: CARD_DEFAULT_HEIGHT,
      };
      try {
        const res = await api.post('/api/stickies', {
          content,
          color: colorValue,
          x: geometry.x,
          y: geometry.y,
          width: geometry.width,
          height: geometry.height,
        });
        const sticky = res.data?.sticky;
        if (sticky) {
          const nextLayout = new Map(layoutRef.current).set(sticky.id, geometry);
          setLayoutBoth(nextLayout);
          touchItem((prev) => [sticky, ...prev.filter((s) => s.id !== sticky.id)]);
          bringToFront(sticky.id);
          setPendingFocus({ id: sticky.id, select: true });
          setDraft((prev) => ({ ...prev, content: '' }));
        }
        clearFilters();
        setTagEditorId(null);
        await refresh({ silent: true });
        reloadList();
        toast.success('便利贴已贴到桌面');
      } catch (err) {
        toast.error(err?.message || '保存便利贴失败');
      } finally {
        creatingRef.current = false;
        setCreating(false);
      }
    },
    [bringToFront, clearFilters, refresh, reloadList, setLayoutBoth, toast, touchItem],
  );

  const submitComposer = useCallback(() => {
    if (creating) return;
    void createStickyFrom(draft.color, draft.content);
  }, [createStickyFrom, creating, draft.color, draft.content]);

  const quickCreate = useCallback(
    (colorValue) => {
      void createStickyFrom(colorValue, '新便利贴');
    },
    [createStickyFrom],
  );

  /* --------------------------- convert & delete --------------------------- */
  const convertSticky = useCallback(
    async (sticky, to) => {
      if (!sticky || convertingRef.current) return;
      convertingRef.current = sticky.id;
      setConvertingId(sticky.id);
      try {
        if (dirtyRef.current.has(sticky.id)) {
          await saveStickyContentRef.current?.(sticky.id, { fromBlur: true });
        }
        const res = await api.post(`/api/stickies/${sticky.id}/convert`, { to });
        await refresh({ silent: true });
        cleanupLocal(sticky.id);
        reloadList();
        const noteId = res?.data?.note?.id;
        if (to === 'note') {
          if (noteId) {
            toast.success('已转为正式笔记，便利贴已移出桌面', {
              action: { label: '打开笔记', onClick: () => openNote(noteId) },
            });
          } else {
            toast.success('已转为正式笔记，便利贴已移出桌面');
          }
        } else {
          toast.success('已转为待办任务，便利贴已移出桌面');
        }
      } catch (err) {
        toast.error(err?.message || '转换为笔记/待办失败');
      } finally {
        convertingRef.current = '';
        setConvertingId('');
      }
    },
    [cleanupLocal, openNote, refresh, reloadList, toast],
  );

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.del(`/api/stickies/${deleteTarget.id}`);
      cleanupLocal(deleteTarget.id);
      await refresh({ silent: true });
      reloadList();
      toast.success('便利贴已删除');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || '删除便利贴失败');
    } finally {
      setDeleting(false);
    }
  }, [cleanupLocal, deleteTarget, deleting, refresh, reloadList, toast]);

  /* -------------------------- drag & resize gestures ---------------------- */
  const beginGesture = useCallback(
    (event, sticky, kind) => {
      if (event.button !== 0) return;
      if (kind === 'move' && event.target instanceof Element && event.target.closest('button, input, textarea, a, select')) {
        return;
      }
      const geo = layoutRef.current.get(sticky.id);
      if (!geo) return;
      event.preventDefault();
      event.stopPropagation();
      cleanupRef.current?.();
      bringToFront(sticky.id);

      const startX = event.clientX;
      const startY = event.clientY;
      const base = { ...geo };
      const previousCursor = document.body.style.cursor;
      const previousSelect = document.body.style.userSelect;
      document.body.style.userSelect = 'none';
      document.body.style.cursor =
        kind === 'move' ? 'grabbing' : kind === 'resize-e' ? 'ew-resize' : kind === 'resize-s' ? 'ns-resize' : 'nwse-resize';
      setInteraction({ id: sticky.id, kind });

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const board = boardSizeRef.current;
        if (kind === 'move') {
          const maxX = Math.max(0, board.w - base.width + 220);
          const maxY = Math.max(0, board.h - base.height + 220);
          updateGeometry(sticky.id, {
            x: Math.round(clamp(base.x + dx, 0, maxX)),
            y: Math.round(clamp(base.y + dy, 0, maxY)),
          });
        } else {
          const patch = {};
          if (kind.includes('e')) patch.width = Math.round(clamp(base.width + dx, CARD_MIN_WIDTH, CARD_MAX_WIDTH));
          if (kind.includes('s')) patch.height = Math.round(clamp(base.height + dy, CARD_MIN_HEIGHT, CARD_MAX_HEIGHT));
          updateGeometry(sticky.id, patch);
        }
      };

      let finished = false;
      const detach = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousSelect;
        cleanupRef.current = null;
      };
      const finish = () => {
        if (finished) return;
        finished = true;
        detach();
        setInteraction(null);
        const final = layoutRef.current.get(sticky.id);
        if (final) {
          persistGeometry([{ id: sticky.id, x: final.x, y: final.y, width: final.width, height: final.height }]);
        }
      };
      cleanupRef.current = detach;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [bringToFront, persistGeometry, updateGeometry],
  );

  /* -------------------------------- tidy ---------------------------------- */
  const restoreLayout = useCallback(
    async (previous) => {
      const next = new Map(layoutRef.current);
      const updates = [];
      for (const [id, geo] of previous.entries()) {
        if (!layoutRef.current.has(id)) continue;
        next.set(id, geo);
        updates.push({ id, ...geo });
      }
      if (!updates.length) return;
      layoutRef.current = next;
      setLayout(next);
      await persistGeometry(updates);
    },
    [persistGeometry],
  );

  const tidyBoard = useCallback(async () => {
    if (!visibleItems.length || interaction) return;
    const previous = new Map();
    for (const sticky of visibleItems) {
      const geo =
        layoutRef.current.get(sticky.id) || {
          x: BOARD_PAD,
          y: BOARD_PAD,
          width: CARD_DEFAULT_WIDTH,
          height: CARD_DEFAULT_HEIGHT,
        };
      previous.set(sticky.id, { ...geo });
    }
    const updates = computeTidyLayout(visibleItems, layoutRef.current, viewportRef.current.w);
    if (!updates.length) return;
    const next = new Map(layoutRef.current);
    for (const update of updates) {
      next.set(update.id, { x: update.x, y: update.y, width: update.width, height: update.height });
    }
    layoutRef.current = next;
    setLayout(next);
    boardScrollRef.current?.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    try {
      await api.put('/api/stickies/layout', { updates });
      toast.success(`已整理 ${updates.length} 张便利贴`, {
        action: {
          label: '撤销',
          onClick: () => {
            void restoreLayout(previous);
          },
        },
      });
    } catch (err) {
      const reverted = new Map(layoutRef.current);
      for (const [id, geo] of previous.entries()) reverted.set(id, geo);
      layoutRef.current = reverted;
      setLayout(reverted);
      toast.error(err?.message || '整理便利贴失败');
    }
  }, [interaction, restoreLayout, toast, visibleItems]);

  /* -------------------------------- render -------------------------------- */
  const showBoardLoading = loadingList && visibleItems.length === 0;
  const showEmptyBoard = !listError && !showBoardLoading && visibleItems.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden px-3 pb-3 pt-3 sm:px-4 sm:pt-4">
      {/* Title row */}
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-[220px]">
          <h2 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight text-foreground">
            <StickyNote size={18} strokeWidth={1.9} className="text-[var(--sem-amber)]" />
            便利贴桌面
          </h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-muted-foreground">
            像桌面便签一样随手拖动、缩放，位置与尺寸会自动保存；点一下「一键整理」立刻排好队。
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/50 px-2.5 py-1 text-[10.5px] text-muted-foreground">
            <Lock size={10} strokeWidth={1.75} />
            <span>默认私密</span>
            <span className="h-2.5 w-px bg-border" />
            <Globe size={10} strokeWidth={1.75} /> 公开 {publicCount}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/50 px-2.5 py-1 text-[10.5px] text-muted-foreground">
            <StickyNote size={11} strokeWidth={1.75} className="text-[var(--sem-amber)]" />
            {hasFilters ? (
              <>
                <span className="font-medium text-foreground/85">{visibleItems.length} 条匹配</span>
                <span className="opacity-70">/ 共 {allCount} 条</span>
              </>
            ) : (
              <span className="font-medium text-foreground/85">{allCount} 条便利贴</span>
            )}
            {loadingList ? <Loader2 size={11} className="animate-spin-slow" /> : null}
          </span>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="搜索内容、标签…"
            ariaLabel="搜索便利贴"
            className="w-[210px] max-w-full"
          />
        </div>
      </div>

      {/* One-line quick capture */}
      <section aria-label="快速记录便利贴" className="orbit-panel mb-2 flex flex-wrap items-center gap-2 px-2.5 py-2">
        <StickyNote size={15} strokeWidth={1.75} className="shrink-0 text-[var(--sem-amber)]" />
        <input
          ref={composerRef}
          value={draft.content}
          onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submitComposer();
            }
          }}
          placeholder="写一条速记，按 Enter 贴到桌面…"
          aria-label="新便利贴内容"
          className="h-8 min-w-[150px] flex-1 border-0 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground/60"
        />
        <ColorDots value={draft.color} onChange={(c) => setDraft((d) => ({ ...d, color: c }))} size={22} />
        <Button
          variant="primary"
          size="sm"
          onClick={submitComposer}
          disabled={creating || !draft.content.trim()}
          title="新建便签并贴到桌面"
          aria-label="新建便签"
        >
          {creating ? <Loader2 size={13} className="animate-spin-slow" /> : <Plus size={13} strokeWidth={2.3} />}
          贴上桌面
        </Button>
      </section>

      {/* Filters + tidy */}
      <div className="orbit-panel mb-2 flex flex-col gap-2 px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
            <Tag size={11} strokeWidth={1.75} /> 颜色
          </span>
          <ColorDots
            value={color}
            onChange={setColor}
            size={20}
            withAll
            allActive={!hasFilters}
            onAll={clearFilters}
            allLabel={`全部 (${allCount})`}
          />
          <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" />
          <ToggleChip active={pinnedOnly} onClick={() => setPinnedOnly((v) => !v)} title="只看置顶便利贴">
            <Pin size={11} strokeWidth={1.75} /> 置顶{pinnedCount ? ` ${pinnedCount}` : ''}
          </ToggleChip>
          <ToggleChip active={publicOnly} onClick={() => setPublicOnly((v) => !v)} title="只看已公开到数字花园的便利贴">
            <Globe size={11} strokeWidth={1.75} /> 仅公开
          </ToggleChip>
          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X size={11} strokeWidth={1.75} /> 清除筛选
            </button>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-[10.5px] text-muted-foreground/65 xl:inline-flex">
              拖动顶部移动 · 拖右边 / 下边 / 右下角缩放
            </span>
            <button
              type="button"
              onClick={tidyBoard}
              disabled={!visibleItems.length || !!interaction}
              title="整理排列：按当前卡片宽高自动换行平铺（gap 16px）"
              aria-label="整理排列"
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-brand/35 bg-brand/10 px-2.5 text-[11px] font-medium text-brand transition-colors hover:bg-brand/15 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <LayoutGrid size={13} strokeWidth={1.75} /> 一键整理
            </button>
          </div>
        </div>

        {tagOptions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
              <Tag size={11} strokeWidth={1.75} /> 标签
            </span>
            <ToggleChip active={!tag} onClick={() => setTag('')}>
              全部
            </ToggleChip>
            {tagOptions.map((t) => (
              <ToggleChip key={t} active={tag === t} onClick={() => setTag(tag === t ? '' : t)}>
                #{t}
              </ToggleChip>
            ))}
          </div>
        ) : null}
      </div>

      {/* Free desktop board */}
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-border/60 bg-background">
        <div ref={boardScrollRef} className="orbit-scroll relative h-full w-full overflow-auto">
          <div
            className="geek-grid-bg relative"
            style={{ width: boardSize.w, height: boardSize.h, minWidth: '100%', minHeight: '100%' }}
            role="region"
            aria-label="便利贴桌面"
          >
            {visibleItems.map((s, index) => {
              const geo = layout.get(s.id);
              if (!geo) return null;
              const tone = toneOf(s.color);
              const interacting = interaction?.id === s.id;
              const converting = convertingId === s.id;
              const busy = busyIds.has(s.id) || converting;
              const saving = savingIds.has(s.id) || dirtyIds.has(s.id);
              const draftValue = drafts.has(s.id) ? drafts.get(s.id) : s.content;
              const cardTitle = String(s.content || '').replace(/\s+/g, ' ').slice(0, 40) || '未命名便利贴';
              const tags = s.tags || [];
              const z = zMap.get(s.id) ?? index + 1;
              let telemetry = relativeTime(s.updatedAt);
              if (interacting) {
                telemetry =
                  interaction.kind === 'move'
                    ? `${Math.round(geo.x)}, ${Math.round(geo.y)}`
                    : `${Math.round(geo.width)}×${Math.round(geo.height)}`;
              } else if (converting) {
                telemetry = '转换中…';
              } else if (busy) {
                telemetry = '更新中…';
              } else if (saving) {
                telemetry = '保存中…';
              }
              const actionBtn =
                'flex h-6 w-5 shrink-0 items-center justify-center rounded-md text-foreground/55 transition-colors hover:bg-background/40 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40';

              return (
                <div
                  key={s.id}
                  id={`sticky-card-${s.id}`}
                  role="group"
                  aria-label={`便利贴：${cardTitle}`}
                  data-sticky-id={s.id}
                  className={cn(
                    'sticky-window group absolute flex flex-col overflow-hidden rounded-xl border shadow-lg transition-shadow duration-150',
                    highlightId === s.id && 'ring-2 ring-brand ring-offset-2 ring-offset-[var(--background)]',
                    interacting && 'shadow-2xl ring-1 ring-brand/40',
                    converting && 'opacity-70',
                  )}
                  style={{
                    left: geo.x,
                    top: geo.y,
                    width: geo.width,
                    height: geo.height,
                    zIndex: z,
                    background: tone.bg,
                    borderColor: highlightId === s.id ? tone.dot : tone.border,
                  }}
                  onPointerDown={() => bringToFront(s.id)}
                  onFocusCapture={() => bringToFront(s.id)}
                >
                  {/* 32px coloured drag handle / window title bar */}
                  <div
                    className="sticky-header flex h-8 shrink-0 cursor-grab touch-none select-none items-center gap-1 px-1.5 active:cursor-grabbing"
                    style={{
                      background: `color-mix(in srgb, ${tone.dot} 13%, transparent)`,
                      borderBottom: `1px solid ${tone.border}`,
                    }}
                    onPointerDown={(e) => beginGesture(e, s, 'move')}
                    title="按住顶部色条拖动便利贴"
                  >
                    <span className="sticky-status-icons flex shrink-0 items-center gap-1">
                      {s.pinned ? (
                        <Pin size={11} strokeWidth={2} className="text-[var(--sem-amber)]" aria-hidden="true" />
                      ) : null}
                      {s.isPublic ? <Globe size={11} strokeWidth={1.9} className="text-success" aria-hidden="true" /> : null}
                    </span>
                    <span className="sticky-header-colors flex shrink-0 items-center gap-0.5">
                      {STICKY_COLORS.map((c) => {
                        const dotTone = toneOf(c);
                        const current = s.color === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => patchSticky(s, { color: c })}
                            disabled={busy}
                            aria-label={`${dotTone.label}${current ? '（当前颜色）' : ''}`}
                            title={dotTone.label}
                            className={cn(
                              'h-2.5 w-2.5 shrink-0 rounded-full border border-foreground/15 transition-all duration-150 hover:scale-125 disabled:cursor-not-allowed',
                              current
                                ? 'opacity-100 ring-1 ring-foreground/50'
                                : 'opacity-45 group-hover:opacity-100',
                            )}
                            style={{ background: dotTone.dot }}
                          />
                        );
                      })}
                    </span>
                    <span className="min-w-0 flex-1" />
                    <span className="sticky-actions flex shrink-0 items-center">
                      <button
                        type="button"
                        onClick={() => togglePublic(s)}
                        disabled={busy}
                        title={s.isPublic ? '设为私密（不再出现在数字花园）' : '公开到数字花园「随想闪念」'}
                        aria-label={s.isPublic ? '设为私密' : '公开到数字花园「随想闪念」'}
                        className={cn(actionBtn, s.isPublic && 'text-success')}
                      >
                        {s.isPublic ? (
                          <Globe size={12} strokeWidth={1.75} />
                        ) : (
                          <Lock size={12} strokeWidth={1.75} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePin(s)}
                        disabled={busy}
                        title={s.pinned ? '取消置顶' : '置顶便利贴（首页优先）'}
                        aria-label={s.pinned ? '取消置顶' : '置顶便利贴'}
                        className={cn(actionBtn, s.pinned && 'text-[var(--sem-amber)]')}
                      >
                        <Pin size={12} strokeWidth={1.75} className={s.pinned ? 'fill-current' : ''} />
                      </button>
                      <button
                        type="button"
                        onClick={() => copySticky(s)}
                        title="复制内容"
                        aria-label="复制便利贴内容"
                        className={actionBtn}
                      >
                        <Copy size={12} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => convertSticky(s, 'task')}
                        disabled={busy || converting}
                        title="转换为待办事项"
                        aria-label="转换为待办事项"
                        className={actionBtn}
                      >
                        {converting ? (
                          <Loader2 size={12} className="animate-spin-slow" />
                        ) : (
                          <ListPlus size={12} strokeWidth={1.75} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => convertSticky(s, 'note')}
                        disabled={busy || converting}
                        title="升级为 Markdown 长笔记"
                        aria-label="升级为 Markdown 长笔记"
                        className={actionBtn}
                      >
                        <FilePlus2 size={12} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        disabled={converting}
                        title="删除便利贴"
                        aria-label="删除便利贴"
                        className={cn(actionBtn, 'hover:bg-destructive/12 hover:text-destructive')}
                      >
                        <Trash2 size={12} strokeWidth={1.75} />
                      </button>
                    </span>
                  </div>

                  {/* Inline editable body */}
                  <textarea
                    data-sticky-content
                    value={draftValue}
                    onChange={(e) => handleStickyTextChange(s.id, e.target.value)}
                    onBlur={() => handleStickyBlur(s.id)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                        e.preventDefault();
                        if (dirtyRef.current.has(s.id)) {
                          saveStickyContentRef.current?.(s.id, { fromBlur: true });
                        }
                      }
                    }}
                    placeholder="写点什么…"
                    aria-label={`便利贴内容：${cardTitle}`}
                    className="orbit-scroll min-h-0 w-full flex-1 resize-none border-0 bg-transparent px-3 py-2 text-[13px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/50"
                  />

                  {/* Tag chips + telemetry */}
                  <div
                    className="flex h-8 shrink-0 items-center gap-1 px-2 text-[10px]"
                    style={{ borderTop: `1px solid ${tone.border}` }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                      {tagEditorId === s.id ? (
                        <input
                          value={tagDraft}
                          onChange={(e) => setTagDraft(e.target.value)}
                          onBlur={(e) => {
                            void commitTags(s.id, e.currentTarget.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void commitTags(s.id, e.currentTarget.value);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setTagEditorId(null);
                            }
                          }}
                          autoFocus
                          onFocus={(e) => e.currentTarget.select()}
                          placeholder="标签，逗号分隔"
                          aria-label="标签（逗号分隔）"
                          className="h-6 w-32 min-w-0 rounded border border-foreground/20 bg-background/50 px-1.5 font-mono text-[10.5px] text-foreground outline-none focus:border-brand/60"
                        />
                      ) : (
                        <>
                          {tags.slice(0, 2).map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setTag(tag === t ? '' : t)}
                              title={`按标签 #${t} 筛选`}
                              className="max-w-[76px] shrink-0 truncate rounded-full border px-1.5 py-px text-[9.5px] text-foreground/70 transition-colors hover:text-foreground"
                              style={{ borderColor: tone.border }}
                            >
                              #{t}
                            </button>
                          ))}
                          {tags.length > 2 ? (
                            <span className="shrink-0 text-[9.5px] text-foreground/45" title={tags.join(', ')}>
                              +{tags.length - 2}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openTagEditor(s);
                            }}
                            title="编辑标签"
                            aria-label={`编辑标签：${cardTitle}`}
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-foreground/45 opacity-0 transition-opacity hover:bg-background/40 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                          >
                            <Tag size={10} strokeWidth={1.75} />
                          </button>
                        </>
                      )}
                    </div>
                    <span
                      className={cn(
                        'shrink-0 whitespace-nowrap text-right font-mono text-[9.5px] tabular-nums text-foreground/50',
                        interacting && 'font-semibold text-foreground/75',
                      )}
                      title={`创建于 ${formatDate(s.createdAt, true) || '—'} · 更新于 ${formatDate(s.updatedAt, true) || '—'}`}
                    >
                      {telemetry}
                    </span>
                  </div>

                  {/* Three-edge resize hot zones */}
                  <div
                    role="presentation"
                    title="拖动调整宽度"
                    onPointerDown={(e) => beginGesture(e, s, 'resize-e')}
                    className="absolute bottom-2 right-0 top-8 z-10 w-1.5 cursor-ew-resize touch-none transition-colors hover:bg-brand/25"
                  />
                  <div
                    role="presentation"
                    title="拖动调整高度"
                    onPointerDown={(e) => beginGesture(e, s, 'resize-s')}
                    className="absolute bottom-0 left-0 right-2 h-1.5 cursor-ns-resize touch-none transition-colors hover:bg-brand/25"
                  />
                  <div
                    role="presentation"
                    title="拖动调整大小"
                    onPointerDown={(e) => beginGesture(e, s, 'resize-se')}
                    className="absolute bottom-0 right-0 z-20 h-4 w-4 cursor-nwse-resize touch-none rounded-tl-md transition-colors hover:bg-brand/20"
                  >
                    <svg
                      viewBox="0 0 12 12"
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1 right-1 h-2.5 w-2.5 text-foreground/30"
                    >
                      <path d="M11 5L5 11M11 8.5L8.5 11" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                    </svg>
                  </div>
                </div>
              );
            })}

            {/* Board overlays */}
            {listError && !items.length ? (
              <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
                <div className="pointer-events-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-border/70 bg-card/95 px-6 py-7 text-center shadow-2xl backdrop-blur-md">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10 text-destructive">
                    <AlertTriangle size={18} />
                  </span>
                  <div>
                    <div className="text-[13.5px] font-semibold text-foreground">便利贴加载失败</div>
                    <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">{listError}</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={reloadList}>
                    <RefreshCw size={13} /> 重试
                  </Button>
                </div>
              </div>
            ) : showBoardLoading ? (
              <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                <div className="flex items-center gap-2 rounded-full border border-border/70 bg-card/90 px-4 py-2 text-[11.5px] text-muted-foreground shadow-lg backdrop-blur-md">
                  <Loader2 size={13} className="animate-spin-slow" /> 正在铺开桌面…
                </div>
              </div>
            ) : showEmptyBoard ? (
              <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
                <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-border/70 bg-card/90 px-6 py-7 text-center shadow-2xl backdrop-blur-md">
                  {hasFilters ? (
                    <>
                      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-border/70 bg-background/50 text-muted-foreground">
                        <Search size={18} />
                      </div>
                      <p className="text-[13.5px] font-semibold text-foreground">没有符合条件的便利贴</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                        换个关键词、颜色或标签试试。
                      </p>
                      <Button variant="outline" size="sm" className="mt-4" onClick={clearFilters}>
                        <X size={12} /> 清除筛选
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-border/70 bg-background/50">
                        <StickyNote size={19} strokeWidth={1.75} className="text-[var(--sem-amber)]" />
                      </div>
                      <p className="text-[13.5px] font-semibold text-foreground">桌面还是空的</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                        选一个颜色，立刻在桌面上贴一张便利贴；之后可以随意拖动和缩放。
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        {STICKY_COLORS.map((c) => {
                          const tone = toneOf(c);
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => quickCreate(c)}
                              disabled={creating}
                              title={`贴上${tone.label}便利贴`}
                              aria-label={`新建${tone.label}便利贴`}
                              className="group flex h-11 w-11 items-center justify-center rounded-xl border border-border/70 bg-background/50 transition-all duration-150 hover:-translate-y-0.5 hover:border-brand/45 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <span
                                className="h-5 w-5 rounded-full ring-2 ring-background/60 transition-transform duration-150 group-hover:scale-110"
                                style={{ background: tone.dot }}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={focusComposer}
                        className="mt-3 text-[10.5px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
                      >
                        或在上方输入一条速记
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        title="删除这条便利贴？"
        description={
          deleteTarget
            ? `「${deleteTarget.content.replace(/\s+/g, ' ').slice(0, 60)}${deleteTarget.content.length > 60 ? '…' : ''}」将被永久删除，无法恢复。`
            : ''
        }
        confirmLabel="删除"
        danger
        busy={deleting}
      />
    </div>
  );
}

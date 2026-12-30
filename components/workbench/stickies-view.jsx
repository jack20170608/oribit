'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  X,
  Pin,
  PinOff,
  Globe,
  Lock,
  Trash2,
  Pencil,
  FilePlus2,
  ListPlus,
  Loader2,
  Lightbulb,
  Tag,
  Check,
  StickyNote,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { Button, IconButton, Input, Textarea, Badge, Switch, Modal, ConfirmDialog, EmptyState, ToggleChip, Label } from '@/components/ui/index.js';
import { api, relativeTime, formatDate } from '@/lib/api.js';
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

function toneOf(color) {
  return COLOR_META[color] || COLOR_META.amber;
}

function sortStickies(list) {
  return [...(list || [])].sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
  });
}

/** Comma-separated tags -> clean array (server also normalizes). */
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

function SearchField({ value, onChange, placeholder, ariaLabel, className }) {
  return (
    <div
      className={cn(
        'flex h-9 min-w-0 items-center gap-2 rounded-[10px] border border-border bg-card/60 px-3 transition-[border-color,box-shadow] duration-150 focus-within:border-brand/60 focus-within:ring-2 focus-within:ring-brand/15',
        className,
      )}
    >
      <Search size={14} className="shrink-0 text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="min-w-0 flex-1 bg-transparent text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground/80 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="清空搜索"
          className="rounded-md p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X size={13} />
        </button>
      ) : null}
    </div>
  );
}

function ColorDots({ value, onChange, size = 20, withAll = false, allActive = false, onAll }) {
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
          全部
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
  const { stickies, contacts, notes, folders, navigate, nav, refresh, toast, openNote } = useWorkbench();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [color, setColor] = useState('');
  const [tag, setTag] = useState('');
  const [publicOnly, setPublicOnly] = useState(false);

  const [items, setItems] = useState(() => sortStickies(stickies));
  const [total, setTotal] = useState((stickies || []).length);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [highlightId, setHighlightId] = useState('');
  const [busyId, setBusyId] = useState('');
  const [convertingId, setConvertingId] = useState('');

  const [draft, setDraft] = useState({ content: '', color: 'amber', tags: '', isPublic: false });
  const [creating, setCreating] = useState(false);
  const composerRef = useRef(null);
  const composerPanelRef = useRef(null);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ content: '', color: 'amber', tags: '', pinned: false, isPublic: false });
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  /* ---------------------------------------------------------------- list --- */

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 260);
    return () => clearTimeout(t);
  }, [query]);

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
        const list = Array.isArray(res?.data?.stickies) ? res.data.stickies : [];
        setItems(sortStickies(list));
        setTotal(Number.isFinite(Number(res?.data?.total)) ? Number(res.data.total) : list.length);
      } catch (err) {
        if (!cancelled) setListError(err?.message || '加载便利贴失败');
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, tag, color, publicOnly, reloadKey]);

  const reloadList = useCallback(() => setReloadKey((k) => k + 1), []);

  /* ------------------------------------------------------- navigation nav --- */

  const focusComposer = useCallback(() => {
    const el = composerPanelRef.current;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    composerRef.current?.focus({ preventScroll: true });
  }, []);

  const openEdit = useCallback((sticky) => {
    if (!sticky) return;
    setEditingId(sticky.id);
    setEditForm({
      content: sticky.content || '',
      color: sticky.color || 'amber',
      tags: (sticky.tags || []).join(', '),
      pinned: !!sticky.pinned,
      isPublic: !!sticky.isPublic,
    });
  }, []);

  useEffect(() => {
    if (!nav?.createNonce) return;
    focusComposer();
  }, [nav?.createNonce, focusComposer]);

  useEffect(() => {
    if (!nav?.stickyId) return;
    const id = nav.stickyId;
    setHighlightId(id);
    const src = (stickies || []).find((s) => s.id === id);
    if (src) openEdit(src);
    const t = setTimeout(() => {
      document.getElementById(`sticky-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav?.stickyId, nav?._nonce]);

  useEffect(() => {
    if (!highlightId) return undefined;
    const t = setTimeout(() => setHighlightId(''), 4200);
    return () => clearTimeout(t);
  }, [highlightId]);

  /* ------------------------------------------------------------- derived --- */

  const tagOptions = useMemo(() => {
    const counts = new Map();
    for (const s of stickies || []) {
      for (const t of s.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
    }
    const sorted = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh-CN'))
      .map(([t]) => t);
    const list = sorted.slice(0, 16);
    if (tag && !list.includes(tag)) list.unshift(tag);
    return list;
  }, [stickies, tag]);

  const publicCount = useMemo(() => (stickies || []).filter((s) => s.isPublic).length, [stickies]);
  const allCount = (stickies || []).length;
  const hasFilters = Boolean(query.trim() || color || tag || publicOnly);
  const editingSticky = editingId ? (stickies || []).find((s) => s.id === editingId) || null : null;

  const clearFilters = () => {
    setQuery('');
    setColor('');
    setTag('');
    setPublicOnly(false);
  };

  /* ----------------------------------------------------------- mutations --- */

  const createSticky = async () => {
    const content = draft.content.trim();
    if (!content) {
      toast.error('先写点什么再保存');
      composerRef.current?.focus();
      return;
    }
    if (creating) return;
    setCreating(true);
    try {
      await api.post('/api/stickies', {
        content,
        color: draft.color,
        tags: splitTags(draft.tags),
        pinned: false,
        isPublic: !!draft.isPublic,
      });
      // Make sure the freshly created sticky is visible under the current filters.
      if (color && color !== draft.color) setColor('');
      if (tag) setTag('');
      if (publicOnly && !draft.isPublic) setPublicOnly(false);
      if (query) setQuery('');
      setDraft({ content: '', color: draft.color, tags: '', isPublic: false });
      await refresh();
      reloadList();
      toast.success(draft.isPublic ? '已保存并公开到「随想闪念」' : '便利贴已保存');
    } catch (err) {
      toast.error(err?.message || '保存便利贴失败');
    } finally {
      setCreating(false);
    }
  };

  const patchSticky = async (sticky, patch, message) => {
    if (busyId) return;
    setBusyId(sticky.id);
    try {
      await api.put(`/api/stickies/${sticky.id}`, patch);
      await refresh();
      reloadList();
      if (message) toast.success(message);
    } catch (err) {
      toast.error(err?.message || '更新便利贴失败');
    } finally {
      setBusyId('');
    }
  };

  const togglePin = (sticky) => patchSticky(sticky, { pinned: !sticky.pinned }, sticky.pinned ? '已取消置顶' : '已置顶');
  const togglePublic = (sticky) =>
    patchSticky(
      sticky,
      { isPublic: !sticky.isPublic },
      sticky.isPublic ? '已设为私密，不再出现在数字花园' : '已公开，将出现在数字花园「随想闪念」',
    );

  const saveEdit = async () => {
    if (!editingId || savingEdit) return;
    const content = editForm.content.trim();
    if (!content) {
      toast.error('便利贴内容不能为空');
      return;
    }
    setSavingEdit(true);
    try {
      await api.put(`/api/stickies/${editingId}`, {
        content,
        color: editForm.color,
        tags: splitTags(editForm.tags),
        pinned: !!editForm.pinned,
        isPublic: !!editForm.isPublic,
      });
      await refresh();
      reloadList();
      setEditingId(null);
      toast.success('便利贴已更新');
    } catch (err) {
      toast.error(err?.message || '保存修改失败');
    } finally {
      setSavingEdit(false);
    }
  };

  const convertSticky = async (sticky, to) => {
    if (convertingId) return;
    setConvertingId(sticky.id);
    try {
      const res = await api.post(`/api/stickies/${sticky.id}/convert`, { to });
      await refresh();
      reloadList();
      if (editingId === sticky.id) setEditingId(null);
      const noteId = res?.data?.note?.id;
      if (to === 'note') {
        if (noteId) {
          toast.success('已转为正式笔记，便利贴已移出便利贴墙', {
            action: { label: '打开笔记', onClick: () => openNote(noteId) },
          });
        } else {
          toast.success('已转为正式笔记，便利贴已移出便利贴墙');
        }
      } else {
        toast.success('已转为待办任务，便利贴已移出便利贴墙');
      }
    } catch (err) {
      toast.error(err?.message || '转换为笔记/待办失败');
    } finally {
      setConvertingId('');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.del(`/api/stickies/${deleteTarget.id}`);
      await refresh();
      reloadList();
      if (editingId === deleteTarget.id) setEditingId(null);
      toast.success('便利贴已删除');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || '删除便利贴失败');
    } finally {
      setDeleting(false);
    }
  };

  /* ---------------------------------------------------------------- view --- */

  const showInitialSkeleton = loadingList && items.length === 0 && !listError;

  return (
    <div className="orbit-scroll h-full">
      <div className="mx-auto w-full max-w-[1420px] px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
        {/* Header */}
        <div className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-3">
          <div className="min-w-0 flex-1 basis-[220px]">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-2.5 py-1">
                <Lock size={11} /> 默认私密 · 仅公开后进入数字花园
              </span>
            </div>
            <h2 className="text-balance text-[22px] font-semibold tracking-tight text-foreground sm:text-[26px]">灵感便利贴</h2>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted-foreground">
              随手记下灵感，停在这里；成熟的想法可以一键转为正式笔记或待办任务。
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="搜索便利贴内容、标签…"
              ariaLabel="搜索便利贴"
              className="min-w-0 flex-1 basis-[170px] sm:w-[250px] sm:flex-none"
            />
            <Button variant="primary" size="md" onClick={focusComposer}>
              <Plus size={15} strokeWidth={2.3} /> 新建便利贴
            </Button>
          </div>
        </div>

        {/* Stats + tip */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/50 px-3 py-1 text-[11px] text-muted-foreground">
            <StickyNote size={12} className="text-brand" />
            <span className="font-medium text-foreground/85">{hasFilters ? `${total} 条匹配` : `${total} 条便利贴`}</span>
            {hasFilters ? <span className="opacity-70">/ 共 {allCount} 条</span> : null}
            <span className="h-3 w-px bg-border" />
            <Globe size={11} /> 公开 {publicCount}
          </span>
          {loadingList && items.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 size={12} className="animate-spin-slow" /> 正在刷新…
            </span>
          ) : null}
        </div>

        <div className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-brand/20 bg-brand/[0.06] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          <Lightbulb size={14} className="mt-0.5 shrink-0 text-brand" />
          <p className="min-w-0">
            <span className="font-medium text-foreground/85">小贴士</span> · 点击卡片正文即可编辑；
            <span className="text-foreground/80">「转笔记」</span>会生成带标签的 Markdown 笔记，
            <span className="text-foreground/80">「转待办」</span>会生成一条待办并保留原文；
            <span className="text-foreground/80">「公开」</span>后才会出现在数字花园的「随想闪念」。
          </p>
        </div>

        {/* Composer */}
        <section ref={composerPanelRef} className="orbit-panel mb-4 overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2 text-[11.5px] font-medium text-muted-foreground">
              <Lightbulb size={13} className="shrink-0 text-brand" />
              <span className="truncate">随手记一条</span>
              <span className="hidden truncate text-[10.5px] opacity-70 sm:inline">第一行会成为转笔记时的标题</span>
            </div>
            <span className="hidden shrink-0 text-[10.5px] text-muted-foreground/70 md:inline">Ctrl / ⌘ + Enter 保存</span>
          </div>
          <div className="p-3">
            <Textarea
              ref={composerRef}
              rows={3}
              value={draft.content}
              onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  createSticky();
                }
              }}
              placeholder="记下此刻的灵感，支持换行…"
              aria-label="新便利贴内容"
              className="min-h-[88px]"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              <ColorDots value={draft.color} onChange={(c) => setDraft((d) => ({ ...d, color: c }))} size={22} />
              <div className="flex min-w-0 flex-1 basis-[150px] items-center gap-1.5">
                <Tag size={13} className="shrink-0 text-muted-foreground" />
                <Input
                  value={draft.tags}
                  onChange={(e) => setDraft((d) => ({ ...d, tags: e.target.value }))}
                  placeholder="标签，用逗号分隔"
                  aria-label="新便利贴标签"
                  className="h-8"
                />
              </div>
              <div className="flex items-center gap-2" title="公开的便利贴会出现在数字花园「随想闪念」">
                <Switch
                  checked={draft.isPublic}
                  onChange={(v) => setDraft((d) => ({ ...d, isPublic: v }))}
                  label="公开这条便利贴"
                  size="sm"
                />
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, isPublic: !d.isPublic }))}
                  className={cn(
                    'inline-flex items-center gap-1 text-[11.5px] font-medium transition-colors',
                    draft.isPublic ? 'text-brand' : 'text-muted-foreground hover:text-foreground',
                  )}
                  aria-label={draft.isPublic ? '设为私密' : '设为公开'}
                >
                  {draft.isPublic ? <Globe size={12} /> : <Lock size={12} />}
                  {draft.isPublic ? '公开' : '私密'}
                </button>
              </div>
              <Button
                variant="primary"
                size="sm"
                className="ml-auto"
                onClick={createSticky}
                disabled={creating || !draft.content.trim()}
              >
                {creating ? <Loader2 size={13} className="animate-spin-slow" /> : <Plus size={13} strokeWidth={2.3} />}
                保存
              </Button>
            </div>
          </div>
        </section>

        {/* Filters */}
        <div className="orbit-panel mb-4 flex flex-col gap-2.5 p-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
              <Tag size={11} /> 颜色
            </span>
            <ColorDots value={color} onChange={setColor} size={22} withAll allActive={!color} onAll={() => setColor('')} />
            <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" />
            <ToggleChip active={publicOnly} onClick={() => setPublicOnly((v) => !v)} title="只看已公开到数字花园的便利贴">
              <Globe size={11} /> 仅公开
            </ToggleChip>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X size={11} /> 清除筛选
              </button>
            ) : null}
          </div>
          {tagOptions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
                <Tag size={11} /> 标签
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

        {/* Wall */}
        {listError ? (
          <div className="orbit-panel flex flex-col items-center gap-3 px-5 py-12 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10 text-destructive">
              <AlertTriangle size={18} />
            </span>
            <div>
              <div className="text-[13.5px] font-semibold text-foreground">便利贴加载失败</div>
              <p className="mx-auto mt-1 max-w-md break-words text-xs leading-relaxed text-muted-foreground">{listError}</p>
            </div>
            <Button variant="outline" size="sm" onClick={reloadList}>
              <RefreshCw size={13} /> 重试
            </Button>
          </div>
        ) : showInitialSkeleton ? (
          <div className="grid-masonry columns-1 sm:columns-2 xl:columns-3 2xl:columns-4" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="orbit-skeleton h-[132px] w-full rounded-[18px]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="orbit-panel">
            <EmptyState
              icon={<StickyNote size={18} />}
              title={hasFilters ? '没有匹配的便利贴' : '还没有便利贴'}
              description={
                hasFilters
                  ? '换个关键词或颜色试试，也可以清除全部筛选查看所有便利贴。'
                  : '把脑子里闪过的念头先放到这里，稍后可以一键变成笔记或待办。'
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    <X size={13} /> 清除筛选
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={focusComposer}>
                    <Plus size={13} /> 写下第一条灵感
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <div className="grid-masonry columns-1 sm:columns-2 xl:columns-3 2xl:columns-4">
            {items.map((s) => {
              const tone = toneOf(s.color);
              const busy = busyId === s.id;
              const converting = convertingId === s.id;
              return (
                <article
                  key={s.id}
                  id={`sticky-card-${s.id}`}
                  className={cn(
                    'group relative break-inside-avoid rounded-[18px] border p-3.5 shadow-sm transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5',
                    highlightId === s.id ? 'ring-2 ring-brand ring-offset-2 ring-offset-[var(--background)]' : '',
                    busy || converting ? 'opacity-80' : '',
                  )}
                  style={{
                    background: `linear-gradient(160deg, ${tone.bg}, ${tone.bg})`,
                    borderColor: highlightId === s.id ? tone.dot : tone.border,
                  }}
                >
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tone.dot }} />
                    {s.pinned ? (
                      <Badge tone="brand" className="gap-0.5">
                        <Pin size={9} /> 置顶
                      </Badge>
                    ) : null}
                    <Badge tone={s.isPublic ? 'success' : 'neutral'}>
                      {s.isPublic ? <Globe size={9} /> : <Lock size={9} />}
                      {s.isPublic ? '公开' : '私密'}
                    </Badge>
                    <span
                      className="ml-auto shrink-0 pl-1 text-[10px] text-muted-foreground"
                      title={`创建于 ${formatDate(s.createdAt, true) || '—'} · 更新于 ${formatDate(s.updatedAt, true) || '—'}`}
                    >
                      {relativeTime(s.updatedAt)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    title="点击编辑这条便利贴"
                    className="block w-full whitespace-pre-wrap break-words text-left text-[13px] leading-relaxed text-foreground/90 transition-colors hover:text-foreground"
                  >
                    {s.content}
                  </button>

                  {(s.tags || []).length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {(s.tags || []).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTag((cur) => (cur === t ? '' : t))}
                          title={`按标签 #${t} 筛选`}
                          className="rounded-full border px-2 py-[2px] text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                          style={{ borderColor: tone.border, background: 'color-mix(in srgb, var(--card) 45%, transparent)' }}
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-3 flex items-center gap-0.5 border-t pt-2" style={{ borderTopColor: tone.border }}>
                    <IconButton
                      size="icon-sm"
                      onClick={() => togglePin(s)}
                      disabled={busy || converting}
                      title={s.pinned ? '取消置顶' : '置顶'}
                      aria-label={s.pinned ? `取消置顶：${s.content.slice(0, 20)}` : `置顶：${s.content.slice(0, 20)}`}
                      className={s.pinned ? 'text-brand' : ''}
                    >
                      {busy ? (
                        <Loader2 size={13} className="animate-spin-slow" />
                      ) : s.pinned ? (
                        <PinOff size={14} />
                      ) : (
                        <Pin size={14} />
                      )}
                    </IconButton>
                    <IconButton
                      size="icon-sm"
                      onClick={() => togglePublic(s)}
                      disabled={busy || converting}
                      title={
                        s.isPublic
                          ? '取消公开（公开的便利贴会出现在数字花园「随想闪念」）'
                          : '公开（公开的便利贴会出现在数字花园「随想闪念」）'
                      }
                      aria-label={s.isPublic ? '设为私密' : '公开到数字花园「随想闪念」'}
                      className={s.isPublic ? 'text-success' : ''}
                    >
                      {s.isPublic ? <Globe size={14} /> : <Lock size={14} />}
                    </IconButton>
                    <span className="mx-1 h-4 w-px bg-foreground/10" />
                    <IconButton
                      size="icon-sm"
                      onClick={() => openEdit(s)}
                      disabled={busy || converting}
                      title="编辑"
                      aria-label={`编辑便利贴：${s.content.slice(0, 20)}`}
                    >
                      <Pencil size={13} />
                    </IconButton>
                    <IconButton
                      size="icon-sm"
                      onClick={() => setDeleteTarget(s)}
                      disabled={busy || converting}
                      title="删除"
                      aria-label={`删除便利贴：${s.content.slice(0, 20)}`}
                      className="ml-auto text-muted-foreground hover:bg-destructive/12 hover:text-destructive"
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>

                  <div className="mt-1.5 flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="xs"
                      className="min-w-0 flex-1"
                      onClick={() => convertSticky(s, 'note')}
                      disabled={converting || busy}
                      title="转为正式 Markdown 笔记"
                    >
                      {converting ? <Loader2 size={12} className="animate-spin-slow" /> : <FilePlus2 size={12} />}
                      <span className="truncate">转笔记</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="xs"
                      className="min-w-0 flex-1"
                      onClick={() => convertSticky(s, 'task')}
                      disabled={converting || busy}
                      title="转为待办任务"
                    >
                      {converting ? <Loader2 size={12} className="animate-spin-slow" /> : <ListPlus size={12} />}
                      <span className="truncate">转待办</span>
                    </Button>
                  </div>
                </article>
              );
            })}

            {/* "+" card */}
            <button
              type="button"
              onClick={focusComposer}
              className="flex w-full break-inside-avoid items-center justify-center gap-2 rounded-[18px] border border-dashed border-border bg-card/30 px-3 py-5 text-[12px] font-medium text-muted-foreground transition-colors hover:border-brand/45 hover:bg-brand/[0.06] hover:text-foreground"
            >
              <Plus size={14} /> 写一条新灵感
            </button>
          </div>
        )}
      </div>

      {/* Edit modal */}
      <Modal
        open={!!editingId}
        onClose={savingEdit ? undefined : () => setEditingId(null)}
        title="编辑便利贴"
        description="修改内容、颜色、标签与可见范围。"
        size="md"
        headerIcon={<Pencil size={16} />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingId(null)} disabled={savingEdit}>
              取消
            </Button>
            <Button variant="primary" onClick={saveEdit} disabled={savingEdit || !editForm.content.trim()}>
              {savingEdit ? <Loader2 size={14} className="animate-spin-slow" /> : <Check size={14} />}
              保存修改
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="sticky-edit-content" hint={`${editForm.content.length} 字`}>
              内容
            </Label>
            <Textarea
              id="sticky-edit-content"
              data-autofocus
              rows={7}
              value={editForm.content}
              onChange={(e) => setEditForm((f) => ({ ...f, content: e.target.value }))}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  saveEdit();
                }
              }}
              placeholder="写点什么…"
              aria-label="便利贴内容"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mb-1.5 text-[11.5px] font-medium text-muted-foreground">颜色</div>
              <ColorDots value={editForm.color} onChange={(c) => setEditForm((f) => ({ ...f, color: c }))} size={24} />
            </div>
            <div className="min-w-0 flex-1 basis-[160px]">
              <Label htmlFor="sticky-edit-tags" hint="逗号分隔">
                标签
              </Label>
              <Input
                id="sticky-edit-tags"
                value={editForm.tags}
                onChange={(e) => setEditForm((f) => ({ ...f, tags: e.target.value }))}
                placeholder="例如：灵感, 架构"
                aria-label="便利贴标签"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/70 bg-card/50 px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-foreground">置顶</div>
                <div className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">置顶的便利贴会排在最前面。</div>
              </div>
              <Switch
                checked={editForm.pinned}
                onChange={(v) => setEditForm((f) => ({ ...f, pinned: v }))}
                label="置顶便利贴"
                size="sm"
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/70 bg-card/50 px-3 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-foreground">
                  {editForm.isPublic ? <Globe size={12} className="text-success" /> : <Lock size={12} />}
                  公开
                </div>
                <div className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                  公开的便利贴会出现在数字花园「随想闪念」。
                </div>
              </div>
              <Switch
                checked={editForm.isPublic}
                onChange={(v) => setEditForm((f) => ({ ...f, isPublic: v }))}
                label="公开便利贴到数字花园"
                size="sm"
              />
            </div>
          </div>

          {editingSticky ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
              <span>创建于 {formatDate(editingSticky.createdAt, true) || '—'}</span>
              <span>最近更新 {formatDate(editingSticky.updatedAt, true) || '—'}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-border/70 bg-card/40 px-3 py-2.5 text-[11px] text-muted-foreground">
            <FilePlus2 size={13} className="shrink-0 text-brand" />
            <span className="min-w-0 flex-1">也可以在卡片底部把这条便利贴一键转为笔记或待办，原便利贴会自动移出。</span>
          </div>
        </div>
      </Modal>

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

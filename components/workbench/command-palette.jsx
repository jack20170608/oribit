'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  FileText,
  Bookmark,
  ListChecks,
  StickyNote,
  UsersRound,
  Plus,
  CalendarDays,
  Sparkles,
  Settings,
  ArrowRight,
  CornerDownLeft,
  Loader2,
  Command,
  Pin,
  Zap,
} from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { useWorkbench } from './workbench-context.jsx';
import { NAV_ITEMS, SECONDARY_ITEMS } from './nav-items.js';
import { VibrantIcon, MODULE_ICON_SPEC } from './module-icons.jsx';
import { api } from '@/lib/api.js';
import { relativeTime } from '@/lib/api.js';
import { toast } from 'sonner';
import { cn } from '@/lib/utils.js';

const TYPE_META = {
  note: { icon: FileText, glyph: 'notes', label: '笔记', tone: 'blue' },
  bookmark: { icon: Bookmark, glyph: 'bookmarks', label: '书签', tone: 'violet' },
  task: { icon: ListChecks, glyph: 'tasks', label: '待办', tone: 'emerald' },
  sticky: { icon: StickyNote, glyph: 'stickies', label: '便利贴', tone: 'amber' },
  contact: { icon: UsersRound, glyph: 'contacts', label: '联系人', tone: 'rose' },
};

function truncate(text, n = 70) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export default function CommandPalette() {
  const {
    searchOpen,
    setSearchOpen,
    navigate,
    openNote,
    refresh,
    notes,
    modKey,
    folders,
  } = useWorkbench();
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [partial, setPartial] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const requestSeq = useRef(0);

  const close = useCallback(() => setSearchOpen(false), [setSearchOpen]);

  // Reset when opened and focus the input
  useEffect(() => {
    if (!searchOpen) return undefined;
    setQuery('');
    setGroups([]);
    setActiveIndex(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [searchOpen]);

  const createNote = useCallback(async () => {
    try {
      const res = await api.post('/api/notes', { title: '未命名笔记', content: '' });
      await refresh();
      close();
      openNote(res.data.note.id);
    } catch (err) {
      toast.error(err?.message || '新建笔记失败');
    }
  }, [close, openNote, refresh]);

  const openDaily = useCallback(async () => {
    try {
      const res = await api.post('/api/notes/daily', {});
      await refresh();
      close();
      openNote(res.data.note.id);
      toast.success(res.data.created ? '已创建今日日记' : '已打开今日日记');
    } catch (err) {
      toast.error(err?.message || '打开今日日记失败');
    }
  }, [close, openNote, refresh]);

  const commands = useMemo(() => {
    const list = [
      { key: 'cmd:new', label: '新建笔记', hint: '在草稿箱开始写作', icon: Plus, tone: 'blue', run: createNote },
      { key: 'cmd:daily', label: '打开今日日记', hint: '继续今天的记录，首次打开时自动创建', icon: CalendarDays, glyph: 'daily', tone: 'rose', run: openDaily },
      ...NAV_ITEMS.map((item) => ({
        key: `nav:${item.id}`,
        label: `前往 ${item.label}`,
        hint: item.hint,
        icon: item.icon,
        glyph: MODULE_ICON_SPEC[item.id]?.glyph,
        tone: MODULE_ICON_SPEC[item.id]?.tone || 'indigo',
        badge: item.shortcut ? `${modKey}${item.shortcut}` : '',
        run: () => {
          close();
          navigate(item.id);
        },
      })),
      ...SECONDARY_ITEMS.map((item) => ({
        key: `nav:${item.id}`,
        label: `前往 ${item.label}`,
        hint: item.hint,
        icon: item.icon,
        glyph: MODULE_ICON_SPEC[item.id]?.glyph,
        tone: MODULE_ICON_SPEC[item.id]?.tone || 'indigo',
        badge: item.shortcut ? `${modKey}${item.shortcut}` : '',
        run: () => {
          close();
          navigate(item.id);
        },
      })),
      {
        key: 'cmd:bookmarklet',
        label: '安装浏览器一键收藏（Bookmarklet）',
        hint: '拖入书签栏，在任意网页免插件收藏到 Orbit',
        icon: Zap,
        glyph: 'clip',
        tone: 'amber',
        run: () => {
          close();
          navigate('bookmarks', { tool: 'bookmarklet' });
        },
      },
      {
        key: 'cmd:garden',
        label: '打开数字花园',
        hint: '在新标签页查看公开笔记与随想',
        icon: Sparkles,
        glyph: 'garden',
        tone: 'pink',
        badge: '↗',
        run: () => {
          close();
          window.open('/showcase', '_blank', 'noopener,noreferrer');
        },
      },
      {
        key: 'cmd:settings',
        label: '切换主题与外观',
        hint: '16 套主题 · 8 种强调色 · 3 种字体',
        icon: Settings,
        glyph: 'appearance',
        tone: 'indigo',
        badge: `${modKey},`,
        run: () => {
          close();
          navigate('settings');
        },
      },
    ];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    const filtered = list.filter((c) => `${c.label} ${c.hint}`.toLowerCase().includes(q));
    // recent notes for an empty query are rendered separately
    return filtered.slice(0, 5);
  }, [close, createNote, navigate, openDaily, query, modKey]);

  // Recent notes shown while the query is empty
  const recentNotes = useMemo(() => {
    if (query.trim()) return [];
    return [...(notes || [])]
      .filter((n) => !n.trashedAt)
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
      .slice(0, 5)
      .map((n) => ({
        key: `recent:${n.id}`,
        type: 'note',
        label: n.title,
        hint: `${folderName(folders, n.folderId)} · ${relativeTime(n.updatedAt)}`,
        icon: FileText,
        run: () => {
          close();
          openNote(n.id);
        },
        raw: n,
      }));
  }, [close, folders, notes, openNote, query]);

  function folderName(folderList, id) {
    return folderList?.find((f) => f.id === id)?.name || '草稿箱';
  }

  // Server search across modules with debounce
  useEffect(() => {
    if (!searchOpen) return undefined;
    const q = query.trim();
    setPartial(false);
    setGroups([]);
    setActiveIndex(0);
    if (!q) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const enc = encodeURIComponent(q);
        const sources = [
          ['note', 'notes', '&limit=6'], ['bookmark', 'bookmarks', '&pageSize=6'],
          ['task', 'tasks'], ['sticky', 'stickies'], ['contact', 'contacts'],
        ];
        const results = await Promise.allSettled(sources.map(([, key, params = '']) =>
          api.get(`/api/${key}?q=${enc}${params}`, { signal: controller.signal }),
        ));
        if (controller.signal.aborted || seq !== requestSeq.current) return;
        setPartial(results.some((r) => r.status === 'rejected'));
        const next = [];
        const pushGroup = (type, items) => {
          if (!items.length) return;
          next.push({
            type,
            label: TYPE_META[type].label,
            items: items.slice(0, 6).map((raw) => buildResult(type, raw, { close, openNote, navigate, folders, toast })),
          });
        };
        sources.forEach(([type, key], i) => pushGroup(type, results[i].value?.data?.[key] || []));
        setGroups(next);
        setActiveIndex(0);
      } finally {
        if (!controller.signal.aborted && seq === requestSeq.current) setLoading(false);
      }
    }, 140);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [close, folders, navigate, openNote, query, searchOpen]);

  const flatItems = useMemo(() => {
    if (!query.trim()) return [...recentNotes, ...commands];
    return [...groups.flatMap((g) => g.items), ...commands];
  }, [commands, groups, query, recentNotes]);

  // Clamp active index when the list size changes
  useEffect(() => {
    setActiveIndex((idx) => (flatItems.length === 0 ? 0 : Math.min(idx, flatItems.length - 1)));
  }, [flatItems.length]);

  // Keep the active row visible
  useEffect(() => {
    const el = listRef.current?.querySelector('[data-active="true"]');
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, flatItems.length]);

  const runItem = useCallback(
    (item) => {
      if (!item) return;
      try {
        item.run?.();
      } catch (err) {
        toast.error(err?.message || '操作失败');
      }
    },
    [],
  );

  if (!searchOpen || typeof document === 'undefined') return null;

  const hasQuery = !!query.trim();
  let runningIndex = -1;
  const renderRow = (item) => {
    runningIndex += 1;
    const index = runningIndex;
    const active = index === activeIndex;
    const Icon = item.icon;
    return (
      <button
        key={item.key}
        id={`orbit-option-${index}`}
        type="button"
        role="option"
        aria-selected={active}
        data-active={active}
        onMouseMove={() => setActiveIndex(index)}
        onClick={() => runItem(item)}
        className={cn(
          'group flex w-full items-center gap-3 rounded-[7px] px-2.5 py-2 text-left transition-colors',
          active
            ? 'bg-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-border/75'
            : 'hover:bg-accent/55',
        )}
      >
        <VibrantIcon
          icon={Icon}
          glyph={item.type ? TYPE_META[item.type]?.glyph : item.glyph}
          tone={item.type ? TYPE_META[item.type]?.tone : item.tone || 'indigo'}
          size="sm"
          variant="glass"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-base font-medium text-foreground">{item.label}</span>
            {item.pinned ? <Pin size={11} className="shrink-0 text-brand" /> : null}
          </span>
          {item.hint ? <span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.hint}</span> : null}
        </span>
        {item.badge ? (
          <span className="orbit-kbd">{item.badge}</span>
        ) : active ? (
          <CornerDownLeft size={13} className="shrink-0 text-muted-foreground" />
        ) : null}
      </button>
    );
  };

  return (
    <Dialog.Root open={searchOpen} onOpenChange={setSearchOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="orbit-overlay animate-fade-in" />
        <Dialog.Content
          aria-describedby={undefined}
          className="animate-rise fixed left-1/2 top-[10dvh] z-[95] flex max-h-[78dvh] w-[min(660px,calc(100vw-20px))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-input bg-surface-elevated shadow-[0_22px_72px_-24px_var(--shadow-color)]"
        >
          <Dialog.Title className="sr-only">全局命令面板</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-border px-4 py-3.5 focus-within:border-brand/60">
            <Search size={17} className="shrink-0 text-brand" />
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded="true"
              aria-controls="orbit-results"
              aria-activedescendant={flatItems.length ? `orbit-option-${activeIndex}` : undefined}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((i) => (flatItems.length ? (i + 1) % flatItems.length : 0));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((i) => (flatItems.length ? (i - 1 + flatItems.length) % flatItems.length : 0));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  runItem(flatItems[activeIndex]);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  close();
                }
              }}
              placeholder="搜索内容或输入命令…"
              aria-label="搜索或跳转"
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-lg text-foreground outline-none! placeholder:text-muted-foreground"
            />
            {loading ? <Loader2 size={15} className="animate-spin-slow text-muted-foreground" /> : null}
            <span className="orbit-kbd hidden sm:inline-flex">ESC</span>
          </div>

          {partial && <p role="status" className="px-4 pt-2 text-xs text-warning">部分资料未能加载，结果可能不完整。</p>}
          <div ref={listRef} id="orbit-results" role="listbox" aria-label="搜索结果" className="orbit-scroll min-h-0 flex-1 p-2">
            {!hasQuery ? (
              <>
                {recentNotes.length ? (
                  <div className="mb-1">
                    <div className="px-4 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      最近编辑
                    </div>
                    {recentNotes.map(renderRow)}
                  </div>
                ) : null}
                {commands.length ? (
                  <div>
                    <div className="px-4 pb-1.5 pt-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      快捷指令
                    </div>
                    {commands.map(renderRow)}
                  </div>
                ) : null}
              </>
            ) : loading && flatItems.length === 0 ? (
              <div className="flex items-center justify-center gap-2 px-4 py-12 text-xs text-muted-foreground">
                <Loader2 size={14} className="animate-spin-slow" /> 正在检索全库…
              </div>
            ) : flatItems.length === 0 ? (
              <div className="orbit-empty-state">
                <Search size={20} className="opacity-50" />
                <div className="text-base font-medium text-foreground">没有找到匹配的结果</div>
                <div className="max-w-sm text-sm leading-relaxed">
                  试试空格多词 AND、引号精确短语、<code className="rounded bg-muted px-1">tag:架构</code>、
                  <code className="rounded bg-muted px-1">is:public</code> 或 <code className="rounded bg-muted px-1">-草稿</code> 排除词。
                </div>
              </div>
            ) : (
              [...groups, ...(commands.length ? [{ type: 'command', label: '快捷指令', items: commands }] : [])].map((group) => (
                <div key={group.type} className="mb-1">
                  <div className="flex items-center gap-2 px-4 pb-1.5 pt-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    {group.label}
                    <span className="text-muted-foreground">{group.items.length}</span>
                  </div>
                  {group.items.map(renderRow)}
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="orbit-kbd">↑</span>
              <span className="orbit-kbd">↓</span> 选择
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="orbit-kbd">↵</span> 打开
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <span className="orbit-kbd">{modKey}K</span> 关闭
            </span>
            <span className="ml-auto hidden items-center gap-1 lg:inline-flex">
              <Command size={11} /> 联系人回车复制首选渠道 · 书签回车新标签打开
            </span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function buildResult(type, raw, { close, openNote, navigate, folders, toast }) {
  if (type === 'note') {
    const folder = folders?.find((f) => f.id === raw.folderId);
    return {
      key: `note:${raw.id}`,
      type,
      label: raw.title,
      hint: `${folder?.name || (raw.folderId === '__trash__' ? '回收站' : '草稿箱')} · ${truncate(raw.excerpt || '暂无摘要', 58)}`,
      icon: FileText,
      pinned: raw.pinned,
      raw,
      run: () => {
        close();
        openNote(raw.id);
      },
    };
  }
  if (type === 'bookmark') {
    return {
      key: `bookmark:${raw.id}`,
      type,
      label: raw.title,
      hint: `${raw.url}`,
      icon: Bookmark,
      pinned: raw.pinned,
      raw,
      run: () => {
        close();
        window.open(raw.url, '_blank', 'noopener,noreferrer');
      },
    };
  }
  if (type === 'task') {
    return {
      key: `task:${raw.id}`,
      type,
      label: raw.title,
      hint: `${raw.status === 'done' ? '已完成' : raw.status === 'in_progress' ? '进行中' : '待办'} · ${raw.priority || 'medium'}${raw.dueDate ? ` · ${raw.dueDate}` : ''}`,
      icon: ListChecks,
      raw,
      run: () => {
        close();
        navigate('tasks', { taskId: raw.id });
      },
    };
  }
  if (type === 'sticky') {
    return {
      key: `sticky:${raw.id}`,
      type,
      label: truncate(raw.content, 64),
      hint: `便利贴${raw.isPublic ? ' · 已公开' : ' · 私密'} · ${(raw.tags || []).join(' ')}`,
      icon: StickyNote,
      pinned: raw.pinned,
      raw,
      run: () => {
        close();
        navigate('stickies', { stickyId: raw.id });
      },
    };
  }
  // contact
  const primary = (raw.channels || []).find((c) => c.primary) || (raw.channels || [])[0];
  return {
    key: `contact:${raw.id}`,
    type,
    label: raw.name,
    hint: `${raw.role || ''}${raw.organization ? ` · ${raw.organization}` : ''}${primary ? ` · ${primary.label || primary.type}: ${primary.value}` : ''}`,
    icon: UsersRound,
    raw,
    run: async () => {
      close();
      if (!primary?.value) {
        navigate('contacts', { contactId: raw.id });
        return;
      }
      try {
        await navigator.clipboard.writeText(primary.value);
        toast.success(`已复制 ${raw.name} 的首选渠道：${primary.value}`);
      } catch {
        toast.message(`${raw.name}：${primary.value}`, { description: '浏览器未授权剪贴板，请手动复制' });
      }
    },
  };
}

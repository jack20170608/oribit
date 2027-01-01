'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  RefreshCw,
  GitBranch,
  Archive,
  FileJson,
  Search,
  RotateCcw,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { NAV_ITEMS, SECONDARY_ITEMS } from './nav-items.js';
import { ModuleIcon, VibrantIcon } from './module-icons.jsx';
import { cn } from '@/lib/utils.js';
import { api } from '@/lib/api.js';

const SECTIONS_KEY = 'favhub:sidebar-sections';
const SECTION_DEFAULTS = { workbench: true, tags: true, more: false, tools: false };
const primary = NAV_ITEMS.slice(0, 5);
const secondary = NAV_ITEMS.slice(5);

export function OrbitMark({ size = 28, className }) {
  return (
    <span
      className={cn(
        'orbit-brand-mark relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[8px]',
        className,
      )}
      style={{
        width: size,
        height: size,
        background: 'linear-gradient(160deg, #23273a 0%, #12141e 100%)',
        border: '1px solid rgba(148, 163, 255, 0.24)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), 0 3px 10px -2px rgba(8, 10, 18, 0.55)',
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 36 36" width={size} height={size} fill="none">
        <defs>
          <radialGradient id="orbit-core-grad" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#a5b4fc" />
          </radialGradient>
          <linearGradient id="orbit-ring-grad" x1="4" y1="24" x2="32" y2="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#818cf8" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#e2e8f0" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.88" />
          </linearGradient>
        </defs>
        <circle cx="18" cy="18" r="4.4" fill="url(#orbit-core-grad)" />
        <ellipse
          className="orbit-ring-a"
          cx="18"
          cy="18"
          rx="12.8"
          ry="5.5"
          stroke="url(#orbit-ring-grad)"
          strokeWidth="1.75"
          transform="rotate(-28 18 18)"
        />
        <ellipse
          cx="18"
          cy="18"
          rx="12.8"
          ry="5.5"
          stroke="#94a3b8"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          transform="rotate(42 18 18)"
        />
        <circle cx="29" cy="11.8" r="1.8" fill="#c7d2fe" />
      </svg>
    </span>
  );
}

function useSections() {
  const [sections, setSections] = useState(() => {
    try {
      return { ...SECTION_DEFAULTS, ...JSON.parse(localStorage.getItem(SECTIONS_KEY) || '{}') };
    } catch {
      return SECTION_DEFAULTS;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(SECTIONS_KEY, JSON.stringify(sections));
    } catch {
      /* ignore */
    }
  }, [sections]);
  const toggle = useCallback((id) => {
    setSections((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);
  return [sections, toggle];
}

function AccordionSection({ title, open, onToggle, right, children }) {
  return (
    <section className="mb-3 mt-1.5">
      <div className="flex h-7 items-center justify-between gap-1 px-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="group flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronDown
            size={12}
            strokeWidth={1.75}
            className={cn('shrink-0 transition-transform duration-200', open ? 'rotate-0' : '-rotate-90')}
          />
          <span className="truncate">{title}</span>
        </button>
        <div className="flex shrink-0 items-center gap-1">{right}</div>
      </div>
      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </section>
  );
}

function NavRow({ item, active, count, onNavigate }) {
  const { navigate, modKey } = useWorkbench();
  return (
    <button
      type="button"
      onClick={() => {
        navigate(item.id);
        onNavigate?.();
      }}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-(--nav-height) w-full items-center gap-2.5 rounded-[7px] px-2 text-left text-base transition-colors',
        active
          ? 'bg-brand/12 font-semibold text-brand ring-1 ring-brand/22'
          : 'text-foreground/80 hover:bg-accent/65 hover:text-foreground',
      )}
    >
      {active ? (
        <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[2.5px] rounded-r-full bg-brand" />
      ) : null}
      <ModuleIcon id={item.id} size="sm" className={active ? 'text-brand' : 'text-muted-foreground group-hover:text-foreground'} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {typeof count === 'number' && count > 0 ? (
        <span
          aria-hidden="true"
          className={cn(
            'shrink-0 font-mono text-xs tabular-nums transition-opacity',
            item.shortcut ? 'group-hover:hidden group-focus-visible:hidden' : '',
            active ? 'text-brand/85' : 'text-muted-foreground/75',
          )}
        >
          {count}
        </span>
      ) : null}
      {item.shortcut ? (
        <span
          aria-hidden="true"
          className={cn(
            'shrink-0 font-mono text-xs text-muted-foreground',
            typeof count === 'number' && count > 0
              ? 'hidden group-focus-visible:inline group-hover:inline'
              : 'opacity-0 group-focus-visible:opacity-100 group-hover:opacity-100',
          )}
        >
          {modKey}{item.shortcut}
        </span>
      ) : null}
    </button>
  );
}

function RailIconButton({ item, active, onNavigate }) {
  const { navigate, modKey } = useWorkbench();
  const label = item.shortcut ? `${item.label} (${modKey}${item.shortcut})` : item.label;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        navigate(item.id);
        onNavigate?.();
      }}
      className={cn(
        'group relative flex h-8 w-8 items-center justify-center rounded-[8px] transition-all duration-150',
        active
          ? 'bg-brand/14 text-brand ring-1 ring-brand/25'
          : 'text-muted-foreground hover:bg-accent/65 hover:text-foreground',
      )}
    >
      {active ? (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-full bg-brand" />
      ) : null}
      <ModuleIcon id={item.id} size="sm" />
    </button>
  );
}

const toolRowClass =
  'group flex h-(--row-height) w-full items-center gap-2 rounded-md px-2.5 text-md text-muted-foreground transition-all duration-150 hover:translate-x-[2px] hover:bg-accent/65 hover:text-foreground';

function GitCapsule() {
  const { refresh, toast } = useWorkbench();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/api/git/status');
      setStatus(res.data);
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 45000);
    window.addEventListener('focus', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [load]);

  if (!status?.isRepo) return null;
  const dirty = status.dirtyCount || 0;
  const ahead = status.ahead || 0;
  const label = dirty > 0 ? `${dirty} 变更` : ahead > 0 ? `↑${ahead}` : '已同步';
  const sync = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.post('/api/git/sync', {
        message: `Orbit sync ${new Date().toISOString()}`,
        push: !!status.hasRemote,
      });
      const d = res.data || {};
      if (d.committed) toast.success(`已提交 ${d.sha?.slice(0, 7) || ''}${d.pushed ? ' 并推送' : ''}`);
      else if (d.pushError) toast.error(`推送失败：${d.pushError}`);
      else toast.message('没有需要提交的变更');
      await load();
      refresh({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Git 同步失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={sync}
      disabled={busy}
      title={`${status.branch || 'main'} · 点击 Commit & Push`}
      className="group flex h-7 w-full items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-xs text-emerald-500 transition-all duration-150 hover:translate-x-[2px] hover:bg-emerald-500/15 disabled:opacity-60"
    >
      <GitBranch size={12} strokeWidth={1.75} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate font-mono">{status.branch || 'main'}</span>
      <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-px font-mono text-xs tabular-nums">{label}</span>
      <RefreshCw
        size={11}
        strokeWidth={1.75}
        className={cn('shrink-0 transition-transform duration-150 group-hover:scale-110', busy && 'animate-spin-slow')}
      />
    </button>
  );
}

export default function SidebarNav({ collapsed = false, onToggleCollapsed, onNavigate }) {
  const { view, navigate, notes, tasks, bookmarks, stickies, contacts, insights, tagFilter, setTagFilter } = useWorkbench();
  const [sections, toggleSection] = useSections();
  const [tagQuery, setTagQuery] = useState('');

  const navCounts = useMemo(
    () => ({
      notes: (notes || []).filter((n) => !n.trashedAt && !n.folderIndex).length,
      tasks: (tasks || []).filter((t) => t.status !== 'done').length,
      bookmarks: (bookmarks || []).length,
      stickies: (stickies || []).length,
      contacts: (contacts || []).length,
      assets: insights?.counts?.assets || 0,
    }),
    [notes, tasks, bookmarks, stickies, contacts, insights],
  );

  const tags = useMemo(() => {
    const counts = new Map();
    for (const item of notes) {
      if (item.trashedAt) continue;
      for (const tag of item.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh-CN'));
  }, [notes]);

  const filteredTags = useMemo(() => {
    const q = tagQuery.trim().toLowerCase();
    return tags.filter(([tag]) => !q || String(tag).toLowerCase().includes(q));
  }, [tags, tagQuery]);

  const selectTag = (tag) => {
    const next = tagFilter === tag ? null : tag;
    setTagFilter(next);
    if (next) navigate('notes', { search: `#${tag}` });
    else navigate('notes', { search: '' });
    onNavigate?.();
  };

  const resetTag = () => {
    setTagFilter(null);
    navigate('notes', { search: '' });
  };

  if (collapsed) {
    return (
      <aside className="orbit-sidebar flex h-full min-h-0 w-full flex-col items-center select-none">
        <div className="flex w-full flex-col items-center gap-1.5 py-2">
          <button type="button" onClick={() => navigate('focus')} aria-label="Orbit 首页" className="flex h-7 w-7 items-center justify-center">
            <OrbitMark size={26} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapsed}
            title="展开侧栏"
            aria-label="展开侧栏"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <PanelLeftOpen size={15} strokeWidth={1.75} />
          </button>
        </div>
        <nav aria-label="主导航" className="no-scrollbar flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto px-1 py-1">
          {NAV_ITEMS.map((item) => (
            <RailIconButton key={item.id} item={item} active={view === item.id} onNavigate={onNavigate} />
          ))}
        </nav>
        <div className="flex w-full flex-col items-center gap-1 border-t border-border/70 py-2">
          <Link
            href="/showcase"
            target="_blank"
            rel="noreferrer"
            title="数字花园"
            aria-label="数字花园"
            className="group flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors hover:bg-accent"
          >
            <ModuleIcon id="garden" size="sm" />
          </Link>
          {SECONDARY_ITEMS.map((item) => (
            <RailIconButton key={item.id} item={item} active={view === item.id} onNavigate={onNavigate} />
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside className="orbit-sidebar flex h-full min-h-0 w-full flex-col select-none">
      <div className="flex h-12 shrink-0 items-center justify-between gap-1 border-b border-border/80 px-3">
        <button
          type="button"
          onClick={() => navigate('focus')}
          title="Orbit"
          aria-label="Orbit 首页"
          className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-accent/60"
        >
          <OrbitMark size={24} />
          <span className="truncate text-lg font-semibold tracking-tight text-foreground">Orbit</span>
        </button>
        <button
          type="button"
          onClick={onToggleCollapsed || onNavigate}
          title={onToggleCollapsed ? '折叠侧栏' : '关闭导航'}
          aria-label={onToggleCollapsed ? '折叠侧栏' : '关闭导航'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <PanelLeftClose size={14} strokeWidth={1.75} />
        </button>
      </div>
      <div className="orbit-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-1.5">
        <AccordionSection
          title="工作台"
          open={sections.workbench}
          onToggle={() => toggleSection('workbench')}
        >
          <nav aria-label="主导航" className="space-y-0.5">
            {primary.map((item) => (
              <NavRow key={item.id} item={item} active={view === item.id} count={navCounts[item.id]} onNavigate={onNavigate} />
            ))}
          </nav>
        </AccordionSection>

        <AccordionSection title="更多工具" open={sections.more} onToggle={() => toggleSection('more')}
          right={!sections.more && <span className="text-xs text-brand">{secondary.find((item) => item.id === view)?.label}</span>}>
          <nav aria-label="更多工具" className="space-y-0.5">
            {secondary.map((item) => (
              <NavRow key={item.id} item={item} active={view === item.id} count={navCounts[item.id]} onNavigate={onNavigate} />
            ))}
          </nav>
        </AccordionSection>

        {tags.length > 0 ? (
          <AccordionSection
            title="笔记标签"
            open={sections.tags}
            onToggle={() => toggleSection('tags')}
            right={
              tagFilter ? (
                <button
                  type="button"
                  onClick={resetTag}
                  className="inline-flex h-5 items-center gap-1 rounded px-1.5 text-xs text-brand transition-colors hover:bg-brand/10"
                  title="清除全局标签筛选"
                >
                  <RotateCcw size={10} strokeWidth={1.75} /> 重置
                </button>
              ) : (
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{tags.length}</span>
              )
            }
          >
            <div className="space-y-1.5 px-1 pb-1 pt-1">
              {tags.length > 8 ? (
                <div className="relative">
                  <Search
                    size={11}
                    strokeWidth={1.75}
                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <input
                    value={tagQuery}
                    onChange={(e) => setTagQuery(e.target.value)}
                    placeholder="筛选标签…"
                    aria-label="筛选全局标签"
                    className="h-6 w-full rounded-md border border-border bg-card pl-6 pr-2 font-mono text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand/60"
                  />
                </div>
              ) : null}
              <div className="orbit-scroll flex max-h-[132px] flex-wrap gap-1 overflow-y-auto pr-0.5">
                {filteredTags.length === 0 ? (
                  <span className="px-1 text-xs text-muted-foreground">没有匹配的标签</span>
                ) : (
                  filteredTags.map(([tag, count]) => {
                    const active = tagFilter === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => selectTag(tag)}
                        className={cn(
                          'inline-flex h-6 max-w-full items-center gap-1 rounded-md border px-2 font-mono text-xs tabular-nums transition-colors duration-150',
                          active
                            ? 'border-brand/45 bg-brand/12 text-brand'
                            : 'border-border/70 bg-card/50 text-muted-foreground hover:border-brand/30 hover:text-foreground',
                        )}
                        title={`筛选 #${tag}`}
                      >
                        <span className="truncate">
                          <span className={active ? 'text-brand' : 'text-muted-foreground/70'}>#</span>
                          {tag}
                        </span>
                        <span className="shrink-0 opacity-60">{count}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </AccordionSection>
        ) : null}

        <AccordionSection title="数据工具" open={sections.tools} onToggle={() => toggleSection('tools')}>
          <div className="space-y-0.5 pb-1">
            <a href="/api/backup/zip" className={toolRowClass} title="导出整库 ZIP 快照">
              <ModuleIcon id="zip" size="xs" />
              <span className="min-w-0 flex-1 truncate">ZIP 备份</span>
              <span className="font-mono text-xs text-muted-foreground">.zip</span>
            </a>
            <a href="/api/export" className={toolRowClass} title="导出 JSON 备份">
              <ModuleIcon id="json" size="xs" />
              <span className="min-w-0 flex-1 truncate">JSON 备份</span>
              <span className="font-mono text-xs text-muted-foreground">.json</span>
            </a>
            <Link href="/showcase" target="_blank" rel="noreferrer" className={toolRowClass} title="打开数字花园">
              <ModuleIcon id="garden" size="xs" />
              <span className="min-w-0 flex-1 truncate">数字花园</span>
              <span className="text-xs text-muted-foreground">↗</span>
            </Link>
          </div>
        </AccordionSection>
      </div>

      <div className="shrink-0 space-y-1 border-t border-border/70 px-2 py-2">
        <GitCapsule />
        {SECONDARY_ITEMS.map((item) => (
          <NavRow key={item.id} item={item} active={view === item.id} onNavigate={onNavigate} />
        ))}
      </div>
    </aside>
  );
}

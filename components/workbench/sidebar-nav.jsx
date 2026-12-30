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
import { cn } from '@/lib/utils.js';
import { api } from '@/lib/api.js';

const SECTIONS_KEY = 'favhub:sidebar-sections';
const SECTION_DEFAULTS = { workbench: true, tags: true, tools: true };

export function OrbitMark({ size = 30, className }) {
  return (
    <span
      className={cn('orbit-brand-mark relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
        <defs>
          <linearGradient id="orbit-mark-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--brand)" />
            <stop offset="1" stopColor="var(--brand-hover)" stopOpacity="0.72" />
          </linearGradient>
        </defs>
        <circle cx="20" cy="20" r="5.2" fill="url(#orbit-mark-grad)" />
        <ellipse
          className="orbit-ring-a"
          cx="20"
          cy="20"
          rx="17"
          ry="7.6"
          stroke="url(#orbit-mark-grad)"
          strokeWidth="1.7"
          transform="rotate(-28 20 20)"
        />
        <ellipse
          cx="20"
          cy="20"
          rx="17"
          ry="7.6"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          transform="rotate(42 20 20)"
        />
        <circle cx="34.5" cy="11.5" r="1.9" fill="var(--brand)" />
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
    <section className="mt-1.5">
      <div className="flex h-7 items-center justify-between gap-1 px-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="group flex min-w-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/65 transition-colors hover:text-foreground"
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

function NavRow({ item, active, onNavigate }) {
  const { navigate } = useWorkbench();
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={() => {
        navigate(item.id);
        onNavigate?.();
      }}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-7 w-full items-center gap-2 rounded-md pl-2.5 pr-1.5 text-left text-[12.5px] transition-all duration-150',
        active
          ? 'bg-accent font-medium text-foreground shadow-2xs'
          : 'text-muted-foreground hover:translate-x-[2px] hover:bg-accent/65 hover:text-foreground',
      )}
    >
      <span
        className={cn(
          'pointer-events-none absolute left-0 rounded-r-full transition-all duration-150',
          active
            ? 'top-1.5 bottom-1.5 w-[3px] bg-brand shadow-[0_0_6px_var(--brand)]'
            : 'top-2 bottom-2 w-[2px] bg-brand/0 group-hover:bg-brand/45',
        )}
      />
      <Icon
        size={14}
        strokeWidth={1.75}
        className={cn(
          'shrink-0 transition-all duration-150 group-hover:scale-105',
          active ? item.color : 'text-muted-foreground group-hover:text-foreground',
        )}
      />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.shortcut ? (
        <span className="kbd-cap shrink-0 opacity-70">
          {item.shortcut === ',' ? '⌘,' : `⌘${item.shortcut}`}
        </span>
      ) : null}
    </button>
  );
}

function RailIconButton({ item, active, onNavigate, collapsed = true }) {
  const { navigate } = useWorkbench();
  const Icon = item.icon;
  const label = item.shortcut ? `${item.label} (${item.shortcut === ',' ? '⌘,' : `⌘${item.shortcut}`})` : item.label;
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
        'group relative flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150',
        active
          ? 'bg-brand/15 text-foreground'
          : 'text-muted-foreground hover:translate-x-[1px] hover:bg-accent/65 hover:text-foreground',
      )}
    >
      {active ? (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-brand shadow-[0_0_6px_var(--brand)]" />
      ) : null}
      <Icon
        size={16}
        strokeWidth={1.75}
        className={cn('transition-all duration-150 group-hover:scale-105', active ? item.color : '')}
      />
    </button>
  );
}

const toolRowClass =
  'group flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-[12px] text-muted-foreground transition-all duration-150 hover:translate-x-[2px] hover:bg-accent/65 hover:text-foreground';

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
      className="group flex h-7 w-full items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-[11px] text-emerald-500 transition-all duration-150 hover:translate-x-[2px] hover:bg-emerald-500/15 disabled:opacity-60"
    >
      <GitBranch size={12} strokeWidth={1.75} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate font-mono">{status.branch || 'main'}</span>
      <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-px font-mono text-[9.5px] tabular-nums">{label}</span>
      <RefreshCw
        size={11}
        strokeWidth={1.75}
        className={cn('shrink-0 transition-transform duration-150 group-hover:scale-110', busy && 'animate-spin-slow')}
      />
    </button>
  );
}

export default function SidebarNav({ collapsed = false, onToggleCollapsed, onNavigate }) {
  const { view, navigate, notes, stickies, tagFilter, setTagFilter, storeVersion } = useWorkbench();
  const [sections, toggleSection] = useSections();
  const [tagQuery, setTagQuery] = useState('');

  const tags = useMemo(() => {
    const counts = new Map();
    for (const item of [...(notes || []), ...(stickies || [])]) {
      if (item.trashedAt) continue;
      for (const tag of item.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'zh-CN'));
  }, [notes, stickies]);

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
          <Link href="/" aria-label="Orbit 首页" className="flex h-7 w-7 items-center justify-center">
            <OrbitMark size={26} />
          </Link>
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
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-brand"
          >
            <Sparkles size={14} strokeWidth={1.75} />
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
      <div className="orbit-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-1.5">
        <AccordionSection
          title="工作台"
          open={sections.workbench}
          onToggle={() => toggleSection('workbench')}
          right={
            <button
              type="button"
              onClick={onToggleCollapsed}
              title="折叠侧栏"
              aria-label="折叠侧栏"
              className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
            >
              <PanelLeftClose size={14} strokeWidth={1.75} />
            </button>
          }
        >
          <nav aria-label="主导航" className="space-y-0.5">
            {NAV_ITEMS.map((item) => (
              <NavRow key={item.id} item={item} active={view === item.id} onNavigate={onNavigate} />
            ))}
          </nav>
        </AccordionSection>

        {tags.length > 0 ? (
          <AccordionSection
            title="全局标签"
            open={sections.tags}
            onToggle={() => toggleSection('tags')}
            right={
              tagFilter ? (
                <button
                  type="button"
                  onClick={resetTag}
                  className="inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10px] text-brand transition-colors hover:bg-brand/10"
                  title="清除全局标签筛选"
                >
                  <RotateCcw size={10} strokeWidth={1.75} /> 重置
                </button>
              ) : (
                <span className="font-mono text-[9.5px] tabular-nums text-muted-foreground/50">{tags.length}</span>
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
                    className="h-6 w-full rounded-md border border-border bg-card pl-6 pr-2 font-mono text-[10.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-brand/60"
                  />
                </div>
              ) : null}
              <div className="orbit-scroll flex max-h-[132px] flex-wrap gap-1 overflow-y-auto pr-0.5">
                {filteredTags.length === 0 ? (
                  <span className="px-1 text-[10.5px] text-muted-foreground/60">没有匹配的标签</span>
                ) : (
                  filteredTags.map(([tag, count]) => {
                    const active = tagFilter === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => selectTag(tag)}
                        className={cn(
                          'inline-flex h-5 max-w-full items-center gap-1 rounded border px-1.5 font-mono text-[10px] tabular-nums transition-all duration-150',
                          active
                            ? 'border-brand/45 bg-brand/12 text-brand'
                            : 'border-border/70 bg-card/50 text-muted-foreground hover:translate-x-[1px] hover:border-brand/30 hover:text-foreground',
                        )}
                        title={`筛选 #${tag}`}
                      >
                        <span className="truncate">#{tag}</span>
                        <span className="shrink-0 opacity-50">{count}</span>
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
              <Archive size={13} strokeWidth={1.75} className="shrink-0 transition-transform duration-150 group-hover:scale-110" />
              <span className="min-w-0 flex-1 truncate">ZIP 备份</span>
              <span className="font-mono text-[9.5px] text-muted-foreground/50">.zip</span>
            </a>
            <a href="/api/export" className={toolRowClass} title="导出 JSON 备份">
              <FileJson size={13} strokeWidth={1.75} className="shrink-0 transition-transform duration-150 group-hover:scale-110" />
              <span className="min-w-0 flex-1 truncate">JSON 备份</span>
              <span className="font-mono text-[9.5px] text-muted-foreground/50">.json</span>
            </a>
            <Link href="/showcase" target="_blank" rel="noreferrer" className={toolRowClass} title="打开数字花园">
              <Sparkles size={13} strokeWidth={1.75} className="shrink-0 transition-transform duration-150 group-hover:scale-110" />
              <span className="min-w-0 flex-1 truncate">数字花园</span>
              <span className="text-[9.5px] text-muted-foreground/50">↗</span>
            </Link>
          </div>
        </AccordionSection>
        <span className="hidden">{storeVersion}</span>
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

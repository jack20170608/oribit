'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Home,
  FileText,
  X,
  Plus,
  Maximize2,
  ExternalLink,
  Copy,
  XCircle,
  Files,
  Sparkles,
  Link2,
  PanelLeft,
  PanelLeftOpen,
} from 'lucide-react';
import { IconButton } from '@/components/ui/index.js';
import { cn } from '@/lib/utils.js';

/**
 * Note tab strip: single-click switch, double-click zen mode, right-click menu
 * with zen / open in garden / close / close others / close all.
 */
export default function NoteTabsBar({
  tabs = [],
  activeTab = 'home',
  notesById = new Map(),
  dirty = false,
  onSelect,
  onClose,
  onCloseOthers,
  onCloseAll,
  onHome,
  onNewNote,
  onZen,
  onCopyLink,
  onToggleRail,
  railCollapsed = false,
}) {
  const [menu, setMenu] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menu) return undefined;
    const close = () => setMenu(null);
    const onKey = (e) => {
      if (e.key === 'Escape') setMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const openMenu = (e, noteId) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, typeof window !== 'undefined' ? window.innerWidth - 220 : e.clientX);
    const y = Math.min(e.clientY, typeof window !== 'undefined' ? window.innerHeight - 240 : e.clientY);
    setMenu({ x, y, noteId });
  };

  const menuNote = menu ? notesById.get(menu.noteId) : null;

  return (
    <div className="orbit-notes-tabs relative flex h-8 shrink-0 items-center gap-1 border-b border-border bg-background/70 px-2">
      {onToggleRail ? (
        <button
          type="button"
          onClick={onToggleRail}
          aria-label={railCollapsed ? '展开目录栏' : '折叠目录栏'}
          title={railCollapsed ? '展开目录栏' : '折叠目录栏'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {railCollapsed ? <PanelLeftOpen size={14} strokeWidth={1.75} /> : <PanelLeft size={14} strokeWidth={1.75} />}
        </button>
      ) : null}
      <button
        type="button"
        onClick={onHome}
        aria-label="知识库首页"
        title="知识库首页"
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] transition-colors',
          activeTab === 'home' ? 'bg-brand/12 text-brand' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        <Home size={14} />
      </button>
      <span className="mx-0.5 h-4 w-px shrink-0 bg-border/70" />

      <div className="no-scrollbar flex min-w-0 flex-1 items-end gap-0.5 self-end overflow-x-auto">
        {tabs.length === 0 ? (
          <span className="pb-2 pl-2 text-xs text-muted-foreground">没有打开的笔记</span>
        ) : null}
        {tabs.map((tab) => {
          const note = notesById.get(tab.id);
          const title = note?.title || tab.title || '未命名笔记';
          const active = activeTab === tab.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              onClick={() => onSelect?.(tab.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect?.(tab.id);
                }
              }}
              onDoubleClick={() => onZen?.()}
              onContextMenu={(e) => openMenu(e, tab.id)}
              title={`${title}\n双击进入禅模式 · 右键更多操作`}
              className={cn(
                'group relative flex h-8 min-w-[112px] max-w-[190px] shrink-0 cursor-default items-center gap-1.5 rounded-t-[10px] border border-b-0 px-2.5 text-md transition-colors',
                active
                  ? 'border-border/80 bg-card text-foreground shadow-sm'
                  : 'border-transparent bg-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground',
              )}
            >
              {active ? <span className="absolute inset-x-2 top-0 h-[2px] rounded-full bg-brand" /> : null}
              <FileText size={12} className={cn('shrink-0', active ? 'text-brand' : 'opacity-70')} />
              <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
              {active && dirty ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" title="有未保存的更改" /> : null}
              <button
                type="button"
                aria-label={`关闭 ${title}`}
                title="关闭标签页"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose?.(tab.id);
                }}
                className={cn(
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-all hover:bg-muted hover:text-foreground',
                  active ? 'opacity-70' : 'opacity-0 group-hover:opacity-70',
                )}
              >
                <X size={11} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <IconButton size="icon-sm" title="新建笔记" aria-label="新建笔记" onClick={onNewNote}>
          <Plus size={14} />
        </IconButton>
        <button
          type="button"
          title="禅模式专注写作"
          aria-label="禅模式专注写作"
          onClick={onZen}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border/80 bg-card/75 px-2 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/35 hover:bg-brand/10 hover:text-brand"
        >
          <Maximize2 size={12} strokeWidth={1.85} />
          <span>禅模式</span>
        </button>
      </div>

      {menu ? (
        <div
          ref={menuRef}
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
          className="animate-pop fixed z-[92] w-[218px] overflow-hidden rounded-[12px] border border-border bg-[var(--surface-elevated)] py-1 shadow-[0_24px_60px_-18px_var(--shadow-color)]"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-md text-foreground transition-colors hover:bg-muted"
            onClick={() => {
              setMenu(null);
              onZen?.();
            }}
          >
            <Maximize2 size={13} className="text-muted-foreground" /> 禅模式专注
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-md text-foreground transition-colors hover:bg-muted"
            onClick={() => {
              const n = menuNote;
              const id = menu.noteId;
              setMenu(null);
              const isPublic = !!n?.isPublic;
              const url = `/showcase?note=${encodeURIComponent(id)}${isPublic ? '' : '&private=1'}`;
              window.open(url, '_blank', 'noopener,noreferrer');
            }}
          >
            <Sparkles size={13} className="text-muted-foreground" /> Show · 数字花园打开
            <ExternalLink size={11} className="ml-auto opacity-50" />
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-md text-foreground transition-colors hover:bg-muted"
            onClick={async () => {
              setMenu(null);
              const title = menuNote?.title || '未命名笔记';
              try {
                await navigator.clipboard.writeText(`[[${title}]]`);
                onCopyLink?.(title);
              } catch {
                onCopyLink?.(title);
              }
            }}
          >
            <Link2 size={13} className="text-muted-foreground" /> 复制双链
          </button>
          <div className="my-1 h-px bg-border/70" />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-md text-foreground transition-colors hover:bg-muted"
            onClick={() => {
              const id = menu.noteId;
              setMenu(null);
              onClose?.(id);
            }}
          >
            <X size={13} className="text-muted-foreground" /> Close
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-md text-foreground transition-colors hover:bg-muted"
            onClick={() => {
              const id = menu.noteId;
              setMenu(null);
              onCloseOthers?.(id);
            }}
          >
            <Files size={13} className="text-muted-foreground" /> Close Other Tabs
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-md text-destructive transition-colors hover:bg-destructive/10"
            onClick={() => {
              setMenu(null);
              onCloseAll?.();
            }}
          >
            <XCircle size={13} /> Close All Tabs
          </button>
        </div>
      ) : null}
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Folder,
  FolderOpen,
  Plus,
  CalendarDays,
  ArrowRight,
  Pin,
  Globe2,
  Layers,
  ChevronRight,
  Sparkles,
  Clock,
  NotebookText,
  FolderPlus,
  LayoutTemplate,
  ChevronDown,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { Button, Badge, SectionTitle, EmptyState } from '@/components/ui/index.js';
import { relativeTime, compareLexAsc, buildTree } from '@/lib/api.js';
import { NOTE_TEMPLATES } from '@/lib/note-templates.js';
import { cn } from '@/lib/utils.js';

const HERO_TITLE_KEY = 'favhub:notes-title';
const HERO_SUBTITLE_KEY = 'favhub:notes-subtitle';
const DEFAULT_HERO_TITLE = '我的知识库';
const DEFAULT_HERO_SUBTITLE = '';

function useHeroText() {
  const [title, setTitle] = useState(DEFAULT_HERO_TITLE);
  const [subtitle, setSubtitle] = useState(DEFAULT_HERO_SUBTITLE);
  useEffect(() => {
    try {
      const t = localStorage.getItem(HERO_TITLE_KEY);
      const sub = localStorage.getItem(HERO_SUBTITLE_KEY);
      if (t) setTitle(t);
      if (sub) setSubtitle(sub);
    } catch {
      /* ignore */
    }
  }, []);
  const save = (nextTitle, nextSubtitle) => {
    setTitle(nextTitle);
    setSubtitle(nextSubtitle);
    try {
      localStorage.setItem(HERO_TITLE_KEY, nextTitle);
      localStorage.setItem(HERO_SUBTITLE_KEY, nextSubtitle);
    } catch {
      /* ignore */
    }
  };
  return { title, subtitle, save };
}

function descendants(folders, id) {
  const ids = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        changed = true;
      }
    }
  }
  return ids;
}

export default function NotesHomeView({
  onOpenNote,
  onSelectFolder,
  onCreateNote,
  onCreateTemplate,
  onOpenMoc,
  onDaily,
  onNewFolder,
}) {
  const { notes, folders, t, insights } = useWorkbench();
  const hero = useHeroText();
  const [editingHero, setEditingHero] = useState(false);
  const [draftTitle, setDraftTitle] = useState(DEFAULT_HERO_TITLE);
  const [draftSubtitle, setDraftSubtitle] = useState(DEFAULT_HERO_SUBTITLE);
  const [templateMenu, setTemplateMenu] = useState(false);
  const startHeroEdit = () => {
    setDraftTitle(hero.title);
    setDraftSubtitle(hero.subtitle);
    setEditingHero(true);
  };
  const commitHero = () => {
    const nextTitle = draftTitle.trim() || DEFAULT_HERO_TITLE;
    const nextSubtitle = draftSubtitle.trim() || DEFAULT_HERO_SUBTITLE;
    hero.save(nextTitle, nextSubtitle);
    setEditingHero(false);
  };

  const activeNotes = useMemo(() => (notes || []).filter((n) => !n.trashedAt && !n.folderIndex), [notes]);
  const tree = useMemo(
    () =>
      buildTree(folders, { idKey: 'id', parentKey: 'parentId', nameKey: 'name' }).sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0) || compareLexAsc(a.name, b.name),
      ),
    [folders],
  );

  const folderStats = useMemo(() => {
    const map = new Map();
    tree.forEach((node) => {
      const ids = descendants(folders, node.id);
      const list = activeNotes.filter((n) => n.folderId && ids.has(n.folderId));
      map.set(node.id, {
        total: list.length,
        recent: [...list].sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)).slice(0, 3),
      });
    });
    return map;
  }, [activeNotes, folders, tree]);

  const recent = useMemo(
    () => [...activeNotes].sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)).slice(0, 6),
    [activeNotes],
  );
  const pinned = useMemo(
    () =>
      activeNotes
        .filter((n) => n.pinned)
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
        .slice(0, 4),
    [activeNotes],
  );

  const series = useMemo(() => {
    const map = new Map();
    for (const n of activeNotes) {
      if (!n.series) continue;
      const key = String(n.series).trim().toLowerCase().replace(/\s+/g, '');
      if (!map.has(key)) map.set(key, { name: n.series.trim(), notes: [] });
      map.get(key).notes.push(n);
    }
    return [...map.values()]
      .map((s) => ({
        ...s,
        notes: s.notes
          .slice()
          .sort((a, b) => (a.seriesOrder ?? 999) - (b.seriesOrder ?? 999) || (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0)),
      }))
      .sort((a, b) => b.notes.length - a.notes.length)
      .slice(0, 6);
  }, [activeNotes]);

  const folderName = (id) => folders.find((f) => f.id === id)?.name || '草稿箱';
  const publicCount = activeNotes.filter((n) => n.isPublic).length;
  const totalCount = activeNotes.length;
  const pinnedCount = activeNotes.filter((n) => n.pinned).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Full-width Linear view header — double-click title area to edit */}
      <header
        onDoubleClick={(e) => {
          if (e.target.closest('button, input, textarea, a')) return;
          startHeroEdit();
        }}
        title="双击自定义标题与副标题"
        className="orbit-view-header flex min-h-[52px] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/80 bg-background px-4 py-2 sm:px-6"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {editingHero ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <input
                autoFocus
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitHero();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setEditingHero(false);
                  }
                }}
                aria-label="知识库标题"
                className="h-8 w-56 rounded-[6px] border border-brand/60 bg-card px-2 text-base font-semibold text-foreground outline-none"
              />
              <input
                value={draftSubtitle}
                onChange={(e) => setDraftSubtitle(e.target.value)}
                placeholder="副标题（可选）"
                aria-label="知识库副标题"
                className="h-8 min-w-[180px] flex-1 rounded-[6px] border border-border bg-card px-2 text-sm text-muted-foreground outline-none focus:border-brand/60"
              />
              <Button variant="primary" size="xs" onClick={commitHero}>保存</Button>
              <Button variant="ghost" size="xs" onClick={() => setEditingHero(false)}>取消</Button>
            </div>
          ) : (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h1 className="truncate text-lg font-semibold tracking-tight text-foreground">{hero.title}</h1>
              {hero.subtitle ? <span className="hidden truncate text-sm text-muted-foreground xl:inline">{hero.subtitle}</span> : null}
              <span className="text-xs tabular-nums text-muted-foreground">
                {totalCount} 篇 · {publicCount} 公开 · {series.length} 系列 · {pinnedCount} 置顶
              </span>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => onNewFolder?.(null)}>
            <FolderPlus size={14} strokeWidth={1.75} /> 新建目录
          </Button>
          <div className="relative">
            <Button variant="outline" size="sm" onClick={() => setTemplateMenu((v) => !v)}>
              <LayoutTemplate size={14} strokeWidth={1.75} /> 模板
              <ChevronDown size={11} strokeWidth={1.75} />
            </Button>
            {templateMenu ? (
              <div className="animate-pop absolute right-0 top-full z-30 mt-1 w-[280px] rounded-[8px] border border-border bg-popover p-1 shadow-xl">
                <div className="px-2.5 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  选择模板
                </div>
                <div className="orbit-scroll max-h-[300px]">
                  {NOTE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setTemplateMenu(false);
                        onCreateTemplate?.(tpl.id);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent"
                    >
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-brand/10 text-brand">
                        <LayoutTemplate size={12} strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">{tpl.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{tpl.description}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <Button variant="outline" size="sm" onClick={onDaily}>
            <CalendarDays size={14} strokeWidth={1.75} /> 今日日记
          </Button>
          <Button variant="primary" size="sm" onClick={() => onCreateNote?.()}>
            <Plus size={14} strokeWidth={2} /> 新建笔记
          </Button>
        </div>
      </header>

      <div className="orbit-scroll min-h-0 flex-1">
        <div className="w-full px-4 pb-12 pt-5 sm:px-6">
          {/* Folder Bento */}
          <section>
          <SectionTitle
            action={
              <button
                type="button"
                onClick={() => onSelectFolder?.({ kind: 'all' })}
                className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-brand"
              >
                全部笔记 <ArrowRight size={12} />
              </button>
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <Layers size={13} className="text-brand" /> 目录总览
            </span>
          </SectionTitle>

          {tree.length === 0 ? (
            <EmptyState
              icon={<FolderPlus size={18} />}
              title="还没有目录"
              description="创建目录（例如 01-Projects、02-Areas、06-Daily）来组织你的知识库，每个目录都会自动生成一个可编辑的目录主页。"
              action={
                <Button variant="primary" size="sm" onClick={() => onNewFolder?.(null)}>
                  <FolderPlus size={13} /> 新建目录
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-3">
              {tree.map((node) => {
                const stats = folderStats.get(node.id) || { total: 0, recent: [] };
                const color = node.color || 'var(--brand)';
                return (
                  <article
                    key={node.id}
                    className="orbit-card group relative overflow-hidden p-0 transition-colors duration-150 hover:border-foreground/20"
                  >
                    <div className="h-[2px] w-full opacity-75" style={{ background: `linear-gradient(90deg, ${color}, transparent)` }} />
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" onClick={() => onSelectFolder?.({ kind: 'folder', folderId: node.id })} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-border/70"
                            style={{ background: `color-mix(in srgb, ${color} 14%, var(--card))`, color }}
                          >
                            <Folder size={17} strokeWidth={1.9} />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-lg font-semibold text-foreground">{node.name}</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {stats.total} 篇笔记{node.children?.length ? ` · ${node.children.length} 个子目录` : ''}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          title="新建笔记到此目录"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCreateNote?.(node.id);
                          }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground opacity-70 transition-all hover:bg-brand/12 hover:text-brand group-hover:opacity-100"
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      {node.children?.length ? (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {node.children.slice(0, 4).map((child) => (
                            <button
                              key={child.id}
                              type="button"
                              onClick={() => onSelectFolder?.({ kind: 'folder', folderId: child.id })}
                              className="inline-flex max-w-[140px] items-center gap-1 rounded-[5px] border border-border/70 bg-muted/50 px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
                            >
                              <Folder size={10} />
                              <span className="truncate">{child.name}</span>
                            </button>
                          ))}
                          {node.children.length > 4 ? (
                            <span className="px-1 text-xs text-muted-foreground">+{node.children.length - 4}</span>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="mt-3.5 min-h-[64px] space-y-0.5">
                        {stats.recent.length === 0 ? (
                          <div className="flex h-[64px] items-center justify-center rounded-lg border border-dashed border-border/60 text-xs text-muted-foreground">
                            这个目录还是空的
                          </div>
                        ) : (
                          stats.recent.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => onOpenNote?.(n.id)}
                              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-muted/60"
                            >
                              <FileText size={11} className="shrink-0 text-muted-foreground" />
                              <span className="min-w-0 flex-1 truncate text-md text-foreground/90">{n.title}</span>
                              <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(n.updatedAt)}</span>
                            </button>
                          ))
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3">
                        <button
                          type="button"
                          onClick={() => onOpenMoc?.(node)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-brand"
                        >
                          <NotebookText size={12} strokeWidth={1.75} /> 打开目录主页
                        </button>
                        <span className="text-xs tabular-nums text-muted-foreground">{stats.total || 0} 篇</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Bottom double column: series spine cards | pinned + recent timeline */}
        <div className="mt-7 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <section aria-label="专题系列" className="min-w-0">
            <SectionTitle>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles size={13} className="text-brand" /> 专题系列
              </span>
            </SectionTitle>
            {series.length > 0 ? (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
                {series.slice(0, 4).map((s) => (
                  <div key={s.name} className="orbit-card flex flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-semibold tracking-tight">{s.name}</h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">共 {s.notes.length} 篇</p>
                      </div>
                      <Badge tone="brand">Series</Badge>
                    </div>
                    <div className="mt-3 flex-1 space-y-0.5">
                      {s.notes.slice(0, 4).map((n, i) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => onOpenNote?.(n.id)}
                          className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-muted/60"
                        >
                          <span className="w-4 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                            {n.seriesOrder ?? i + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-md text-foreground/90">{n.title}</span>
                        </button>
                      ))}
                      {s.notes.length > 4 ? (
                        <div className="px-1.5 pt-1 text-xs text-muted-foreground">还有 {s.notes.length - 4} 篇…</div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenNote?.(s.notes[0].id)}
                      className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand"
                    >
                      从第一篇开始读 <ArrowRight size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon={<Sparkles size={17} />}
                title="还没有专题系列"
                description="在笔记元信息里填写「所属系列」与序号，连载专栏会自动聚合成书脊卡片。"
              />
            )}
          </section>

          <aside className="min-w-0 space-y-5">
            <section aria-label="置顶核心" className="orbit-panel p-4">
              <SectionTitle sub={`${pinnedCount} 篇置顶`} action={
                <button
                  type="button"
                  onClick={() => onSelectFolder?.({ kind: 'all' })}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-brand"
                >
                  全部 <ChevronRight size={12} />
                </button>
              }>
                <span className="inline-flex items-center gap-1.5">
                  <Pin size={13} className="text-brand" /> 置顶核心
                </span>
              </SectionTitle>
              {pinned.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border/70 px-3 py-4 text-center text-sm leading-relaxed text-muted-foreground">
                  在笔记顶栏点亮图钉，把需要反复查看的内容固定在这里。
                </p>
              ) : (
                <div className="space-y-1.5">
                  {pinned.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onOpenNote?.(n.id)}
                      className="flex w-full items-center gap-2.5 rounded-lg border border-border/60 bg-card/50 px-2.5 py-2 text-left transition-colors hover:border-brand/30 hover:bg-brand/6"
                    >
                      <Pin size={12} className="shrink-0 text-brand" />
                      <span className="min-w-0 flex-1 truncate text-md font-medium">{n.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(n.updatedAt)}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section aria-label="最近续写" className="orbit-panel p-4">
              <SectionTitle sub={`最近更新的 ${Math.min(6, totalCount)} 篇`}>
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={13} className="text-brand" /> 最近续写
                </span>
              </SectionTitle>
              {recent.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground">
                  还没有笔记，点击「新建笔记」开始写作。
                </p>
              ) : (
                <div className="-mx-1.5 space-y-0.5">
                  {recent.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onOpenNote?.(n.id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/55"
                    >
                      <FileText size={12} className="shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-md text-foreground/90">{n.title}</span>
                      {n.isPublic ? <Globe2 size={10} className="shrink-0 text-success" /> : null}
                      {n.pinned ? <Pin size={10} className="shrink-0 text-brand" /> : null}
                      <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{relativeTime(n.updatedAt)}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
        </div>
      </div>
    </div>
  );
}

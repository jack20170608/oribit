'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, Bookmark, CalendarDays, Check, ChevronRight, Circle,
  CircleDashed, Clock3, FileText, Pause, Play, Plus, Repeat2, StickyNote,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/index.js';
import { api, formatDate, relativeTime, todayLocal } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';
import { useWorkbench } from './workbench-context.jsx';
import { ViewHeader } from './view-chrome.jsx';
import { ModuleIcon } from './module-icons.jsx';

const priority = { high: 0, medium: 1, low: 2 };
const newest = (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

function rank(task, today) {
  if (task.status === 'in_progress') return 0;
  if (task.dueDate && task.dueDate < today) return 1;
  if (task.dueDate === today) return 2;
  return task.priority === 'high' ? 3 : 4;
}

function Due({ date, today }) {
  if (!date) return null;
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86400000);
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 text-xs tabular-nums', days > 0 ? 'text-destructive' : 'text-muted-foreground')}>
      <Clock3 size={13} />
      {days > 0 ? `逾期 ${days} 天` : days === 0 ? '今天截止' : days === -1 ? '明天截止' : date.slice(5).replace('-', '/')}
    </span>
  );
}

function SectionLink({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="group mb-2 flex w-full items-center justify-between py-1 text-lg font-semibold">
      {children}
      <ChevronRight size={15} className="text-muted-foreground group-hover:text-foreground" />
    </button>
  );
}

function TaskFocus({ task, today, list, update, busy }) {
  const { navigate, notes, bookmarks, openNote } = useWorkbench();
  const active = task.status === 'in_progress';
  const subtasks = task.subtasks || [];
  const done = subtasks.filter((s) => s.done).length;
  const linkedNotes = (task.linkedNoteIds || []).map((id) => notes.find((n) => n.id === id && !n.trashedAt)).filter(Boolean);
  const links = (task.linkedBookmarkIds || []).map((id) => bookmarks.find((b) => b.id === id)).filter(Boolean);
  const open = () => navigate('tasks', { taskId: task.id });
  return (
    <section aria-label="当前任务" className="focus-sheet">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5 font-medium text-brand">
          <CircleDashed size={15} /> {active ? '正在进行' : '建议下一步'}
        </span>
        <span className="truncate">{list}</span>
        {task.priority === 'high' && <span className="text-warning">高优先级</span>}
        {task.recurrence && task.recurrence !== 'none' && <Repeat2 size={14} aria-label="重复任务" />}
        <span className="ml-auto flex"><Due date={task.dueDate} today={today} /></span>
      </div>
      <h2 className="mt-3 text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
        <button type="button" onClick={open} className="max-w-full text-left [overflow-wrap:anywhere] hover:text-brand">{task.title}</button>
      </h2>
      {task.notes && <p className="mt-1.5 line-clamp-2 text-base text-muted-foreground [overflow-wrap:anywhere]">{task.notes}</p>}
      {subtasks.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center gap-3 text-xs tabular-nums text-muted-foreground">
            <div className="h-1 flex-1 rounded-full bg-foreground/10">
              <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${100 * done / subtasks.length}%` }} />
            </div>
            {done} / {subtasks.length}
          </div>
          <div className="orbit-scroll max-h-48">
            {subtasks.map((sub) => (
              <label key={sub.id} className="flex cursor-pointer items-center gap-2.5 py-1.5 text-base">
                <input type="checkbox" checked={sub.done} disabled={busy} className="size-4 shrink-0 accent-brand"
                  onChange={() => update(task, { subtasks: subtasks.map((s) => s.id === sub.id ? { ...s, done: !s.done } : s) })} />
                <span className={cn('[overflow-wrap:anywhere]', sub.done && 'text-muted-foreground line-through')}>{sub.title}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {(linkedNotes.length > 0 || links.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {linkedNotes.map((n) => (
            <button key={n.id} type="button" className="focus-link" onClick={() => openNote(n.id)}>
              <FileText size={14} /><span className="truncate">{n.title}</span>
            </button>
          ))}
          {links.map((b) => (
            <a key={b.id} className="focus-link" href={b.url} target="_blank" rel="noreferrer">
              <Bookmark size={14} /><span className="truncate">{b.title || b.url}</span>
            </a>
          ))}
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {!active && <Button variant="primary" disabled={busy} onClick={() => update(task, { status: 'in_progress' })}><Play size={14} />开始专注</Button>}
        <Button variant={active ? 'primary' : 'outline'} disabled={busy} onClick={() => update(task, { status: 'done' })}><Check size={15} />完成</Button>
        {active && <Button variant="outline" disabled={busy} onClick={() => update(task, { status: 'todo' })}><Pause size={14} />暂停</Button>}
        <Button className="ml-auto" variant="ghost" onClick={open}>详情<ArrowRight size={14} /></Button>
      </div>
    </section>
  );
}

export default function DashboardView() {
  const { tasks, lists, notes, folders, bookmarks, stickies, navigate, openNote, refresh, toast } = useWorkbench();
  const [now, setNow] = useState(() => new Date());
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState('');
  const [title, setTitle] = useState('');
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = todayLocal();
  const [focus, ...remaining] = useMemo(() => tasks.filter((t) => t.status !== 'done').sort((a, b) => {
    const diff = rank(a, today) - rank(b, today);
    if (diff) return diff;
    if (a.status === 'in_progress') return newest(a, b);
    return priority[a.priority] - priority[b.priority] || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || newest(a, b);
  }), [tasks, today]);
  const queue = showAll ? remaining : remaining.filter((t) => rank(t, today) < 4);
  const completed = tasks.filter((t) => t.status === 'done' && t.completedAt && formatDate(t.completedAt) === today).length;
  const recent = useMemo(() => notes.filter((n) => !n.trashedAt && !n.folderIndex).sort(newest).slice(0, 5), [notes]);
  const pins = useMemo(() => bookmarks.filter((b) => b.pinned).sort(newest).slice(0, 5), [bookmarks]);
  const scratch = useMemo(() => stickies.filter((s) => s.content.trim()).sort((a, b) => Number(b.pinned) - Number(a.pinned) || newest(a, b)).slice(0, 3), [stickies]);

  async function run(id, action) {
    if (busy) return;
    setBusy(id);
    try {
      const result = await action();
      await refresh({ silent: false });
      if (id === 'daily') openNote(result.data.note.id);
      if (id === 'add') {
        setTitle('');
        toast.success('已添加待办', { action: { label: '查看', onClick: () => navigate('tasks', { taskId: result.data.task.id }) } });
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  }
  const update = (task, patch) => run(task.id, () => api.put(`/api/tasks/${task.id}`, patch));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewHeader
        module="focus"
        title="今天"
        meta={
          <>
            <time dateTime={today}>
              {now.getMonth() + 1} 月 {now.getDate()} 日 · {now.toLocaleDateString('zh-CN', { weekday: 'long' })}
            </time>
            {completed > 0 ? <span className="hidden sm:inline">· 已完成 {completed} 项</span> : null}
          </>
        }
        actions={
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run('daily', () => api.post('/api/notes/daily', {}))}>
            <ModuleIcon id="daily" size="xs" />今日日记
          </Button>
        }
      />
      <div className="orbit-scroll focus-layout min-h-0 flex-1">
        <div className="focus-columns">
          <div className="min-w-0 px-4 py-5 sm:px-6 lg:py-6">
            {focus ? (
              <TaskFocus task={focus} today={today} list={lists.find((l) => l.id === focus.listId)?.name} update={update} busy={!!busy} />
            ) : (
              <section className="focus-sheet">
                <Check className="mb-3 text-success" size={21} />
                <h2 className="text-lg font-semibold">{completed ? '待办已全部完成' : '还没有待办'}</h2>
                <p className="mt-1 text-base text-muted-foreground">在下方记下下一件事，或从最近的笔记继续。</p>
              </section>
            )}
            <form className="mt-4 flex items-center gap-2 rounded-[7px] border border-border bg-surface/75 px-3 py-1.5 transition-colors focus-within:border-brand/70 focus-within:bg-card"
              onSubmit={(e) => {
                e.preventDefault();
                if (title.trim()) run('add', () => api.post('/api/tasks', { title: title.trim(), parse: true }));
              }}>
              <Plus size={16} className="text-muted-foreground" />
              <input aria-label="快速添加待办" placeholder="添加待办，例如：明天整理笔记 #工作" value={title}
                onChange={(e) => setTitle(e.target.value)} disabled={busy === 'add'} className="h-7 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground" />
              <Button type="submit" size="sm" variant={title.trim() ? 'primary' : 'ghost'} disabled={!!busy || !title.trim()}>添加</Button>
            </form>
            <section className="orbit-panel mt-5 p-4">
              <div className="mb-1 flex items-center gap-4 border-b border-border/80">
                {['需要关注', '其他未完成'].map((label, i) => (
                  <button type="button" key={label} aria-pressed={showAll === !!i} onClick={() => setShowAll(!!i)}
                    className={cn('border-b-2 pb-2.5 pt-0.5 text-md transition-colors', showAll === !!i ? 'border-brand font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => navigate('tasks')}
                  className="ml-auto inline-flex items-center gap-1 pb-2 text-xs text-muted-foreground transition-colors hover:text-brand"
                >
                  全部 {remaining.length + (focus ? 1 : 0)} <ChevronRight size={12} />
                </button>
              </div>
              {!queue.length && <p className="py-5 text-center text-md text-muted-foreground">{showAll ? '没有其他待办。' : '没有其他进行中、逾期、今日截止或高优先级任务。'}</p>}
              {queue.slice(0, 8).map((t) => (
                <div key={t.id} className="group flex items-center gap-1.5 border-b border-border/60 py-2 last:border-b-0 transition-colors hover:bg-accent/35">
                  <IconButton title={`完成：${t.title}`} disabled={!!busy} onClick={() => update(t, { status: 'done' })}>
                    <Circle size={16} className={t.priority === 'high' ? 'text-warning' : ''} />
                  </IconButton>
                  <button type="button" className="min-w-0 flex-1 truncate py-1 text-left text-base hover:text-brand" onClick={() => navigate('tasks', { taskId: t.id })}>{t.title}</button>
                  <Due date={t.dueDate} today={today} />
                  {t.status === 'in_progress' ? <span className="rounded-[5px] bg-brand/12 px-1.5 py-px text-xs font-medium text-brand">进行中</span> : (
                    <button
                      type="button"
                      disabled={!!busy}
                      title={`开始：${t.title}`}
                      onClick={() => update(t, { status: 'in_progress' })}
                      className="inline-flex items-center gap-1 rounded-[5px] border border-border/80 bg-card/80 px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:border-brand/40 hover:bg-brand/10 hover:text-brand"
                    >
                      <Play size={10} />专注
                    </button>
                  )}
                </div>
              ))}
              {queue.length > 8 && <Button className="mt-2" variant="ghost" onClick={() => navigate('tasks')}>查看其余 {queue.length - 8} 项 <ArrowRight size={13} /></Button>}
            </section>
          </div>
          <aside className="min-w-0 space-y-4 px-4 py-5 sm:px-6 lg:py-6">
            <section className="orbit-panel p-4">
              <SectionLink onClick={() => navigate('notes')}>最近写作的笔记</SectionLink>
              <div className="divide-y divide-border/50">
                {recent.map((n) => (
                  <button type="button" key={n.id} onClick={() => openNote(n.id)} className="resume-row group !mx-0 !w-full !px-1.5">
                    <ModuleIcon id="notes" size="xs" className="text-muted-foreground group-hover:text-brand" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{n.title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{relativeTime(n.updatedAt)}</span>
                  </button>
                ))}
              </div>
              {!recent.length && <Button variant="ghost" onClick={() => navigate('notes')}>打开笔记工作区 <ArrowRight size={14} /></Button>}
            </section>
            {scratch.length > 0 && <section className="orbit-panel p-4">
              <SectionLink onClick={() => navigate('stickies')}>手边便签</SectionLink>
              <div className="space-y-2">
                {scratch.map((s) => {
                  const toneKey = ['amber', 'emerald', 'sky', 'violet', 'rose', 'slate'].includes(s.color) ? s.color : 'amber';
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => navigate('stickies', { stickyId: s.id })}
                      className="block w-full rounded-[8px] border px-3 py-2 text-left text-sm leading-snug text-foreground/90 transition-all hover:brightness-95 dark:hover:brightness-110"
                      style={{
                        background: `var(--sticky-${toneKey}-bg)`,
                        borderColor: `var(--sticky-${toneKey}-border)`,
                      }}
                    >
                      <span className="line-clamp-2 [overflow-wrap:anywhere]">{s.content}</span>
                    </button>
                  );
                })}
              </div>
            </section>}
            {pins.length > 0 && <section className="orbit-panel p-4">
              <SectionLink onClick={() => navigate('bookmarks')}>常用置顶书签</SectionLink>
              <div className="grid grid-cols-2 gap-1.5">
                {pins.map((b) => {
                  let host = '';
                  try { host = new URL(b.url).hostname.replace(/^www\./, ''); } catch { host = ''; }
                  return (
                    <a
                      key={b.id}
                      href={b.url}
                      target="_blank"
                      rel="noreferrer"
                      title={b.title || b.url}
                      className="group flex min-w-0 items-center gap-2 rounded-[7px] border border-border/75 bg-surface/65 px-2 py-1.5 text-xs font-medium text-foreground/90 transition-colors hover:border-brand/35 hover:bg-accent/70 hover:text-brand"
                    >
                      <img
                        src={`/api/favicon?url=${encodeURIComponent(b.url)}`}
                        alt=""
                        width={14}
                        height={14}
                        className="h-3.5 w-3.5 shrink-0 rounded-[3px] object-contain"
                        loading="lazy"
                      />
                      <span className="min-w-0 flex-1 truncate">{b.title || host || b.url}</span>
                    </a>
                  );
                })}
              </div>
            </section>}
          </aside>
        </div>
      </div>
    </div>
  );
}

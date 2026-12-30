'use client';

import { useMemo, useState } from 'react';
import {
  Play,
  Check,
  Circle,
  ListChecks,
  FileText,
  Bookmark as BookmarkIcon,
  StickyNote,
  Sparkles,
  ArrowRight,
  Clock,
  Flame,
  CalendarDays,
  Link2,
  RefreshCw,
  ChevronRight,
  Pin,
  Wand2,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import { Button, EmptyState, SectionTitle, Badge, IconButton } from '@/components/ui/index.js';
import { api, relativeTime, todayLocal, formatDate } from '@/lib/api.js';
import { cn } from '@/lib/utils.js';

const STICKY_TONES = {
  amber: { bg: 'var(--sticky-amber-bg)', border: 'var(--sticky-amber-border)', dot: 'var(--sticky-amber-dot)' },
  sky: { bg: 'var(--sticky-sky-bg)', border: 'var(--sticky-sky-border)', dot: 'var(--sticky-sky-dot)' },
  emerald: { bg: 'var(--sticky-emerald-bg)', border: 'var(--sticky-emerald-border)', dot: 'var(--sticky-emerald-dot)' },
  rose: { bg: 'var(--sticky-rose-bg)', border: 'var(--sticky-rose-border)', dot: 'var(--sticky-rose-dot)' },
  violet: { bg: 'var(--sticky-violet-bg)', border: 'var(--sticky-violet-border)', dot: 'var(--sticky-violet-dot)' },
  slate: { bg: 'var(--sticky-slate-bg)', border: 'var(--sticky-slate-border)', dot: 'var(--sticky-slate-dot)' },
};

function greeting(hour) {
  if (hour < 5) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function priorityTone(priority) {
  return priority === 'high' ? 'danger' : priority === 'medium' ? 'warning' : 'neutral';
}
function priorityLabel(priority) {
  return priority === 'high' ? '高优先' : priority === 'medium' ? '中优先' : '低优先';
}

function dueInfo(dueDate) {
  if (!dueDate) return null;
  const today = todayLocal();
  if (dueDate < today) {
    const days = Math.max(1, Math.round((new Date(`${today}T00:00:00`) - new Date(`${dueDate}T00:00:00`)) / 86400000));
    return { label: `逾期 ${days} 天`, tone: 'danger' };
  }
  if (dueDate === today) return { label: '今天到期', tone: 'warning' };
  return { label: formatDate(`${dueDate}T00:00:00`), tone: 'neutral' };
}

function subtaskProgress(task) {
  const total = task.subtasks?.length || 0;
  const done = (task.subtasks || []).filter((s) => s.done).length;
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
}

function TaskCheck({ done, onToggle, busy, size = 18 }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      disabled={busy}
      aria-label={done ? '标记为未完成' : '标记为完成'}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border transition-all duration-150',
        done
          ? 'border-success/60 bg-success/15 text-success'
          : 'border-border bg-transparent text-transparent hover:border-brand/70 hover:bg-brand/10 hover:text-brand',
        busy && 'opacity-50',
      )}
      style={{ width: size, height: size }}
    >
      {busy ? <RefreshCw size={size - 7} className="animate-spin-slow text-muted-foreground" /> : <Check size={size - 8} strokeWidth={3} />}
    </button>
  );
}

export default function DashboardView() {
  const { data, notes, tasks, lists, bookmarks, stickies, folders, navigate, openNote, refresh, toast, insights, t } = useWorkbench();
  const [busyId, setBusyId] = useState('');
  const [starting, setStarting] = useState(false);

  const now = new Date();
  const today = todayLocal();
  const openTasks = useMemo(
    () => (tasks || []).filter((task) => task.status !== 'done'),
    [tasks],
  );

  const focusTask = useMemo(() => {
    const inProgress = openTasks
      .filter((task) => task.status === 'in_progress')
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    if (inProgress.length) return { task: inProgress[0], auto: false };
    const ranked = [...openTasks].sort((a, b) => {
      const overdue = (task) => (task.dueDate && task.dueDate <= today ? 0 : 1);
      if (overdue(a) !== overdue(b)) return overdue(a) - overdue(b);
      const pri = { high: 0, medium: 1, low: 2 };
      if ((pri[a.priority] ?? 1) !== (pri[b.priority] ?? 1)) return (pri[a.priority] ?? 1) - (pri[b.priority] ?? 1);
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    });
    return ranked.length ? { task: ranked[0], auto: true } : { task: null, auto: true };
  }, [openTasks, today]);

  const queue = useMemo(
    () => openTasks.filter((task) => task.id !== focusTask.task?.id),
    [focusTask.task?.id, openTasks],
  );

  const doneToday = useMemo(
    () => (tasks || []).filter((task) => task.status === 'done' && (task.completedAt || '').slice(0, 10) === today).length,
    [tasks, today],
  );

  const recentNotes = useMemo(
    () =>
      [...(notes || [])]
        .filter((n) => !n.trashedAt && !n.folderIndex)
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
        .slice(0, 4),
    [notes],
  );

  const pinnedStickies = useMemo(() => {
    const sorted = [...(stickies || [])].sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    });
    return sorted.slice(0, 3);
  }, [stickies]);

  const topBookmarks = useMemo(() => {
    const sorted = [...(bookmarks || [])].sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    });
    return sorted.slice(0, 4);
  }, [bookmarks]);

  const folderName = (id) => folders?.find((f) => f.id === id)?.name || '草稿箱';
  const listName = (id) => lists?.find((l) => l.id === id)?.name || '收件箱';

  async function patchTask(taskId, patch, okMessage) {
    setBusyId(taskId);
    try {
      await api.put(`/api/tasks/${taskId}`, patch);
      await refresh();
      if (okMessage) toast.success(okMessage);
    } catch (err) {
      toast.error(err?.message || '更新任务失败');
    } finally {
      setBusyId('');
    }
  }

  const focus = focusTask.task;
  const focusProgress = focus ? subtaskProgress(focus) : null;
  const focusLinks = focus
    ? {
        notes: (focus.linkedNoteIds || []).map((id) => notes.find((n) => n.id === id)).filter(Boolean),
        bookmarks: (focus.linkedBookmarkIds || []).map((id) => bookmarks.find((b) => b.id === id)).filter(Boolean),
      }
    : { notes: [], bookmarks: [] };

  const toggleSubtask = async (task, subId) => {
    const next = (task.subtasks || []).map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    await patchTask(task.id, { subtasks: next });
  };

  const startFocus = async () => {
    if (!focus || starting) return;
    setStarting(true);
    try {
      await patchTask(focus.id, { status: 'in_progress' }, '开始专注，保持节奏');
    } finally {
      setStarting(false);
    }
  };

  const counts = insights?.counts || {};
  const publicNotes = counts.publicNotes || 0;

  return (
    <div className="orbit-scroll h-full">
      <div className="mx-auto w-full max-w-[1420px] px-4 pb-10 pt-5 sm:px-6 lg:px-8 lg:pt-7">
        {/* Greeting */}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-2.5 py-1">
                <CalendarDays size={11} />
                {now.getFullYear()} 年 {now.getMonth() + 1} 月 {now.getDate()} 日 · 星期{['日', '一', '二', '三', '四', '五', '六'][now.getDay()]}
              </span>
              {doneToday > 0 ? (
                <span className="inline-flex items-center gap-1 text-success/90">
                  <Check size={12} /> 今天已完成 {doneToday} 项
                </span>
              ) : null}
            </div>
            <h2 className="text-balance text-[22px] font-semibold tracking-tight text-foreground sm:text-[26px]">
              {greeting(now.getHours())}，欢迎回来
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              今天只看该做什么——把注意力放在最重要的一件事上。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-3 rounded-full border border-border/70 bg-card/50 px-3.5 py-1.5 text-[11px] text-muted-foreground sm:flex">
              <span>{openTasks.length} 项待办</span>
              <span className="h-3 w-px bg-border" />
              <span>{recentNotes.length ? counts.notes || 0 : 0} 篇笔记</span>
              <span className="h-3 w-px bg-border" />
              <span>{publicNotes} 篇公开</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('insights')}>
              <Sparkles size={13} /> Insights
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_332px]">
          {/* Left main column */}
          <div className="min-w-0 space-y-5">
            {/* Focus card */}
            <section
              className="orbit-noise relative overflow-hidden rounded-[22px] border border-border/80 p-5 shadow-[0_30px_80px_-40px_var(--shadow-color)] sm:p-6"
              style={{
                background:
                  'linear-gradient(135deg, color-mix(in srgb, var(--brand) 20%, var(--card)) 0%, var(--card) 52%, color-mix(in srgb, var(--brand) 7%, var(--surface)) 100%)',
              }}
            >
              <div
                className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-40 blur-3xl"
                style={{ background: 'radial-gradient(circle, var(--brand), transparent 68%)' }}
              />
              <div className="relative flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  <span className={cn('h-1.5 w-1.5 rounded-full', focus?.status === 'in_progress' ? 'animate-pulse-soft bg-brand' : 'bg-muted-foreground/50')} />
                  {focus?.status === 'in_progress' ? '正在进行' : '建议现在开始'}
                </div>
                {focus ? (
                  <div className="flex items-center gap-1.5">
                    <Badge tone={priorityTone(focus.priority)}>{priorityLabel(focus.priority)}</Badge>
                    {focus.recurrence && focus.recurrence !== 'none' ? (
                      <Badge tone="neutral">
                        <RefreshCw size={10} />
                        {focus.recurrence === 'daily'
                          ? '每天'
                          : focus.recurrence === 'weekly'
                            ? '每周'
                            : focus.recurrence === 'monthly'
                              ? '每月'
                              : '工作日'}
                      </Badge>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {focus ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('tasks', { taskId: focus.id })}
                    className="relative mt-3 block max-w-full text-left"
                  >
                    <h3 className="text-balance break-words text-[21px] font-semibold leading-snug tracking-tight text-foreground transition-colors hover:text-brand sm:text-[25px]">
                      {focus.title}
                    </h3>
                  </button>
                  <div className="relative mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <ListChecks size={12} /> {listName(focus.listId)}
                    </span>
                    {dueInfo(focus.dueDate) ? (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 font-medium',
                          dueInfo(focus.dueDate).tone === 'danger'
                            ? 'text-destructive'
                            : dueInfo(focus.dueDate).tone === 'warning'
                              ? 'text-warning'
                              : 'text-muted-foreground',
                        )}
                      >
                        <Clock size={12} /> {dueInfo(focus.dueDate).label}
                      </span>
                    ) : null}
                    {focus.notes ? <span className="line-clamp-1 max-w-[420px] opacity-80">· {focus.notes}</span> : null}
                  </div>

                  {focusProgress && focusProgress.total > 0 ? (
                    <div className="relative mt-4">
                      <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>子任务进度</span>
                        <span className="font-medium text-foreground/80">
                          {focusProgress.done} / {focusProgress.total}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/8">
                        <div
                          className="h-full rounded-full bg-brand transition-[width] duration-500"
                          style={{ width: `${focusProgress.pct}%` }}
                        />
                      </div>
                      <div className="mt-3 space-y-1.5">
                        {(focus.subtasks || []).map((sub) => (
                          <div key={sub.id} className="flex items-center gap-2.5">
                            <TaskCheck done={sub.done} busy={busyId === focus.id} onToggle={() => toggleSubtask(focus, sub.id)} size={17} />
                            <span className={cn('text-[12.5px]', sub.done ? 'text-muted-foreground line-through' : 'text-foreground/90')}>
                              {sub.title}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {(focusLinks.notes.length > 0 || focusLinks.bookmarks.length > 0) ? (
                    <div className="relative mt-4 flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 inline-flex items-center gap-1 text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground/70">
                        <Link2 size={11} /> 上下文
                      </span>
                      {focusLinks.notes.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => openNote(n.id)}
                          className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-brand/40 hover:bg-brand/10"
                        >
                          <FileText size={11} className="shrink-0 text-brand" />
                          <span className="truncate">{n.title}</span>
                        </button>
                      ))}
                      {focusLinks.bookmarks.map((b) => (
                        <a
                          key={b.id}
                          href={b.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-brand/40 hover:bg-brand/10"
                        >
                          <BookmarkIcon size={11} className="shrink-0 text-warning" />
                          <span className="truncate">{b.title}</span>
                        </a>
                      ))}
                    </div>
                  ) : null}

                  <div className="relative mt-5 flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="md" onClick={() => patchTask(focus.id, { status: 'done' }, '完成一件事，继续前进')} disabled={busyId === focus.id}>
                      <Check size={15} strokeWidth={2.4} /> 完成
                    </Button>
                    {focus.status !== 'in_progress' ? (
                      <Button variant="secondary" size="md" onClick={startFocus} disabled={starting || busyId === focus.id}>
                        <Play size={14} /> {starting ? '开始中…' : '开始专注'}
                      </Button>
                    ) : (
                      <Button variant="ghost" size="md" onClick={() => navigate('tasks', { taskId: focus.id })}>
                        打开任务详情 <ArrowRight size={13} />
                      </Button>
                    )}
                    {focus.status === 'in_progress' ? (
                      <Button variant="ghost" size="md" onClick={() => patchTask(focus.id, { status: 'todo' })} disabled={busyId === focus.id}>
                        暂停
                      </Button>
                    ) : null}
                    <span className="ml-auto hidden items-center gap-1 text-[10.5px] text-muted-foreground/70 sm:flex">
                      <Wand2 size={11} /> 完成当前任务后会自动推荐下一件最重要的事
                    </span>
                  </div>
                </>
              ) : (
                <div className="relative mt-4 flex flex-col items-start gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand/25 bg-brand/10 text-brand">
                    <ListChecks size={22} />
                  </div>
                  <div>
                    <h3 className="text-[19px] font-semibold tracking-tight">今天还没有待办</h3>
                    <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
                      清空待办也是一种成就。写下今天最想推进的一件事，或者去看看知识库里最近的想法。
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" onClick={() => navigate('tasks', { focusComposer: true, createNonce: Date.now() })}>
                      <ListChecks size={14} /> 新建第一项任务
                    </Button>
                    <Button variant="outline" onClick={() => navigate('notes')}>
                      <FileText size={14} /> 去写笔记
                    </Button>
                  </div>
                </div>
              )}
            </section>

            {/* Queue */}
            <section className="orbit-panel p-4 sm:p-5">
              <SectionTitle
                sub={queue.length ? `${queue.length} 项待办在队列中` : '队列已清空'}
                action={
                  <button
                    type="button"
                    onClick={() => navigate('tasks')}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-brand"
                  >
                    查看全部 <ChevronRight size={13} />
                  </button>
                }
              >
                逾期 / 今日截止与高优队列
              </SectionTitle>
              {queue.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Check size={17} />}
                  title={openTasks.length === 0 ? '队列为空' : '没有其他待办'}
                  description={openTasks.length === 0 ? '写下今天最想推进的一件事。' : '当前只剩正在进行的焦点任务，保持专注。'}
                />
              ) : (
                <div className="-mx-1.5 space-y-0.5">
                  {queue.slice(0, 8).map((task) => {
                    const due = dueInfo(task.dueDate);
                    return (
                      <div
                        key={task.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate('tasks', { taskId: task.id })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') navigate('tasks', { taskId: task.id });
                        }}
                        className="group flex items-center gap-3 rounded-[12px] px-2.5 py-2 transition-colors hover:bg-muted/60"
                      >
                        <TaskCheck done={false} busy={busyId === task.id} onToggle={() => patchTask(task.id, { status: 'done' }, '已完成')} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-medium text-foreground">{task.title}</span>
                            {task.priority === 'high' ? <Flame size={12} className="shrink-0 text-destructive/80" /> : null}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] text-muted-foreground">
                            <span>{listName(task.listId)}</span>
                            {due ? (
                              <span className={due.tone === 'danger' ? 'font-medium text-destructive' : due.tone === 'warning' ? 'font-medium text-warning' : ''}>
                                {due.label}
                              </span>
                            ) : null}
                            {task.subtasks?.length ? (
                              <span>
                                {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length} 子任务
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <Button
                          variant="subtle"
                          size="xs"
                          className="opacity-0 transition-opacity group-hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            patchTask(task.id, { status: 'in_progress' }, '已设为正在进行');
                          }}
                          disabled={busyId === task.id}
                          title="设为正在进行"
                        >
                          <Play size={11} /> 开始
                        </Button>
                      </div>
                    );
                  })}
                  {queue.length > 8 ? (
                    <button
                      type="button"
                      onClick={() => navigate('tasks')}
                      className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg py-2 text-[11.5px] text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    >
                      还有 {queue.length - 8} 项，查看全部 <ArrowRight size={12} />
                    </button>
                  ) : null}
                </div>
              )}
            </section>

            {/* Garden strip */}
            <section className="orbit-panel flex flex-wrap items-center gap-4 p-4 sm:p-5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-brand/12 text-brand">
                <Sparkles size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold">个人数字花园</div>
                <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  {publicNotes > 0
                    ? `${publicNotes} 篇公开笔记与 ${insights?.counts?.stickiesPublic || 0} 条公开随想，随时可对外展示。`
                    : '把值得分享的笔记或便利贴设为「公开」，就会出现在数字花园展示页。'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => navigate('settings')}>
                  隐私设置
                </Button>
                <a href="/showcase" target="_blank" rel="noreferrer">
                  <Button variant="primary" size="sm">
                    打开花园 <ArrowRight size={13} />
                  </Button>
                </a>
              </div>
            </section>
          </div>

          {/* Right column */}
          <aside className="min-w-0 space-y-5">
            {/* Stickies */}
            <section className="orbit-panel p-4">
              <SectionTitle
                sub="置顶的随手灵感"
                action={
                  <button
                    type="button"
                    onClick={() => navigate('stickies')}
                    className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground hover:text-brand"
                  >
                    全部 <ChevronRight size={13} />
                  </button>
                }
              >
                <span className="inline-flex items-center gap-1.5">
                  <StickyNote size={13} className="text-brand" /> 手边便利贴
                </span>
              </SectionTitle>
              {pinnedStickies.length === 0 ? (
                <EmptyState
                  compact
                  icon={<StickyNote size={16} />}
                  title="还没有便利贴"
                  description="随手记下灵感，稍后可一键转为笔记或待办。"
                  action={
                    <Button size="sm" variant="outline" onClick={() => navigate('stickies', { createNonce: Date.now() })}>
                      <StickyNote size={13} /> 写一条
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {pinnedStickies.map((sticky) => {
                    const tone = STICKY_TONES[sticky.color] || STICKY_TONES.amber;
                    return (
                      <button
                        key={sticky.id}
                        type="button"
                        onClick={() => navigate('stickies', { stickyId: sticky.id })}
                        className="block w-full rounded-[14px] border p-3 text-left transition-transform duration-200 hover:-translate-y-0.5"
                        style={{ background: tone.bg, borderColor: tone.border }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: tone.dot }} />
                          <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                            {sticky.pinned ? <Pin size={10} /> : null}
                            {relativeTime(sticky.updatedAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-4 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-foreground/90">
                          {sticky.content}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Recent notes */}
            <section className="orbit-panel p-4">
              <SectionTitle
                sub="最近续写"
                action={
                  <button
                    type="button"
                    onClick={() => navigate('notes')}
                    className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground hover:text-brand"
                  >
                    全部 <ChevronRight size={13} />
                  </button>
                }
              >
                <span className="inline-flex items-center gap-1.5">
                  <FileText size={13} className="text-brand" /> 最近续写
                </span>
              </SectionTitle>
              {recentNotes.length === 0 ? (
                <EmptyState compact icon={<FileText size={16} />} title="知识库还是空的" description="从一篇笔记开始，让想法在这里生长。" />
              ) : (
                <div className="-mx-1.5 space-y-0.5">
                  {recentNotes.map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => openNote(note.id)}
                      className="group flex w-full items-start gap-2.5 rounded-[11px] px-2.5 py-2 text-left transition-colors hover:bg-muted/60"
                    >
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] border border-border/70 bg-card/60 text-muted-foreground group-hover:text-brand">
                        <FileText size={12} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-medium text-foreground">{note.title}</span>
                          {note.isPublic ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" title="已公开" /> : null}
                        </span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
                          {folderName(note.folderId)} · {relativeTime(note.updatedAt)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Bookmarks */}
            <section className="orbit-panel p-4">
              <SectionTitle
                sub="常用收藏"
                action={
                  <button
                    type="button"
                    onClick={() => navigate('bookmarks')}
                    className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground hover:text-brand"
                  >
                    全部 <ChevronRight size={13} />
                  </button>
                }
              >
                <span className="inline-flex items-center gap-1.5">
                  <BookmarkIcon size={13} className="text-warning" /> 常用书签
                </span>
              </SectionTitle>
              {topBookmarks.length === 0 ? (
                <EmptyState compact icon={<BookmarkIcon size={16} />} title="还没有书签" description="收藏工具、文档与值得反复阅读的链接。" />
              ) : (
                <div className="-mx-1.5 space-y-0.5">
                  {topBookmarks.map((bm) => (
                    <a
                      key={bm.id}
                      href={bm.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 transition-colors hover:bg-muted/60"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-[7px] border border-border/70 bg-card/70 text-[10px] font-semibold uppercase text-muted-foreground">
                        {bm.favicon ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={bm.favicon}
                            alt=""
                            className="h-4 w-4"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          (bm.title || '?').slice(0, 1)
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-foreground group-hover:text-brand">{bm.title}</span>
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {(() => {
                            try {
                              return new URL(bm.url).hostname;
                            } catch {
                              return bm.url;
                            }
                          })()}
                        </span>
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

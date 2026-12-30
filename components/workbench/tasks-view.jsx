'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  X,
  CalendarDays,
  ListChecks,
  Rows3,
  SquareKanban,
  Trash2,
  Pencil,
  Repeat,
  FileText,
  Bookmark as BookmarkIcon,
  Clock,
  Flag,
  Check,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Inbox,
  SearchX,
  FolderPlus,
  ListTodo,
  GripVertical,
  Settings2,
  Wand2,
  Play,
  CircleCheck,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import TaskInspector from './task-inspector.jsx';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Input,
  Modal,
  Segmented,
  Spinner,
  ToggleChip,
} from '@/components/ui/index.js';
import { api, todayLocal } from '@/lib/api.js';
import { parseTaskInput } from '@/lib/task-parser.js';
import { cn } from '@/lib/utils.js';

const VIEW_STORAGE_KEY = 'orbit:tasks:view';

const VIEW_OPTIONS = [
  { value: 'board', label: '看板', icon: <SquareKanban size={13} /> },
  { value: 'list', label: '清单', icon: <Rows3 size={13} /> },
  { value: 'calendar', label: '日历', icon: <CalendarDays size={13} /> },
];

const STATUS_COLUMNS = [
  { status: 'todo', label: '待办', dot: 'bg-muted-foreground/60', icon: <ListTodo size={15} /> },
  { status: 'in_progress', label: '进行中', dot: 'bg-brand', icon: <Play size={15} /> },
  { status: 'done', label: '已完成', dot: 'bg-success', icon: <CircleCheck size={15} /> },
];

const STATUS_LABEL = { todo: '待办', in_progress: '进行中', done: '已完成' };

const PRIORITY = {
  high: { label: '高', tone: 'danger', dot: 'bg-destructive', rank: 0 },
  medium: { label: '中', tone: 'warning', dot: 'bg-warning', rank: 1 },
  low: { label: '低', tone: 'neutral', dot: 'bg-muted-foreground/50', rank: 2 },
};

const RECURRENCE_LABEL = { daily: '每天', weekly: '每周', monthly: '每月', weekdays: '工作日' };

const LIST_COLORS = {
  sky: 'var(--sem-sky)',
  blue: 'var(--sem-blue)',
  rose: 'var(--sem-rose)',
  red: 'var(--sem-red)',
  amber: 'var(--sem-amber)',
  orange: 'var(--sem-orange)',
  emerald: 'var(--sem-emerald)',
  green: 'var(--sem-green)',
  teal: 'var(--sem-teal)',
  violet: 'var(--sem-violet)',
  purple: 'var(--sem-purple)',
  pink: 'var(--sem-pink)',
  lime: 'var(--sem-lime)',
  slate: 'var(--sem-slate)',
};

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dayKey(year, monthIndex, day) {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function offsetDayKey(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dayKey(d.getFullYear(), d.getMonth(), d.getDate());
}

function dayDiff(fromKey, toKey) {
  return Math.round((Date.parse(`${toKey}T00:00:00`) - Date.parse(`${fromKey}T00:00:00`)) / 86400000);
}

function monthCells(year, monthIndex) {
  const offset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(year, monthIndex, 1 - offset + i);
    cells.push({
      key: dayKey(d.getFullYear(), d.getMonth(), d.getDate()),
      day: d.getDate(),
      inMonth: d.getFullYear() === year && d.getMonth() === monthIndex,
    });
  }
  return cells;
}

function dueMeta(dueDate, today) {
  if (!dueDate) return null;
  if (dueDate < today) {
    const days = Math.max(1, dayDiff(dueDate, today));
    return { label: `逾期 ${days} 天`, tone: 'danger' };
  }
  if (dueDate === today) return { label: '今天', tone: 'warning' };
  const diff = dayDiff(today, dueDate);
  if (diff === 1) return { label: '明天', tone: 'neutral' };
  const d = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { label: dueDate, tone: 'neutral' };
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return { label: sameYear ? `${d.getMonth() + 1}/${d.getDate()}` : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`, tone: 'neutral' };
}

function subtaskProgress(task) {
  const subtasks = task.subtasks || [];
  const total = subtasks.length;
  const done = subtasks.filter((s) => s.done).length;
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
}

function listColor(color) {
  return LIST_COLORS[String(color || '').toLowerCase()] || 'var(--brand)';
}

function readInitialViewMode() {
  if (typeof window === 'undefined') return 'board';
  try {
    const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
    if (saved === 'board' || saved === 'list' || saved === 'calendar') return saved;
  } catch {
    /* ignore */
  }
  return 'board';
}

function TaskCheck({ done, busy, onToggle, size = 18, label }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      disabled={busy}
      aria-label={label || (done ? '标记为未完成' : '标记为已完成')}
      aria-pressed={done}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-50',
        done
          ? 'border-success/60 bg-success/15 text-success'
          : 'border-border bg-transparent text-transparent hover:border-brand/70 hover:bg-brand/10 hover:text-brand',
      )}
      style={{ width: size, height: size }}
    >
      {busy ? <Spinner size={size - 7} /> : <Check size={size - 8} strokeWidth={3} />}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  Task card (kanban)                                                        */
/* -------------------------------------------------------------------------- */

function TaskCard({ task, listName, today, highlighted, busy, dragging, onOpen, onToggleDone, onDragStart, onDragEnd }) {
  const due = dueMeta(task.dueDate, today);
  const progress = subtaskProgress(task);
  const pri = PRIORITY[task.priority] || PRIORITY.medium;
  const recurrence = task.recurrence && task.recurrence !== 'none' ? RECURRENCE_LABEL[task.recurrence] || '' : '';
  const tags = task.tags || [];
  const noteCount = task.linkedNoteIds?.length || 0;
  const bookmarkCount = task.linkedBookmarkIds?.length || 0;
  const done = task.status === 'done';

  return (
    <article
      id={`task-card-${task.id}`}
      draggable
      onClick={() => onOpen(task.id)}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
        onDragStart?.(task.id);
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'group relative cursor-pointer rounded-[14px] border bg-card p-3 shadow-sm hover:shadow-lg transition-[border-color,box-shadow,transform,opacity] duration-150 hover:-translate-y-px hover:border-brand/35',
        highlighted ? 'border-brand/55 ring-2 ring-brand/15' : 'border-border/80',
        dragging && 'opacity-40',
        done && 'bg-card/60',
      )}
    >
      <div className="flex items-start gap-2.5">
        <TaskCheck
          done={done}
          busy={busy}
          onToggle={() => onToggleDone(task)}
          size={18}
          label={done ? `将「${task.title}」标记为未完成` : `完成「${task.title}」`}
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(task.id);
          }}
          aria-label={`打开任务详情：${task.title}`}
          className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <span
            className={cn(
              'block break-words text-[12.5px] font-medium leading-snug',
              done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'text-foreground',
            )}
          >
            {task.title}
          </span>
        </button>
        <GripVertical size={13} className="mt-0.5 shrink-0 text-muted-foreground/30 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-[28px]">
        <Badge tone={pri.tone}>
          <Flag size={9} />
          {pri.label}优先
        </Badge>
        {due ? (
          <Badge tone={due.tone} title={`截止日期 ${task.dueDate}`}>
            <Clock size={9} />
            {due.label}
          </Badge>
        ) : null}
        {recurrence ? (
          <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
            <Repeat size={10} />
            {recurrence}
          </span>
        ) : null}
      </div>

      {tags.length ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-[28px]">
          {tags.slice(0, 3).map((tag) => (
            <span key={tag} className="max-w-[120px] truncate rounded-full bg-muted px-1.5 py-px text-[10px] text-muted-foreground">
              #{tag}
            </span>
          ))}
          {tags.length > 3 ? <span className="text-[10px] text-muted-foreground/70">+{tags.length - 3}</span> : null}
        </div>
      ) : null}

      {progress.total > 0 ? (
        <div className="mt-2.5 pl-[28px]">
          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
            <span>子任务</span>
            <span className="tabular-nums">
              {progress.done} / {progress.total}
            </span>
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-foreground/10">
            <div
              className={cn('h-full rounded-full transition-[width] duration-500', progress.pct === 100 ? 'bg-success' : 'bg-brand')}
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 pt-2 pl-[28px] text-[10.5px] text-muted-foreground">
        <span className="inline-flex min-w-0 max-w-full items-center gap-1">
          <ListTodo size={10} className="shrink-0" />
          <span className="truncate">{listName}</span>
        </span>
        {noteCount > 0 ? (
          <span className="inline-flex items-center gap-1" title="关联笔记">
            <FileText size={10} />
            {noteCount}
          </span>
        ) : null}
        {bookmarkCount > 0 ? (
          <span className="inline-flex items-center gap-1" title="关联书签">
            <BookmarkIcon size={10} />
            {bookmarkCount}
          </span>
        ) : null}
        {task.notes ? (
          <span className="line-clamp-1 max-w-full flex-1 basis-full text-[10px] text-muted-foreground/60 sm:basis-auto">
            {task.notes}
          </span>
        ) : null}
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/*  Dense list row                                                            */
/* -------------------------------------------------------------------------- */

function TaskRow({ task, listName, today, highlighted, busy, onOpen, onToggleDone }) {
  const due = dueMeta(task.dueDate, today);
  const progress = subtaskProgress(task);
  const pri = PRIORITY[task.priority] || PRIORITY.medium;
  const recurrence = task.recurrence && task.recurrence !== 'none' ? RECURRENCE_LABEL[task.recurrence] || '' : '';
  const tags = task.tags || [];
  const noteCount = task.linkedNoteIds?.length || 0;
  const bookmarkCount = task.linkedBookmarkIds?.length || 0;
  const done = task.status === 'done';

  return (
    <li
      id={`task-card-${task.id}`}
      className={cn(
        'group flex items-start gap-2.5 px-3 py-2.5 transition-colors sm:px-4',
        highlighted ? 'bg-brand/[0.06]' : 'hover:bg-muted/40',
      )}
    >
      <span className="pt-0.5">
        <TaskCheck
          done={done}
          busy={busy}
          onToggle={() => onToggleDone(task)}
          size={18}
          label={done ? `将「${task.title}」标记为未完成` : `完成「${task.title}」`}
        />
      </span>
      <button
        type="button"
        onClick={() => onOpen(task.id)}
        aria-label={`打开任务详情：${task.title}`}
        className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={cn(
              'break-words text-[13px] font-medium leading-snug',
              done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'text-foreground',
            )}
          >
            {task.title}
          </span>
          <Badge tone={pri.tone}>
            <Flag size={9} />
            {pri.label}
          </Badge>
          {recurrence ? (
            <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
              <Repeat size={10} />
              {recurrence}
            </span>
          ) : null}
          {tags.map((tag) => (
            <span key={tag} className="max-w-[120px] truncate rounded-full bg-muted px-1.5 py-px text-[10px] text-muted-foreground">
              #{tag}
            </span>
          ))}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
          {due ? (
            <span
              className={cn(
                'inline-flex items-center gap-1',
                due.tone === 'danger' && 'font-medium text-destructive',
                due.tone === 'warning' && 'font-medium text-warning',
              )}
            >
              <Clock size={10} />
              {due.label}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Clock size={10} />
              未排期
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <ListTodo size={10} />
            {listName}
          </span>
          {progress.total > 0 ? (
            <span className="inline-flex items-center gap-1.5" title="子任务进度">
              <span className="h-1 w-12 overflow-hidden rounded-full bg-foreground/10">
                <span
                  className={cn('block h-full rounded-full', progress.pct === 100 ? 'bg-success' : 'bg-brand')}
                  style={{ width: `${progress.pct}%` }}
                />
              </span>
              <span className="tabular-nums">
                {progress.done}/{progress.total}
              </span>
            </span>
          ) : null}
          {noteCount > 0 ? (
            <span className="inline-flex items-center gap-1" title="关联笔记">
              <FileText size={10} />
              {noteCount}
            </span>
          ) : null}
          {bookmarkCount > 0 ? (
            <span className="inline-flex items-center gap-1" title="关联书签">
              <BookmarkIcon size={10} />
              {bookmarkCount}
            </span>
          ) : null}
        </span>
      </button>
      {task.notes ? (
        <span className="hidden max-w-[160px] shrink-0 self-center truncate text-[10.5px] text-muted-foreground/60 lg:block" title={task.notes}>
          {task.notes}
        </span>
      ) : null}
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/*  Task-list panel (rail + mobile manager modal share this)                   */
/* -------------------------------------------------------------------------- */

function ListsPanel({ lists, tasks, activeListId, onSelect, onDelete, refresh, toast }) {
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const newInputRef = useRef(null);
  const editInputRef = useRef(null);

  const counts = useMemo(() => {
    const map = new Map();
    let total = 0;
    for (const task of tasks || []) {
      if (task.status === 'done') continue;
      total += 1;
      if (task.listId) map.set(task.listId, (map.get(task.listId) || 0) + 1);
    }
    return { map, total };
  }, [tasks]);

  useEffect(() => {
    if (!showNew) return undefined;
    const timer = setTimeout(() => newInputRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [showNew]);

  useEffect(() => {
    if (!editingId) return undefined;
    const timer = setTimeout(() => {
      editInputRef.current?.focus();
      editInputRef.current?.select?.();
    }, 40);
    return () => clearTimeout(timer);
  }, [editingId]);

  useEffect(() => {
    if (editingId && !(lists || []).some((l) => l.id === editingId)) {
      setEditingId('');
      setEditName('');
    }
  }, [lists, editingId]);

  async function handleCreate(e) {
    e?.preventDefault?.();
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const res = await api.post('/api/task-lists', { name });
      setNewName('');
      setShowNew(false);
      await refresh();
      const createdId = res.data?.list?.id;
      if (createdId) onSelect?.(createdId);
      toast.success('清单已创建');
    } catch (err) {
      toast.error(err?.message || '创建清单失败');
    } finally {
      setCreating(false);
    }
  }

  function startRename(list) {
    setEditingId(list.id);
    setEditName(list.name || '');
  }

  function cancelRename() {
    setEditingId('');
    setEditName('');
  }

  async function handleRename(e, list) {
    e?.preventDefault?.();
    if (renaming) return;
    const name = editName.trim();
    if (!name) return;
    if (name === list.name) {
      cancelRename();
      return;
    }
    setRenaming(true);
    try {
      await api.put(`/api/task-lists/${list.id}`, { name });
      await refresh();
      toast.success('清单已重命名');
      cancelRename();
    } catch (err) {
      toast.error(err?.message || '重命名清单失败');
    } finally {
      setRenaming(false);
    }
  }

  return (
    <div className="min-w-0">
      <nav aria-label="任务清单筛选" className="space-y-0.5">
        <button
          type="button"
          onClick={() => onSelect?.('')}
          aria-pressed={!activeListId}
          className={cn(
            'flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[12px] transition-colors',
            !activeListId ? 'bg-brand/12 font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
          )}
        >
          <Inbox size={13} className={cn('shrink-0', !activeListId && 'text-brand')} />
          <span className="min-w-0 flex-1 truncate">全部</span>
          <span
            className={cn(
              'shrink-0 rounded-full px-1.5 py-px text-[10px] tabular-nums',
              !activeListId ? 'bg-brand/15 text-brand' : 'bg-muted text-muted-foreground',
            )}
          >
            {counts.total}
          </span>
        </button>

        {(lists || []).map((list) =>
          editingId === list.id ? (
            <form key={list.id} onSubmit={(e) => handleRename(e, list)} className="flex min-w-0 items-center gap-1 px-1 py-1">
              <input
                ref={editInputRef}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelRename();
                  }
                }}
                aria-label={`重命名清单 ${list.name}`}
                maxLength={40}
                className="h-7 min-w-0 flex-1 rounded-[8px] border border-brand/40 bg-background/60 px-2 text-[12px] text-foreground outline-none focus:ring-2 focus:ring-brand/15"
              />
              <IconButton type="submit" size="icon-sm" variant="subtle" aria-label="保存清单名称" title="保存" disabled={!editName.trim() || renaming}>
                {renaming ? <Spinner size={11} /> : <Check size={13} />}
              </IconButton>
              <IconButton type="button" size="icon-sm" variant="ghost" aria-label="取消重命名" title="取消" onClick={cancelRename} disabled={renaming}>
                <X size={13} />
              </IconButton>
            </form>
          ) : (
            <div
              key={list.id}
              className={cn(
                'group flex items-center gap-1 rounded-[10px] transition-colors',
                activeListId === list.id ? 'bg-brand/12' : 'hover:bg-muted/50',
              )}
            >
              <button
                type="button"
                onClick={() => onSelect?.(list.id)}
                aria-pressed={activeListId === list.id}
                title={`${list.name}（${counts.map.get(list.id) || 0} 项未完成）`}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[12px]"
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: listColor(list.color) }} aria-hidden="true" />
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate',
                    activeListId === list.id ? 'font-medium text-foreground' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                >
                  {list.name}
                </span>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-1.5 py-px text-[10px] tabular-nums',
                    activeListId === list.id ? 'bg-brand/15 text-brand' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {counts.map.get(list.id) || 0}
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-0.5 pr-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <button
                  type="button"
                  onClick={() => startRename(list)}
                  aria-label={`重命名清单 ${list.name}`}
                  title="重命名"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete?.(list)}
                  aria-label={`删除清单 ${list.name}`}
                  title="删除清单"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/12 hover:text-destructive"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
          ),
        )}
      </nav>

      <div className="mt-2">
        {showNew ? (
          <form onSubmit={handleCreate} className="flex min-w-0 items-center gap-1 px-1">
            <Input
              ref={newInputRef}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowNew(false);
                  setNewName('');
                }
              }}
              placeholder="清单名称"
              aria-label="新清单名称"
              maxLength={40}
              className="min-w-0 flex-1 text-[12px]"
            />
            <IconButton type="submit" size="icon-sm" variant="subtle" aria-label="创建清单" title="创建" disabled={!newName.trim() || creating}>
              {creating ? <Spinner size={11} /> : <Check size={13} />}
            </IconButton>
            <IconButton
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="取消新建清单"
              title="取消"
              onClick={() => {
                setShowNew(false);
                setNewName('');
              }}
              disabled={creating}
            >
              <X size={13} />
            </IconButton>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="flex w-full items-center gap-1.5 rounded-[10px] px-2 py-1.5 text-[11.5px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          >
            <FolderPlus size={13} />
            新建清单
          </button>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Calendar (month grid + selected-day agenda)                               */
/* -------------------------------------------------------------------------- */

function CalendarBoard({ ym, onChangeMonth, onGoToday, selectedDay, onSelectDay, tasks, today, onOpenTask, highlightedId }) {
  const cells = useMemo(() => monthCells(ym.y, ym.m), [ym]);
  const byDay = useMemo(() => {
    const map = new Map();
    for (const task of tasks || []) {
      if (!task.dueDate) continue;
      const bucket = map.get(task.dueDate);
      if (bucket) bucket.push(task);
      else map.set(task.dueDate, [task]);
    }
    return map;
  }, [tasks]);

  const selectedTasks = byDay.get(selectedDay) || [];
  const unscheduled = (tasks || []).filter((t) => !t.dueDate).length;
  const selectedDate = new Date(`${selectedDay}T00:00:00`);
  const selectedLabel = Number.isNaN(selectedDate.getTime())
    ? selectedDay
    : `${selectedDate.getMonth() + 1} 月 ${selectedDate.getDate()} 日 · 周${WEEKDAYS[(selectedDate.getDay() + 6) % 7]}`;

  function shiftMonth(delta) {
    const next = new Date(ym.y, ym.m + delta, 1);
    onChangeMonth({ y: next.getFullYear(), m: next.getMonth() });
  }

  function handleDayClick(cell, dayTasks) {
    if (!cell.inMonth) {
      const d = new Date(`${cell.key}T00:00:00`);
      if (!Number.isNaN(d.getTime())) onChangeMonth({ y: d.getFullYear(), m: d.getMonth() });
    }
    onSelectDay(cell.key);
    if (dayTasks.length > 0) onOpenTask(dayTasks[0].id);
  }

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_288px] xl:gap-4">
      <section className="orbit-panel min-w-0 p-3 sm:p-4" aria-label="按月查看任务">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <IconButton variant="outline" size="icon-sm" aria-label="上个月" title="上个月" onClick={() => shiftMonth(-1)}>
              <ChevronLeft size={14} />
            </IconButton>
            <h3 className="min-w-[94px] text-center text-[13.5px] font-semibold tracking-tight text-foreground">
              {ym.y} 年 {ym.m + 1} 月
            </h3>
            <IconButton variant="outline" size="icon-sm" aria-label="下个月" title="下个月" onClick={() => shiftMonth(1)}>
              <ChevronRight size={14} />
            </IconButton>
          </div>
          <button
            type="button"
            onClick={onGoToday}
            className="rounded-full border border-border/70 bg-card/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-brand/40 hover:text-brand"
          >
            回到今天
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[10px] font-medium text-muted-foreground/80">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1">
              周{day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const dayTasks = byDay.get(cell.key) || [];
            const isToday = cell.key === today;
            const isSelected = cell.key === selectedDay;
            return (
              <div
                key={cell.key}
                onClick={() => handleDayClick(cell, dayTasks)}
                className={cn(
                  'min-w-0 rounded-[10px] border p-0.5 transition-colors sm:min-h-[108px] sm:p-1.5',
                  cell.inMonth ? 'border-border/50 bg-card/40' : 'border-transparent bg-transparent',
                  isToday && 'border-brand/30 bg-brand/[0.05]',
                  dayTasks.length > 0 && 'cursor-pointer hover:border-brand/40',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDayClick(cell, dayTasks);
                    }}
                    aria-label={`${cell.key}，${dayTasks.length ? `${dayTasks.length} 项任务` : '暂无任务'}`}
                    aria-pressed={isSelected}
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 sm:h-6 sm:w-6 sm:text-[11px]',
                      isToday
                        ? 'bg-brand text-brand-foreground'
                        : isSelected
                          ? 'bg-brand/12 text-brand'
                          : cell.inMonth
                            ? 'text-foreground/80 hover:bg-muted'
                            : 'text-muted-foreground/50 hover:bg-muted',
                    )}
                  >
                    {cell.day}
                  </button>
                  {dayTasks.length > 3 ? (
                    <span className="hidden pr-0.5 text-[9px] tabular-nums text-muted-foreground/70 sm:inline">+{dayTasks.length - 3}</span>
                  ) : null}
                </div>

                <div className="mt-1 hidden flex-col gap-0.5 sm:flex">
                  {dayTasks.slice(0, 3).map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTask(task.id);
                      }}
                      title={task.title}
                      className={cn(
                        'flex w-full items-center gap-1 rounded-[6px] border px-1.5 py-0.5 text-left text-[10.5px] leading-snug transition-colors',
                        task.status === 'done'
                          ? 'border-transparent bg-muted/40 text-muted-foreground/70 line-through'
                          : 'border-border/50 bg-background/50 text-foreground/85 hover:border-brand/40 hover:bg-brand/10',
                        highlightedId === task.id && 'border-brand/50 bg-brand/10',
                      )}
                    >
                      <span
                        className={cn('h-1.5 w-1.5 shrink-0 rounded-full', (PRIORITY[task.priority] || PRIORITY.medium).dot)}
                        aria-hidden="true"
                      />
                      <span className="truncate">{task.title}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1 sm:hidden">
                  {dayTasks.slice(0, 3).map((task) => (
                    <span
                      key={task.id}
                      className={cn('h-1.5 w-1.5 rounded-full', (PRIORITY[task.priority] || PRIORITY.medium).dot)}
                      aria-hidden="true"
                    />
                  ))}
                  {dayTasks.length > 3 ? (
                    <span className="text-[8.5px] leading-none text-muted-foreground">+{dayTasks.length - 3}</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <aside className="orbit-panel flex min-w-0 flex-col p-3 sm:p-4" aria-label="选中日期的任务">
        <header className="mb-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-[12px] font-semibold tracking-tight text-foreground">{selectedLabel}</div>
            <div className="mt-0.5 text-[10.5px] text-muted-foreground">
              {selectedTasks.length ? `${selectedTasks.length} 项任务到期` : '没有到期的任务'}
            </div>
          </div>
          {selectedDay === today ? <Badge tone="brand">今天</Badge> : null}
        </header>

        {selectedTasks.length === 0 ? (
          <EmptyState
            compact
            icon={<CalendarDays size={15} />}
            title="这一天没有任务"
            description="点击其他日期查看，或在顶部用自然语言添加带日期的任务。"
          />
        ) : (
          <div className="space-y-1">
            {selectedTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => onOpenTask(task.id)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-[10px] border px-2.5 py-2 text-left transition-colors',
                  highlightedId === task.id ? 'border-brand/40 bg-brand/[0.07]' : 'border-transparent hover:border-border/70 hover:bg-muted/50',
                )}
              >
                <span
                  className={cn('h-1.5 w-1.5 shrink-0 rounded-full', (PRIORITY[task.priority] || PRIORITY.medium).dot)}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block break-words text-[12px] font-medium leading-snug',
                      task.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground',
                    )}
                  >
                    {task.title}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">{STATUS_LABEL[task.status] || '待办'}</span>
                </span>
                <ChevronRight size={12} className="shrink-0 text-muted-foreground/50" />
              </button>
            ))}
          </div>
        )}

        <div className="mt-auto space-y-1.5 border-t border-border/50 pt-3 text-[10.5px] leading-relaxed text-muted-foreground/75">
          {unscheduled > 0 ? <p>另有 {unscheduled} 项任务未设置截止日期，不会出现在日历中。</p> : null}
          <p>点击日期会打开当天第一项任务；在顶部输入「明天 / 下周五 / 2026-01-05」即可为任务排期。</p>
        </div>
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Tasks view                                                                */
/* -------------------------------------------------------------------------- */

export default function TasksView() {
  const { tasks, lists, nav, refresh, toast, loading, storeVersion } = useWorkbench();
  const today = todayLocal();

  const [viewMode, setViewMode] = useState(readInitialViewMode);
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [activeListId, setActiveListId] = useState('');
  const [inspectorId, setInspectorId] = useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [addStatus, setAddStatus] = useState('todo');
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [dragTaskId, setDragTaskId] = useState('');
  const [dragOverStatus, setDragOverStatus] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [searchNonce, setSearchNonce] = useState(0);
  const [listModalOpen, setListModalOpen] = useState(false);
  const [deleteListId, setDeleteListId] = useState('');
  const [listDeleting, setListDeleting] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [calYM, setCalYM] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState(today);
  const composerRef = useRef(null);

  /* ---------------------------------------------------------------- nav ---- */
  useEffect(() => {
    if (nav?.taskId) setInspectorId(nav.taskId);
  }, [nav?.taskId, nav?._nonce]);

  useEffect(() => {
    if (!nav?.focusComposer && !nav?.createNonce) return undefined;
    const timer = setTimeout(() => {
      const el = composerRef.current;
      if (!el) return;
      el.focus();
      el.select?.();
    }, 60);
    return () => clearTimeout(timer);
  }, [nav?.focusComposer, nav?.createNonce]);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, viewMode);
    } catch {
      /* ignore */
    }
  }, [viewMode]);

  useEffect(() => {
    if (activeListId && !(lists || []).some((l) => l.id === activeListId)) setActiveListId('');
  }, [activeListId, lists]);

  /* ------------------------------------------------------------- search ---- */
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchResults(null);
      setSearchLoading(false);
      setSearchError(false);
      return undefined;
    }
    const controller = new AbortController();
    setSearchLoading(true);
    setSearchError(false);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q });
        if (activeListId) params.set('listId', activeListId);
        const res = await api.get(`/api/tasks?${params.toString()}`, { signal: controller.signal });
        if (!controller.signal.aborted) setSearchResults(res.data?.tasks || []);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setSearchError(true);
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, activeListId, storeVersion, searchNonce]);

  /* --------------------------------------------------------------- data ---- */
  const openByList = useMemo(() => {
    const map = new Map();
    let total = 0;
    for (const task of tasks || []) {
      if (task.status === 'done') continue;
      total += 1;
      if (task.listId) map.set(task.listId, (map.get(task.listId) || 0) + 1);
    }
    return { map, total };
  }, [tasks]);

  const allTags = useMemo(() => {
    const counts = new Map();
    for (const task of tasks || []) {
      for (const tag of task.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
      .slice(0, 12)
      .map(([tag]) => tag);
  }, [tasks]);

  const sourceTasks = query.trim() ? searchResults || [] : tasks || [];
  const filtered = useMemo(() => {
    const tag = activeTag.toLowerCase();
    return sourceTasks.filter((task) => {
      if (activeListId && task.listId !== activeListId) return false;
      if (tag && !(task.tags || []).some((t) => String(t).toLowerCase() === tag)) return false;
      return true;
    });
  }, [sourceTasks, activeListId, activeTag]);

  const byStatus = useMemo(() => {
    const groups = { todo: [], in_progress: [], done: [] };
    for (const task of filtered) (groups[task.status] || groups.todo).push(task);
    return groups;
  }, [filtered]);

  const activeList = (lists || []).find((l) => l.id === activeListId) || null;
  const deleteList = (lists || []).find((l) => l.id === deleteListId) || null;
  const deleteListFallback = deleteList ? (lists || []).find((l) => l.id !== deleteList.id) || null : null;
  const deleteListTaskCount = deleteList ? (tasks || []).filter((t) => t.listId === deleteList.id).length : 0;

  const openTotal = openByList.total;
  const overdueTotal = (tasks || []).filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today).length;
  const completedTotal = (tasks || []).filter((t) => t.status === 'done').length;
  const scopedDone = (tasks || []).filter((t) => t.status === 'done' && (!activeListId || t.listId === activeListId)).length;

  const awaitingSearch = Boolean(query.trim()) && searchResults === null;
  const hasQuery = Boolean(query.trim());
  const preview = useMemo(() => {
    const raw = quickTitle.trim();
    if (!raw) return null;
    return parseTaskInput(raw);
  }, [quickTitle]);

  const previewBits = [];
  if (preview) {
    const raw = quickTitle.trim();
    if (preview.title && preview.title !== raw) previewBits.push({ key: 'title', label: preview.title });
    if (preview.dueDate) previewBits.push({ key: 'due', label: preview.dueDate, icon: <CalendarDays size={10} /> });
    if (preview.priority) {
      previewBits.push({ key: 'priority', label: `${(PRIORITY[preview.priority] || PRIORITY.medium).label}优先级`, icon: <Flag size={10} /> });
    }
    for (const tag of preview.tags || []) previewBits.push({ key: `tag-${tag}`, label: `#${tag}` });
    if (preview.recurrence) {
      previewBits.push({ key: 'rec', label: `${RECURRENCE_LABEL[preview.recurrence] || preview.recurrence}重复`, icon: <Repeat size={10} /> });
    }
  }

  const listName = useCallback((id) => (lists || []).find((l) => l.id === id)?.name || '未分类', [lists]);
  const inspectorTask = inspectorId ? (tasks || []).find((t) => t.id === inspectorId) || null : null;

  /* ------------------------------------------------------------ mutations -- */
  const openTask = useCallback((id) => setInspectorId(id), []);
  const closeInspector = useCallback(() => setInspectorId(''), []);
  const handleInspectorChanged = useCallback(async () => {
    await refresh();
  }, [refresh]);

  useEffect(() => {
    if (!inspectorId || viewMode === 'calendar') return undefined;
    const timer = setTimeout(() => {
      const el = document.getElementById(`task-card-${inspectorId}`);
      if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, 120);
    return () => clearTimeout(timer);
  }, [inspectorId, viewMode]);

  async function submitQuickAdd(e) {
    e?.preventDefault?.();
    const raw = quickTitle.trim();
    if (!raw || adding) return;
    setAdding(true);
    try {
      const body = { title: raw, parse: true, status: addStatus };
      if (activeListId) body.listId = activeListId;
      const res = await api.post('/api/tasks', body);
      const created = res.data?.task;
      setQuickTitle('');
      if (created?.dueDate) {
        const d = new Date(`${created.dueDate}T00:00:00`);
        if (!Number.isNaN(d.getTime())) setCalYM({ y: d.getFullYear(), m: d.getMonth() });
      }
      const target = addStatus !== 'todo' ? `已添加到「${STATUS_LABEL[addStatus]}」列` : created?.dueDate ? `已添加任务 · 截止 ${created.dueDate}` : '已添加任务';
      await refresh();
      setAddStatus((prev) => (prev === addStatus ? 'todo' : prev));
      toast.success(target);
      composerRef.current?.focus();
    } catch (err) {
      toast.error(err?.message || '添加任务失败，请重试');
    } finally {
      setAdding(false);
    }
  }

  async function patchStatus(task, status, okMessage) {
    if (!task || task.status === status) return false;
    if (busyId) return false;
    setBusyId(task.id);
    try {
      const res = await api.put(`/api/tasks/${task.id}`, { status });
      await refresh();
      if (status === 'done') {
        toast.success(res.data?.nextOccurrence ? '已完成，下一次重复任务已自动创建' : '已完成');
      } else if (okMessage) {
        toast.success(okMessage);
      }
      return true;
    } catch (err) {
      toast.error(err?.message || '更新任务失败');
      return false;
    } finally {
      setBusyId('');
    }
  }

  function toggleDone(task) {
    if (task.status === 'done') return patchStatus(task, 'todo', '已移回待办');
    return patchStatus(task, 'done');
  }

  async function handleDrop(status, e) {
    e.preventDefault();
    const id = e.dataTransfer?.getData('text/plain') || dragTaskId;
    setDragOverStatus('');
    setDragTaskId('');
    if (!id) return;
    const task = (tasks || []).find((t) => t.id === id);
    if (!task || task.status === status) return;
    const labels = { todo: '已移回待办', in_progress: '已开始推进', done: '' };
    await patchStatus(task, status, labels[status]);
  }

  async function confirmDeleteList() {
    if (!deleteListId || listDeleting) return;
    setListDeleting(true);
    const fallback = (lists || []).find((l) => l.id !== deleteListId) || null;
    try {
      await api.del(`/api/task-lists/${deleteListId}`);
      if (activeListId === deleteListId) setActiveListId('');
      setDeleteListId('');
      await refresh();
      toast.success(fallback ? `清单已删除，任务已移动到「${fallback.name}」` : '清单已删除');
    } catch (err) {
      toast.error(err?.message || '删除清单失败');
    } finally {
      setListDeleting(false);
    }
  }

  async function confirmClearCompleted() {
    if (clearing) return;
    setClearing(true);
    try {
      const res = await api.post('/api/tasks/clear-completed', activeListId ? { listId: activeListId } : {});
      const removed = res.data?.removed || 0;
      if (inspectorId) {
        const current = (tasks || []).find((t) => t.id === inspectorId);
        if (current && current.status === 'done' && (!activeListId || current.listId === activeListId)) setInspectorId('');
      }
      setClearOpen(false);
      await refresh();
      toast.success(removed > 0 ? `已清理 ${removed} 项已完成任务` : '没有可清理的已完成任务');
    } catch (err) {
      toast.error(err?.message || '清理已完成任务失败');
    } finally {
      setClearing(false);
    }
  }

  function clearFilters() {
    setQuery('');
    setActiveTag('');
    setActiveListId('');
  }

  const clearScopeText = activeList ? `「${activeList.name}」清单` : '所有清单';
  const showEmpty = filtered.length === 0 && !awaitingSearch;
  const noTasksAtAll = (tasks || []).length === 0;

  /* -------------------------------------------------------------- render --- */
  return (
    <div className="flex h-full min-h-0 flex-col" aria-busy={loading || searchLoading}>
      <header className="relative shrink-0 border-b border-border/70">
        <div
          className="pointer-events-none absolute -top-28 right-0 h-56 w-80 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, var(--brand), transparent 70%)' }}
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-[1560px] px-3 pb-3 pt-3.5 sm:px-5 lg:px-7">
          {/* Title row */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] border border-brand/25 bg-brand/12 text-brand">
                <ListChecks size={17} />
              </span>
              <div className="min-w-0">
                <h2 className="text-balance text-[18px] font-semibold tracking-tight text-foreground sm:text-[21px]">待办事项</h2>
                <p className="hidden text-[11px] text-muted-foreground sm:block">
                  {openTotal} 项未完成{overdueTotal > 0 ? ` · ${overdueTotal} 项逾期` : ''} · {completedTotal} 项已完成
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented value={viewMode} options={VIEW_OPTIONS} onChange={setViewMode} size="sm" ariaLabel="切换待办视图" />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setClearOpen(true)}
                disabled={scopedDone === 0 || clearing}
                aria-label={`清理${clearScopeText}中已完成的任务`}
                title={scopedDone === 0 ? '没有已完成的任务' : `清理${clearScopeText}中的 ${scopedDone} 项已完成任务`}
              >
                <Trash2 size={13} />
                <span className="hidden sm:inline">
                  清理已完成{scopedDone > 0 ? ` (${scopedDone})` : ''}
                </span>
              </Button>
            </div>
          </div>

          {/* Natural-language quick add */}
          <form onSubmit={submitQuickAdd} className="mt-3">
            <div className="flex items-center gap-2 rounded-[14px] border border-border bg-card/70 px-3 py-1.5 transition-[border-color,box-shadow] focus-within:border-brand/50 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--brand)_12%,transparent)]">
              <Sparkles size={15} className="shrink-0 text-brand" aria-hidden="true" />
              <input
                ref={composerRef}
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="明天交周报 !high #工作"
                aria-label="快速添加任务（支持自然语言）"
                autoComplete="off"
                enterKeyHint="done"
                className="min-w-0 flex-1 border-0 bg-transparent py-1.5 text-[13px] text-foreground outline-none placeholder:text-muted-foreground/70 focus:outline-none focus:ring-0"
              />
              <Button type="submit" variant="primary" size="sm" disabled={!quickTitle.trim() || adding} aria-label="添加任务">
                {adding ? <Spinner size={12} /> : <Plus size={14} />}
                <span>添加</span>
              </Button>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] leading-relaxed text-muted-foreground/75">
              <span className="inline-flex min-w-0 items-start gap-1">
                <Wand2 size={11} className="mt-px shrink-0" aria-hidden="true" />
                <span className="sm:hidden">自动识别：日期 · 优先级 · #标签 · 重复</span>
                <span className="hidden sm:inline">
                  自动识别：明天 / 下周五 / 3 天后 · !high 优先级 · #标签 · 每天 / 每周 / 每月 / 工作日
                </span>
              </span>
              {activeList || addStatus !== 'todo' ? (
                <span className="inline-flex flex-wrap items-center gap-1">
                  <span>新任务添加到</span>
                  {activeList ? (
                    <span className="rounded-full bg-muted px-1.5 py-px text-[10px] text-foreground/80">{activeList.name}</span>
                  ) : null}
                  {addStatus !== 'todo' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-1.5 py-px text-[10px] text-brand">
                      「{STATUS_LABEL[addStatus]}」列
                      <button
                        type="button"
                        onClick={() => setAddStatus('todo')}
                        aria-label="取消添加到该列"
                        className="rounded-full p-px transition-colors hover:bg-brand/20"
                      >
                        <X size={9} />
                      </button>
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>

            {previewBits.length ? (
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] text-muted-foreground" aria-live="polite">
                <span className="text-muted-foreground/70">将解析为</span>
                {previewBits.map((bit) => (
                  <span
                    key={bit.key}
                    className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-border/60 bg-card/60 px-1.5 py-px text-[10px] text-foreground/80"
                  >
                    {bit.icon || null}
                    <span className="truncate">{bit.label}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </form>

          {/* Search + tag filters */}
          <div className="mt-2.5 flex flex-col gap-2 lg:flex-row lg:items-start">
            <div className="relative min-w-0 flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索任务，支持 tag:工作 priority:high title:周报 …"
                aria-label="搜索任务"
                autoComplete="off"
                className="h-9 w-full rounded-[11px] border border-border bg-card/60 pl-8 pr-9 text-[12.5px] text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus:border-brand/50 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--brand)_12%,transparent)]"
              />
              {searchLoading ? (
                <Spinner size={13} className="absolute right-3 top-1/2 -translate-y-1/2" />
              ) : query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                  className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-1.5 lg:flex-1 lg:justify-end">
              {allTags.map((tag, index) => (
                <ToggleChip
                  key={tag}
                  active={activeTag === tag}
                  onClick={() => setActiveTag(activeTag === tag ? '' : tag)}
                  className={index >= 5 ? 'hidden sm:inline-flex' : ''}
                >
                  #{tag}
                </ToggleChip>
              ))}
              {activeTag && !allTags.includes(activeTag) ? (
                <ToggleChip active onClick={() => setActiveTag('')}>
                  #{activeTag}
                </ToggleChip>
              ) : null}
              {hasQuery || activeTag || activeListId ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X size={11} />
                  清除筛选
                </button>
              ) : null}
            </div>
          </div>

          {searchError ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-warning/30 bg-warning/10 px-3 py-2 text-[11.5px] text-warning">
              <span>搜索暂时不可用，请稍后再试。</span>
              <button
                type="button"
                onClick={() => setSearchNonce((n) => n + 1)}
                className="inline-flex items-center gap-1 rounded-full border border-warning/30 px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-warning/15"
              >
                重试
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {/* Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Lists rail (lg+) */}
        <aside className="hidden w-[216px] shrink-0 flex-col border-r border-border/60 lg:flex">
          <div className="flex items-center justify-between px-3 pb-1 pt-3">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/80">任务清单</span>
            <span className="text-[10px] tabular-nums text-muted-foreground/60">{(lists || []).length}</span>
          </div>
          <div className="orbit-scroll min-h-0 flex-1 px-2 pb-2">
            <ListsPanel
              lists={lists}
              tasks={tasks}
              activeListId={activeListId}
              onSelect={setActiveListId}
              onDelete={(list) => setDeleteListId(list.id)}
              refresh={refresh}
              toast={toast}
            />
          </div>
          <div className="border-t border-border/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-muted-foreground/70">
            <span className="inline-flex items-start gap-1.5">
              <GripVertical size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
              拖动任务卡片到其他列即可更改状态
            </span>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Mobile list chips */}
          <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border/50 px-3 py-2 lg:hidden">
            <button
              type="button"
              onClick={() => setActiveListId('')}
              aria-pressed={!activeListId}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                !activeListId
                  ? 'border-brand/35 bg-brand/12 text-brand'
                  : 'border-border/70 bg-card/50 text-muted-foreground hover:text-foreground',
              )}
            >
              <Inbox size={12} />
              全部
              <span className="tabular-nums opacity-70">{openTotal}</span>
            </button>
            {(lists || []).map((list) => (
              <button
                key={list.id}
                type="button"
                onClick={() => setActiveListId(list.id)}
                aria-pressed={activeListId === list.id}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                  activeListId === list.id
                    ? 'border-brand/35 bg-brand/12 text-brand'
                    : 'border-border/70 bg-card/50 text-muted-foreground hover:text-foreground',
                )}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: listColor(list.color) }} aria-hidden="true" />
                {list.name}
                <span className="tabular-nums opacity-70">{openByList.map.get(list.id) || 0}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setListModalOpen(true)}
              aria-label="管理清单"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-card/50 px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <Settings2 size={12} />
              管理
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden px-3 pb-3 pt-2 sm:px-5 sm:pb-4 lg:px-6">
            <div className="mx-auto flex h-full min-h-0 w-full max-w-[1560px] flex-col">
              {awaitingSearch ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
                    <Spinner size={15} />
                    正在搜索…
                  </div>
                </div>
              ) : showEmpty ? (
                <div className="orbit-scroll min-h-0 flex-1">
                  <div className="orbit-panel mx-auto mt-4 w-full max-w-lg">
                    <EmptyState
                      icon={noTasksAtAll ? <ListTodo size={20} /> : <SearchX size={20} />}
                      title={noTasksAtAll ? '还没有任务' : '没有找到匹配的任务'}
                      description={
                        noTasksAtAll
                          ? '在上方输入「明天交周报 !high #工作」，日期、优先级、标签和重复规则会自动识别。'
                          : '换一个关键词，或调整标签与清单筛选后再试。'
                      }
                      action={
                        noTasksAtAll ? (
                          <Button variant="primary" size="sm" onClick={() => composerRef.current?.focus()}>
                            <Plus size={13} />
                            写下第一件事
                          </Button>
                        ) : (
                          <Button variant="outline" size="sm" onClick={clearFilters}>
                            <X size={13} />
                            清除全部筛选
                          </Button>
                        )
                      }
                    />
                  </div>
                </div>
              ) : (
                <div
                  className={cn(
                    'flex min-h-0 flex-1 flex-col transition-opacity duration-150',
                    searchLoading && 'opacity-60',
                  )}
                >
                  {viewMode === 'board' ? (
                    <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-1 xl:grid xl:grid-cols-3 xl:gap-4 xl:overflow-visible">
                      {STATUS_COLUMNS.map((col) => {
                        const columnTasks = byStatus[col.status] || [];
                        const isOver = dragOverStatus === col.status;
                        return (
                          <section
                            key={col.status}
                            aria-label={`${col.label}列`}
                            className="flex h-full min-h-0 w-[min(82vw,320px)] shrink-0 flex-col xl:w-auto xl:min-w-0"
                          >
                            <header className="mb-2 flex items-center justify-between gap-2 px-1">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className={cn('h-2 w-2 shrink-0 rounded-full', col.dot)} aria-hidden="true" />
                                <h3 className="truncate text-[12.5px] font-semibold tracking-tight text-foreground">{col.label}</h3>
                                <span className="shrink-0 rounded-full border border-border/70 bg-card/60 px-1.5 py-px text-[10px] font-medium tabular-nums text-muted-foreground">
                                  {columnTasks.length}
                                </span>
                              </div>
                              <IconButton
                                size="icon-sm"
                                variant={addStatus === col.status ? 'subtle' : 'ghost'}
                                aria-label={`在「${col.label}」列添加任务`}
                                title={`添加到「${col.label}」`}
                                onClick={() => {
                                  setAddStatus(col.status);
                                  composerRef.current?.focus();
                                }}
                              >
                                <Plus size={13} />
                              </IconButton>
                            </header>
                            <div
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (!dragTaskId) return;
                                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                                if (dragOverStatus !== col.status) setDragOverStatus(col.status);
                              }}
                              onDrop={(e) => handleDrop(col.status, e)}
                              className={cn(
                                'orbit-scroll flex min-h-0 flex-1 flex-col gap-2 rounded-[18px] border p-2 transition-colors',
                                isOver ? 'border-brand/50 bg-brand/[0.06]' : 'border-border/60 bg-card/25',
                              )}
                            >
                              {columnTasks.map((task) => (
                                <TaskCard
                                  key={task.id}
                                  task={task}
                                  listName={listName(task.listId)}
                                  today={today}
                                  highlighted={inspectorId === task.id}
                                  busy={busyId === task.id}
                                  dragging={dragTaskId === task.id}
                                  onOpen={openTask}
                                  onToggleDone={toggleDone}
                                  onDragStart={(id) => setDragTaskId(id)}
                                  onDragEnd={() => {
                                    setDragTaskId('');
                                    setDragOverStatus('');
                                  }}
                                />
                              ))}
                              {columnTasks.length === 0 ? (
                                <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-3 py-8 text-center">
                                  <span
                                    className={cn(
                                      'flex h-9 w-9 items-center justify-center rounded-2xl border border-border/70 bg-card/60',
                                      isOver ? 'text-brand' : 'text-muted-foreground/60',
                                    )}
                                    aria-hidden="true"
                                  >
                                    {col.icon}
                                  </span>
                                  <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                                    {isOver
                                      ? '松开以移动到这里'
                                      : hasQuery || activeTag || activeListId
                                        ? '没有匹配的任务'
                                        : col.status === 'done'
                                          ? '完成的任务会归档在这里'
                                          : '把任务拖到这里，或点击右上角 + 添加'}
                                  </p>
                                </div>
                              ) : null}
                            </div>
                          </section>
                        );
                      })}
                    </div>
                  ) : viewMode === 'list' ? (
                    <div className="orbit-scroll min-h-0 flex-1 pr-0.5">
                      <div className="orbit-panel overflow-hidden">
                        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5 text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground/80 sm:px-4">
                          <span>
                            {filtered.length} 项任务{activeList ? ` · ${activeList.name}` : ''}
                          </span>
                          <span className="hidden normal-case tracking-normal sm:inline">点击任务查看详情 · 勾选即完成</span>
                        </div>
                        <ul className="divide-y divide-border/50">
                          {filtered.map((task) => (
                            <TaskRow
                              key={task.id}
                              task={task}
                              listName={listName(task.listId)}
                              today={today}
                              highlighted={inspectorId === task.id}
                              busy={busyId === task.id}
                              onOpen={openTask}
                              onToggleDone={toggleDone}
                            />
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    <div className="orbit-scroll min-h-0 flex-1 pr-0.5">
                      <CalendarBoard
                        ym={calYM}
                        onChangeMonth={setCalYM}
                        onGoToday={() => {
                          const d = new Date();
                          setCalYM({ y: d.getFullYear(), m: d.getMonth() });
                          setSelectedDay(today);
                        }}
                        selectedDay={selectedDay}
                        onSelectDay={setSelectedDay}
                        tasks={filtered}
                        today={today}
                        onOpenTask={openTask}
                        highlightedId={inspectorId}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile list manager */}
      <Modal
        open={listModalOpen}
        onClose={() => setListModalOpen(false)}
        title="管理清单"
        description="新建、重命名或删除任务清单"
        size="sm"
      >
        <ListsPanel
          lists={lists}
          tasks={tasks}
          activeListId={activeListId}
          onSelect={(id) => {
            setActiveListId(id);
            setListModalOpen(false);
          }}
          onDelete={(list) => setDeleteListId(list.id)}
          refresh={refresh}
          toast={toast}
        />
      </Modal>

      <TaskInspector
        task={inspectorTask}
        taskId={inspectorId}
        open={Boolean(inspectorId)}
        onClose={closeInspector}
        onChanged={handleInspectorChanged}
      />

      <ConfirmDialog
        open={Boolean(deleteList)}
        onClose={() => {
          if (!listDeleting) setDeleteListId('');
        }}
        onConfirm={confirmDeleteList}
        title={`删除清单「${deleteList?.name || ''}」`}
        description={
          deleteList
            ? deleteListTaskCount > 0
              ? `「${deleteList.name}」中的 ${deleteListTaskCount} 项任务会${
                  deleteListFallback ? `移动到「${deleteListFallback.name}」` : '变为未归类'
                }，清单本身将被永久删除。`
              : '这个清单里没有任务，删除后不可恢复。'
            : ''
        }
        confirmLabel="删除清单"
        cancelLabel="取消"
        danger
        busy={listDeleting}
      />

      <ConfirmDialog
        open={clearOpen}
        onClose={() => {
          if (!clearing) setClearOpen(false);
        }}
        onConfirm={confirmClearCompleted}
        title="清理已完成任务"
        description={`将永久删除${clearScopeText}中的 ${activeList ? scopedDone : completedTotal} 项已完成任务，此操作不可恢复。`}
        confirmLabel="清理"
        cancelLabel="取消"
        danger
        busy={clearing}
      />
    </div>
  );
}

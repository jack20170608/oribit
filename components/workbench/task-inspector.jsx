'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Trash2,
  FileText,
  Bookmark as BookmarkIcon,
  Repeat,
  CalendarDays,
  Plus,
  Check,
  Search,
  ListChecks,
  Link2,
  Clock,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import {
  Button,
  ConfirmDialog,
  Drawer,
  EmptyState,
  Field,
  Input,
  Segmented,
  Select,
  Spinner,
  Textarea,
} from '@/components/ui/index.js';
import { api, relativeTime, todayLocal } from '@/lib/api.js';
import { nextRecurrenceDate } from '@/lib/task-parser.js';
import { cn } from '@/lib/utils.js';

const STATUS_LABEL = { todo: '待办', in_progress: '进行中', done: '已完成' };

const STATUS_OPTIONS = [
  { value: 'todo', label: '待办' },
  { value: 'in_progress', label: '进行中' },
  { value: 'done', label: '已完成' },
];

const PRIORITY_OPTIONS = [
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
];

const RECURRENCE_OPTIONS = [
  { value: 'none', label: '不重复' },
  { value: 'daily', label: '每天' },
  { value: 'weekly', label: '每周' },
  { value: 'monthly', label: '每月' },
  { value: 'weekdays', label: '工作日（周一至周五）' },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function offsetDayKey(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function parseTagsText(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || '').split(/[,，]/)) {
    const tag = raw.trim().replace(/^#/, '').slice(0, 40);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/* -------------------------------------------------------------------------- */
/*  Searchable checkbox list for linked notes / bookmarks                     */
/* -------------------------------------------------------------------------- */

function LinkList({ heading, icon, items, selectedIds, onToggle, emptyText, placeholder }) {
  const [query, setQuery] = useState('');
  const selected = new Set(selectedIds || []);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const base = items || [];
    if (!needle) return base;
    return base.filter((item) => `${item.title || ''} ${item.url || ''}`.toLowerCase().includes(needle));
  }, [items, query]);
  const visible = filtered.slice(0, 40);

  return (
    <div className="rounded-[14px] border border-border/70 bg-card/40 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium text-foreground/90">
          <span className="flex shrink-0 items-center text-brand" aria-hidden="true">
            {icon}
          </span>
          <span className="truncate">{heading}</span>
        </span>
        <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] tabular-nums text-muted-foreground">
          已选 {selected.size}
        </span>
      </div>

      {(items || []).length > 6 ? (
        <div className="relative mb-2">
          <Search
            size={12}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label={`搜索${heading}`}
            className="h-8 w-full rounded-[9px] border border-border/70 bg-background/40 pl-7 pr-2 text-[11.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-brand/50 focus:ring-2 focus:ring-brand/10"
          />
        </div>
      ) : null}

      {(items || []).length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-border/70 px-3 py-4 text-center text-[11px] leading-relaxed text-muted-foreground">
          {emptyText}
        </p>
      ) : filtered.length === 0 ? (
        <p className="py-3 text-center text-[11px] text-muted-foreground">没有找到匹配项</p>
      ) : (
        <div className="orbit-scroll max-h-[168px] space-y-0.5 pr-1">
          {visible.map((item) => {
            const checked = selected.has(item.id);
            return (
              <label
                key={item.id}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-[8px] px-2 py-1.5 text-[12px] transition-colors hover:bg-muted/60',
                  checked ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(item.id)}
                  className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--brand)]"
                />
                <span
                  className={cn('flex shrink-0 items-center', checked ? 'text-brand' : 'text-muted-foreground/70')}
                  aria-hidden="true"
                >
                  {icon}
                </span>
                <span className="min-w-0 flex-1 truncate" title={item.title}>
                  {item.title || '未命名'}
                </span>
                {item.url ? (
                  <span className="hidden max-w-[110px] shrink-0 truncate text-[10px] text-muted-foreground/60 sm:block">
                    {hostOf(item.url)}
                  </span>
                ) : null}
              </label>
            );
          })}
          {filtered.length > visible.length ? (
            <p className="px-2 pt-1 text-[10.5px] leading-relaxed text-muted-foreground/70">
              还有 {filtered.length - visible.length} 项，输入关键词继续搜索
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Task inspector                                                            */
/* -------------------------------------------------------------------------- */

export default function TaskInspector({ task, taskId, open, onClose, onChanged }) {
  const { tasks, lists, notes, bookmarks, refresh, toast, themeFamily } = useWorkbench();

  const targetId = task?.id || taskId || '';

  const contextTask = useMemo(
    () => (targetId ? (tasks || []).find((t) => t.id === targetId) || null : null),
    [tasks, targetId],
  );

  /* ------------------------------------------------------------ state ---- */
  const [override, setOverride] = useState(null);
  const [optimistic, setOptimistic] = useState(null);
  const [saving, setSaving] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const [formState, setFormState] = useState({ forId: '', title: '', notes: '', tagsText: '' });
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const focusedRef = useRef('');
  const liveRef = useRef(null);
  const latestMapRef = useRef(new Map());
  const queueRef = useRef(Promise.resolve());
  const pendingRef = useRef(0);
  const currentTargetRef = useRef(targetId);
  const onChangedRef = useRef(onChanged);
  const subtaskInputRef = useRef(null);

  /* ---------------------------------------------------------- derived ---- */
  const overrideTask = override && override.id === targetId ? override : null;
  const baseLive =
    overrideTask &&
    (!contextTask || (Date.parse(overrideTask.updatedAt) || 0) >= (Date.parse(contextTask.updatedAt) || 0))
      ? overrideTask
      : contextTask;
  const optimisticPatch = optimistic && optimistic.id === targetId ? optimistic.patch : null;
  const live = baseLive ? (optimisticPatch ? { ...baseLive, ...optimisticPatch } : baseLive) : null;

  const blankForm = {
    forId: targetId,
    title: live?.title || '',
    notes: live?.notes || '',
    tagsText: (live?.tags || []).join(', '),
  };
  const form = formState.forId === targetId ? formState : blankForm;

  function setField(key, value) {
    setFormState((prev) => {
      const base =
        prev.forId === targetId
          ? prev
          : { forId: targetId, title: live?.title || '', notes: live?.notes || '', tagsText: (live?.tags || []).join(', ') };
      return { ...base, [key]: value };
    });
  }

  /* ------------------------------------------------------------- effects -- */
  useEffect(() => {
    onChangedRef.current = onChanged;
  }, [onChanged]);

  useEffect(() => {
    currentTargetRef.current = targetId;
  }, [targetId]);

  // Switching tasks: drop any optimistic overlay and stale save indicator.
  useEffect(() => {
    setOverride(null);
    setOptimistic(null);
    setHasSaved(false);
    setSubtaskDraft('');
    setConfirmDelete(false);
    focusedRef.current = '';
  }, [targetId]);

  useEffect(() => {
    if (open) return;
    setConfirmDelete(false);
    focusedRef.current = '';
  }, [open]);

  // Keep the latest known copy of every task for computing relative patches.
  useEffect(() => {
    liveRef.current = live || null;
    if (live) latestMapRef.current.set(live.id, live);
  }, [live]);

  // Server data changed: refresh text drafts unless the user is currently typing in them.
  useEffect(() => {
    if (!live) return;
    const focused = focusedRef.current;
    setFormState((prev) => {
      const base = prev.forId === live.id ? prev : { forId: live.id, title: '', notes: '', tagsText: '' };
      return {
        forId: live.id,
        title: focused === 'title' ? base.title : live.title || '',
        notes: focused === 'notes' ? base.notes : live.notes || '',
        tagsText: focused === 'tags' ? base.tagsText : (live.tags || []).join(', '),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.id, live?.updatedAt]);

  /* ------------------------------------------------------------ mutations - */
  const enqueue = useCallback(
    (patch) => {
      if (!targetId) return;
      const requestTarget = targetId;
      const isFunction = typeof patch === 'function';
      if (!isFunction && patch && Object.keys(patch).length > 0) {
        // Optimistic display for simple field edits (status, due date, priority…).
        setOptimistic((prev) => ({
          id: requestTarget,
          patch: { ...(prev && prev.id === requestTarget ? prev.patch : {}), ...patch },
        }));
      }
      pendingRef.current += 1;
      setSaving(true);
      queueRef.current = queueRef.current.then(async () => {
        let ok = false;
        try {
          const latest =
            latestMapRef.current.get(requestTarget) ||
            (requestTarget === currentTargetRef.current ? liveRef.current : null);
          const payload = isFunction ? patch(latest) : patch;
          if (!payload || Object.keys(payload).length === 0) return;
          const res = await api.put(`/api/tasks/${requestTarget}`, payload);
          const data = res.data || {};
          if (data.task) {
            latestMapRef.current.set(requestTarget, data.task);
            if (currentTargetRef.current === requestTarget) setOverride(data.task);
          }
          if (currentTargetRef.current === requestTarget) setHasSaved(true);
          ok = true;
          if (data.nextOccurrence) {
            toast.success(
              data.nextOccurrence.dueDate
                ? `下一次重复任务已自动创建（截止 ${data.nextOccurrence.dueDate}）`
                : '下一次重复任务已自动创建',
            );
          }
        } catch (err) {
          toast.error(err?.message || '保存失败，请稍后重试');
        } finally {
          pendingRef.current = Math.max(0, pendingRef.current - 1);
          if (pendingRef.current === 0) {
            setSaving(false);
            setOptimistic(null);
          }
        }
        if (ok) {
          try {
            if (onChangedRef.current) await onChangedRef.current();
            else await refresh();
          } catch {
            /* refresh reports its own failures */
          }
        }
      });
    },
    [targetId, refresh, toast],
  );

  function flushTextDrafts() {
    if (!live) return;
    const nextTitle = form.title.trim();
    if (nextTitle && nextTitle !== (live.title || '')) enqueue({ title: nextTitle });
    if (form.notes !== (live.notes || '')) enqueue({ notes: form.notes });
    const nextTags = parseTagsText(form.tagsText);
    const prevTags = live.tags || [];
    if (nextTags.length !== prevTags.length || nextTags.some((t, i) => t !== prevTags[i])) enqueue({ tags: nextTags });
  }

  function handleClose() {
    flushTextDrafts();
    focusedRef.current = '';
    onClose?.();
  }

  // Esc / overlay click while the delete confirmation is open should only dismiss the dialog.
  function handleDrawerClose() {
    if (confirmDelete) {
      if (!deleting) setConfirmDelete(false);
      return;
    }
    handleClose();
  }

  function commitTitle() {
    focusedRef.current = '';
    if (!live) return;
    const next = form.title.trim();
    if (!next) {
      setField('title', live.title || '');
      return;
    }
    if (next === (live.title || '')) {
      if (form.title !== next) setField('title', next);
      return;
    }
    enqueue({ title: next });
  }

  function commitNotes() {
    focusedRef.current = '';
    if (!live) return;
    if (form.notes !== (live.notes || '')) enqueue({ notes: form.notes });
  }

  function commitTags() {
    focusedRef.current = '';
    if (!live) return;
    const next = parseTagsText(form.tagsText);
    const prev = live.tags || [];
    const same = next.length === prev.length && next.every((tag, index) => tag === prev[index]);
    if (same) {
      const joined = prev.join(', ');
      if (form.tagsText !== joined) setField('tagsText', joined);
      return;
    }
    enqueue({ tags: next });
  }

  function changeStatus(next) {
    if (!live || next === live.status) return;
    enqueue({ status: next });
  }

  function changePriority(next) {
    if (!live || next === live.priority) return;
    enqueue({ priority: next });
  }

  function changeList(next) {
    if (!live || next === (live.listId || '')) return;
    enqueue({ listId: next });
  }

  function changeRecurrence(next) {
    if (!live || next === (live.recurrence || 'none')) return;
    enqueue({ recurrence: next });
  }

  function removeTag(tag) {
    enqueue((latest) => {
      if (!latest) return null;
      const tags = latest.tags || [];
      if (!tags.includes(tag)) return null;
      return { tags: tags.filter((t) => t !== tag) };
    });
  }

  function addSubtask(e) {
    e?.preventDefault?.();
    const title = subtaskDraft.trim();
    if (!title) return;
    const id = makeId();
    enqueue((latest) => ({ subtasks: [...(latest?.subtasks || []), { id, title, done: false }] }));
    setSubtaskDraft('');
    subtaskInputRef.current?.focus();
  }

  function toggleSubtask(subId) {
    enqueue((latest) => {
      if (!latest) return null;
      return {
        subtasks: (latest.subtasks || []).map((s) => (s.id === subId ? { ...s, done: !s.done } : s)),
      };
    });
  }

  function removeSubtask(subId) {
    enqueue((latest) => {
      if (!latest) return null;
      return { subtasks: (latest.subtasks || []).filter((s) => s.id !== subId) };
    });
  }

  function toggleNoteLink(noteId) {
    enqueue((latest) => {
      if (!latest) return null;
      const current = latest.linkedNoteIds || [];
      return {
        linkedNoteIds: current.includes(noteId) ? current.filter((id) => id !== noteId) : [...current, noteId],
      };
    });
  }

  function toggleBookmarkLink(bookmarkId) {
    enqueue((latest) => {
      if (!latest) return null;
      const current = latest.linkedBookmarkIds || [];
      return {
        linkedBookmarkIds: current.includes(bookmarkId)
          ? current.filter((id) => id !== bookmarkId)
          : [...current, bookmarkId],
      };
    });
  }

  async function handleDelete() {
    if (!targetId || deleting) return;
    setDeleting(true);
    try {
      await api.del(`/api/tasks/${targetId}`);
      setConfirmDelete(false);
      toast.success('任务已删除');
      try {
        if (onChangedRef.current) await onChangedRef.current();
        else await refresh();
      } catch {
        /* refresh reports its own failures */
      }
      onClose?.();
    } catch (err) {
      toast.error(err?.message || '删除任务失败，请稍后重试');
    } finally {
      setDeleting(false);
    }
  }

  /* --------------------------------------------------------------- data --- */
  const noteItems = useMemo(
    () =>
      (notes || [])
        .filter((n) => !n.trashedAt && !n.folderIndex)
        .slice()
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)),
    [notes],
  );

  const bookmarkItems = useMemo(
    () =>
      (bookmarks || [])
        .slice()
        .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)),
    [bookmarks],
  );

  const listOptions = lists || [];
  const listValue = live ? (listOptions.some((l) => l.id === live.listId) ? live.listId : '') : '';
  const currentListName = live ? listOptions.find((l) => l.id === live.listId)?.name || '未分类' : '';
  const subtasks = live?.subtasks || [];
  const subTotal = subtasks.length;
  const subDone = subtasks.filter((s) => s.done).length;
  const subPct = subTotal ? Math.round((subDone / subTotal) * 100) : 0;

  return (
    <>
      <Drawer
        open={open}
        onClose={handleDrawerClose}
        title="任务详情"
        description={live ? `${STATUS_LABEL[live.status] || '待办'} · ${currentListName}` : undefined}
        width={560}
        headerExtra={
          live ? (
            <span
              className="mr-1 inline-flex items-center gap-1.5 whitespace-nowrap text-[10.5px] text-muted-foreground"
              aria-live="polite"
            >
              {saving ? (
                <>
                  <Spinner size={11} />
                  保存中…
                </>
              ) : hasSaved ? (
                <>
                  <Check size={11} className="text-success" />
                  已保存
                </>
              ) : null}
            </span>
          ) : null
        }
        footer={
          live ? (
            <div className="flex w-full items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-destructive/12 hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={13} />
                删除任务
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={handleClose}>
                关闭
              </Button>
            </div>
          ) : null
        }
      >
        {!live ? (
          <EmptyState
            icon={<ListChecks size={18} />}
            title="任务已不存在"
            description="它可能已被删除或清理。关闭面板后，列表会显示最新状态。"
            action={
              <Button variant="secondary" size="sm" onClick={handleClose}>
                关闭
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            <Field label="标题" htmlFor="insp-task-title">
              <Input
                id="insp-task-title"
                value={form.title}
                onChange={(e) => setField('title', e.target.value)}
                onFocus={() => {
                  focusedRef.current = 'title';
                }}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                placeholder="任务标题"
                maxLength={200}
                autoComplete="off"
              />
            </Field>

            <Field label="备注" htmlFor="insp-task-notes" hint="失焦自动保存 · ⌘/Ctrl + Enter">
              <Textarea
                id="insp-task-notes"
                rows={4}
                value={form.notes}
                onChange={(e) => setField('notes', e.target.value)}
                onFocus={() => {
                  focusedRef.current = 'notes';
                }}
                onBlur={commitNotes}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                placeholder="补充背景、验收标准或下一步…"
              />
            </Field>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-muted-foreground">状态</span>
                {live.status === 'done' && live.completedAt ? (
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-success/90">
                    <Clock size={10} />
                    完成于 {relativeTime(live.completedAt)}
                  </span>
                ) : null}
              </div>
              <Segmented value={live.status} options={STATUS_OPTIONS} onChange={changeStatus} ariaLabel="任务状态" />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <div className="mb-1.5 text-[11.5px] font-medium text-muted-foreground">优先级</div>
                <Segmented value={live.priority} options={PRIORITY_OPTIONS} onChange={changePriority} ariaLabel="任务优先级" />
              </div>
              <Field label="清单" htmlFor="insp-task-list" className="min-w-0">
                <Select
                  id="insp-task-list"
                  value={listValue}
                  onChange={(e) => changeList(e.target.value)}
                  disabled={!listOptions.length}
                >
                  {listOptions.length ? (
                    listOptions.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.name}
                      </option>
                    ))
                  ) : (
                    <option value="">暂无清单</option>
                  )}
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="截止日期" htmlFor="insp-task-due" hint={live.dueDate ? undefined : '未设置'} className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  <div className="w-[148px] max-w-full">
                    <Input
                      id="insp-task-due"
                      type="date"
                      value={live.dueDate || ''}
                      onChange={(e) => {
                        if ((e.target.value || '') !== (live.dueDate || '')) enqueue({ dueDate: e.target.value || '' });
                      }}
                      style={{ colorScheme: themeFamily === 'light' ? 'light' : 'dark' }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => enqueue({ dueDate: todayLocal() })}
                      disabled={live.dueDate === todayLocal()}
                    >
                      今天
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => enqueue({ dueDate: offsetDayKey(1) })}
                      disabled={live.dueDate === offsetDayKey(1)}
                    >
                      明天
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => enqueue({ dueDate: '' })}
                      disabled={!live.dueDate}
                    >
                      清除
                    </Button>
                  </div>
                </div>
              </Field>

              <Field label="重复" htmlFor="insp-task-recurrence" className="min-w-0">
                <Select
                  id="insp-task-recurrence"
                  value={live.recurrence || 'none'}
                  onChange={(e) => changeRecurrence(e.target.value)}
                >
                  {RECURRENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {live.recurrence && live.recurrence !== 'none' ? (
              <div className="-mt-1 flex items-start gap-1.5 rounded-[10px] border border-border/60 bg-card/40 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
                <Repeat size={11} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                <span>
                  标记完成时会自动生成下一次任务，预计截止日期 {nextRecurrenceDate(live.dueDate, live.recurrence)}。
                </span>
              </div>
            ) : null}

            <Field label="标签" htmlFor="insp-task-tags" hint="用逗号分隔，失焦自动保存">
              <Input
                id="insp-task-tags"
                value={form.tagsText}
                onChange={(e) => setField('tagsText', e.target.value)}
                onFocus={() => {
                  focusedRef.current = 'tags';
                }}
                onBlur={commitTags}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                placeholder="工作, 周报"
                autoComplete="off"
              />
              {live.tags?.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {live.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => removeTag(tag)}
                      aria-label={`移除标签 ${tag}`}
                      title="移除标签"
                      className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground transition-colors hover:bg-destructive/12 hover:text-destructive"
                    >
                      <span className="truncate">#{tag}</span>
                      <X size={10} />
                    </button>
                  ))}
                </div>
              ) : null}
            </Field>

            <section aria-label="子任务">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[11.5px] font-medium text-muted-foreground">
                <span>子任务</span>
                <span className="text-[10.5px] font-normal tabular-nums">
                  {subDone} / {subTotal}
                </span>
              </div>
              {subTotal > 0 ? (
                <>
                  <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-foreground/10">
                    <div
                      className={cn('h-full rounded-full transition-[width] duration-300', subPct === 100 ? 'bg-success' : 'bg-brand')}
                      style={{ width: `${subPct}%` }}
                    />
                  </div>
                  <ul className="mb-2 space-y-1">
                    {subtasks.map((sub) => (
                      <li
                        key={sub.id}
                        className="group flex items-center gap-2 rounded-[9px] border border-transparent px-1.5 py-1 transition-colors hover:border-border/60 hover:bg-card/40"
                      >
                        <button
                          type="button"
                          onClick={() => toggleSubtask(sub.id)}
                          aria-label={sub.done ? `将子任务「${sub.title}」标记为未完成` : `完成子任务「${sub.title}」`}
                          aria-pressed={sub.done}
                          className={cn(
                            'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
                            sub.done
                              ? 'border-success/60 bg-success/15 text-success'
                              : 'border-border text-transparent hover:border-brand/60 hover:text-brand',
                          )}
                        >
                          <Check size={10} strokeWidth={3} />
                        </button>
                        <span
                          className={cn(
                            'min-w-0 flex-1 break-words text-[12px] leading-snug',
                            sub.done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'text-foreground/90',
                          )}
                        >
                          {sub.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSubtask(sub.id)}
                          aria-label={`删除子任务 ${sub.title}`}
                          title="删除子任务"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground/50 opacity-100 transition-colors hover:bg-destructive/12 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                        >
                          <X size={12} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground/70">
                  还没有子任务，把它拆成可勾选的小步骤。
                </p>
              )}
              <form onSubmit={addSubtask} className="flex items-center gap-1.5">
                <Input
                  ref={subtaskInputRef}
                  value={subtaskDraft}
                  onChange={(e) => setSubtaskDraft(e.target.value)}
                  placeholder="添加子任务，按 Enter 保存"
                  aria-label="添加子任务"
                  maxLength={120}
                  className="min-w-0 flex-1 text-[12px]"
                />
                <Button
                  type="submit"
                  variant="subtle"
                  size="sm"
                  disabled={!subtaskDraft.trim()}
                  aria-label="添加子任务"
                  title="添加子任务"
                >
                  <Plus size={13} />
                </Button>
              </form>
            </section>

            <section aria-label="双向关联" className="space-y-3">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground">
                <Link2 size={12} aria-hidden="true" />
                双向关联
                <span className="ml-1 text-[10.5px] font-normal text-muted-foreground/60">
                  笔记与书签会同步显示此任务
                </span>
              </div>
              <LinkList
                key={`notes-${targetId}`}
                heading="关联笔记"
                icon={<FileText size={12} />}
                items={noteItems}
                selectedIds={live.linkedNoteIds || []}
                onToggle={toggleNoteLink}
                emptyText="知识库里还没有可关联的笔记。"
                placeholder="搜索笔记标题…"
              />
              <LinkList
                key={`bookmarks-${targetId}`}
                heading="关联书签"
                icon={<BookmarkIcon size={12} />}
                items={bookmarkItems}
                selectedIds={live.linkedBookmarkIds || []}
                onToggle={toggleBookmarkLink}
                emptyText="还没有可关联的书签。"
                placeholder="搜索书签标题或网址…"
              />
            </section>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 pt-3 text-[10.5px] text-muted-foreground/70">
              <span className="inline-flex items-center gap-1">
                <CalendarDays size={10} />
                创建于 {relativeTime(live.createdAt)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock size={10} />
                更新于 {relativeTime(live.updatedAt)}
              </span>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmDelete && open}
        onClose={() => {
          if (!deleting) setConfirmDelete(false);
        }}
        onConfirm={handleDelete}
        title="删除任务"
        description={`将永久删除任务「${live?.title || ''}」，关联的笔记和书签会保留。`}
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        busy={deleting}
      />
    </>
  );
}

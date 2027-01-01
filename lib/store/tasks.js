import { readDataSync, updateDomain, newId } from './core.js';
import { HttpError } from '../errors.js';
import { parseTaskInput, nextRecurrenceDate } from '../task-parser.js';
import { parseQuery, searchTasks } from '../search-engine.js';
import { normalizeTags, updateLinkedDomains } from './notes.js';

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
const STATUS_ORDER = { in_progress: 0, todo: 1, done: 2 };
const RECURRENCES = ['none', 'daily', 'weekly', 'monthly', 'weekdays'];

function ensureStringArray(v) {
  return Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];
}

function normalizeSubtasks(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((s) => {
      if (!s) return null;
      if (typeof s === 'string') {
        const title = s.trim();
        return title ? { id: newId(), title, done: false } : null;
      }
      const title = String(s.title ?? '').trim();
      if (!title) return null;
      return { id: s.id || newId(), title, done: s.done === true };
    })
    .filter(Boolean);
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildTask(d, input = {}) {
  const parsed = input.parse === false ? { title: String(input.title ?? '').trim() } : parseTaskInput(String(input.title ?? ''));
  const now = new Date().toISOString();
  const listId =
    input.listId && d.tasks.lists.some((l) => l.id === input.listId)
      ? input.listId
      : d.tasks.lists[0]?.id || null;
  const priority = ['high', 'medium', 'low'].includes(input.priority) ? input.priority : parsed.priority || 'medium';
  const recurrence = RECURRENCES.includes(input.recurrence)
    ? input.recurrence
    : RECURRENCES.includes(parsed.recurrence)
      ? parsed.recurrence
      : 'none';
  const task = {
    id: newId(),
    listId,
    title: String(parsed.title || input.title || '').trim() || '未命名任务',
    notes: String(input.notes ?? '').trim(),
    status: ['todo', 'in_progress', 'done'].includes(input.status) ? input.status : 'todo',
    priority,
    dueDate: input.dueDate ?? parsed.dueDate ?? '',
    recurrence,
    tags: normalizeTags([...(parsed.tags || []), ...(input.tags || [])]),
    subtasks: normalizeSubtasks(input.subtasks),
    linkedNoteIds: ensureStringArray(input.linkedNoteIds),
    linkedBookmarkIds: ensureStringArray(input.linkedBookmarkIds),
    completedAt: null,
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
  };
  if (task.status === 'done') task.completedAt = now;
  return task;
}

export function listTasks(opts = {}) {
  const { q = '', listId = '', status = '', tag = '', includeDone = true } = opts;
  const data = readDataSync();
  let tasks;
  const query = String(q || '').trim();
  if (query) {
    tasks = searchTasks(parseQuery(query), data).map((r) => r.item);
  } else {
    tasks = [...data.tasks.tasks];
  }
  if (listId) tasks = tasks.filter((t) => t.listId === listId);
  if (status === 'open') tasks = tasks.filter((t) => t.status !== 'done');
  else if (status === 'overdue') tasks = tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr());
  else if (status) tasks = tasks.filter((t) => t.status === status);
  if (!includeDone && !status) tasks = tasks.filter((t) => t.status !== 'done');
  if (tag) {
    const t = String(tag).toLowerCase();
    tasks = tasks.filter((task) => (task.tags || []).some((x) => String(x).toLowerCase() === t));
  }
  tasks = [...tasks].sort((a, b) => {
    if (!query) {
      const sa = STATUS_ORDER[a.status] ?? 1;
      const sb = STATUS_ORDER[b.status] ?? 1;
      if (sa !== sb) return sa - sb;
    }
    const pa = PRIORITY_ORDER[a.priority] ?? 1;
    const pb = PRIORITY_ORDER[b.priority] ?? 1;
    if (pa !== pb) return pa - pb;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    if (!!a.dueDate !== !!b.dueDate) return a.dueDate ? -1 : 1;
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
  });
  return { tasks, lists: data.tasks.lists, total: tasks.length };
}

export function getTask(id) {
  const data = readDataSync();
  const task = data.tasks.tasks.find((t) => t.id === id);
  if (!task) throw new HttpError('任务不存在', 404, 'NOT_FOUND');
  return task;
}

function syncTaskLinks(d, task, prev) {
  const beforeNotes = new Set(prev?.linkedNoteIds || []);
  const afterNotes = new Set(task.linkedNoteIds || []);
  for (const note of d.notes.notes) {
    const had = beforeNotes.has(note.id);
    const has = afterNotes.has(note.id);
    if (had === has) continue;
    const set = new Set(note.linkedTaskIds || []);
    if (has) set.add(task.id);
    else set.delete(task.id);
    note.linkedTaskIds = [...set];
  }
  const beforeBm = new Set(prev?.linkedBookmarkIds || []);
  const afterBm = new Set(task.linkedBookmarkIds || []);
  for (const bm of d.bookmarks.bookmarks) {
    const had = beforeBm.has(bm.id);
    const has = afterBm.has(bm.id);
    if (had === has) continue;
    const set = new Set(bm.linkedTaskIds || []);
    if (has) set.add(task.id);
    else set.delete(task.id);
    bm.linkedTaskIds = [...set];
  }
}

export async function createTask(input = {}) {
  return updateLinkedDomains(['tasks', 'notes', 'bookmarks'], (d) => {
    const task = buildTask(d, input);
    d.tasks.tasks.push(task);
    syncTaskLinks(d, task, null);
    return task;
  });
}

export async function updateTask(id, patch = {}) {
  return updateLinkedDomains(['tasks', 'notes', 'bookmarks'], (d) => {
    const task = d.tasks.tasks.find((t) => t.id === id);
    if (!task) throw new HttpError('任务不存在', 404, 'NOT_FOUND');
    const prev = {
      status: task.status,
      linkedNoteIds: [...(task.linkedNoteIds || [])],
      linkedBookmarkIds: [...(task.linkedBookmarkIds || [])],
    };
    if (patch.title !== undefined) task.title = String(patch.title).trim() || task.title;
    if (patch.notes !== undefined) task.notes = String(patch.notes ?? '');
    if (patch.status !== undefined) {
      if (!['todo', 'in_progress', 'done'].includes(patch.status)) throw new HttpError('无效的任务状态', 400);
      task.status = patch.status;
    }
    if (patch.priority !== undefined) {
      if (!['high', 'medium', 'low'].includes(patch.priority)) throw new HttpError('无效的优先级', 400);
      task.priority = patch.priority;
    }
    if (patch.dueDate !== undefined) task.dueDate = String(patch.dueDate || '');
    if (patch.recurrence !== undefined) {
      task.recurrence = RECURRENCES.includes(patch.recurrence) ? patch.recurrence : 'none';
    }
    if (patch.listId !== undefined) {
      if (patch.listId && !d.tasks.lists.some((l) => l.id === patch.listId)) {
        throw new HttpError('清单不存在', 404, 'NOT_FOUND');
      }
      task.listId = patch.listId || d.tasks.lists[0]?.id || null;
    }
    if (patch.tags !== undefined) task.tags = normalizeTags(patch.tags);
    if (patch.subtasks !== undefined) task.subtasks = normalizeSubtasks(patch.subtasks);
    if (patch.linkedNoteIds !== undefined) task.linkedNoteIds = ensureStringArray(patch.linkedNoteIds);
    if (patch.linkedBookmarkIds !== undefined) task.linkedBookmarkIds = ensureStringArray(patch.linkedBookmarkIds);
    const now = new Date().toISOString();
    if (patch.status !== undefined || patch.title !== undefined || patch.dueDate !== undefined || patch.priority !== undefined) {
      if (task.status === 'done' && prev.status !== 'done') task.completedAt = now;
      if (task.status !== 'done') task.completedAt = null;
    }
    task.updatedAt = now;
    syncTaskLinks(d, task, prev);

    let nextOccurrence = null;
    if (task.status === 'done' && prev.status !== 'done' && task.recurrence && task.recurrence !== 'none') {
      const next = {
        ...structuredClone(task),
        id: newId(),
        status: 'todo',
        completedAt: null,
        dueDate: nextRecurrenceDate(task.dueDate, task.recurrence),
        subtasks: (task.subtasks || []).map((s) => ({ ...s, id: newId(), done: false })),
        createdAt: now,
        updatedAt: now,
      };
      d.tasks.tasks.push(next);
      syncTaskLinks(d, next, null);
      nextOccurrence = next;
    }
    return { task, nextOccurrence };
  });
}

export async function deleteTask(id) {
  return updateLinkedDomains(['tasks', 'notes', 'bookmarks'], (d) => {
    const task = d.tasks.tasks.find((t) => t.id === id);
    if (!task) throw new HttpError('任务不存在', 404, 'NOT_FOUND');
    d.tasks.tasks = d.tasks.tasks.filter((t) => t.id !== id);
    for (const n of d.notes.notes) {
      if (n.linkedTaskIds?.includes(id)) n.linkedTaskIds = n.linkedTaskIds.filter((x) => x !== id);
    }
    for (const b of d.bookmarks.bookmarks) {
      if (b.linkedTaskIds?.includes(id)) b.linkedTaskIds = b.linkedTaskIds.filter((x) => x !== id);
    }
    return { id };
  });
}

export async function batchTasks({ ids = [], action, listId, priority } = {}) {
  return updateLinkedDomains(['tasks', 'notes', 'bookmarks'], (d) => {
    const set = new Set(ids);
    const targets = d.tasks.tasks.filter((t) => set.has(t.id));
    const now = new Date().toISOString();
    let affected = 0;
    if (action === 'delete') {
      d.tasks.tasks = d.tasks.tasks.filter((t) => !set.has(t.id));
      for (const n of d.notes.notes) {
        if (n.linkedTaskIds?.some((x) => set.has(x))) n.linkedTaskIds = n.linkedTaskIds.filter((x) => !set.has(x));
      }
      for (const b of d.bookmarks.bookmarks) {
        if (b.linkedTaskIds?.some((x) => set.has(x))) b.linkedTaskIds = b.linkedTaskIds.filter((x) => !set.has(x));
      }
      return { affected: targets.length };
    }
    for (const t of targets) {
      if (action === 'complete') {
        t.status = 'done';
        t.completedAt = now;
      } else if (action === 'uncomplete' || action === 'reopen') {
        t.status = 'todo';
        t.completedAt = null;
      } else if (action === 'start') {
        t.status = 'in_progress';
        t.completedAt = null;
      } else if (action === 'move') {
        if (listId && d.tasks.lists.some((l) => l.id === listId)) t.listId = listId;
      } else if (action === 'priority') {
        if (['high', 'medium', 'low'].includes(priority)) t.priority = priority;
      } else {
        throw new HttpError(`不支持的批量操作：${action}`, 400);
      }
      t.updatedAt = now;
      affected += 1;
    }
    return { affected };
  });
}

export async function clearCompleted(listId = '') {
  return updateLinkedDomains(['tasks', 'notes', 'bookmarks'], (d) => {
    const victims = d.tasks.tasks.filter((t) => t.status === 'done' && (!listId || t.listId === listId));
    const set = new Set(victims.map((t) => t.id));
    d.tasks.tasks = d.tasks.tasks.filter((t) => !set.has(t.id));
    for (const n of d.notes.notes) {
      if (n.linkedTaskIds?.some((x) => set.has(x))) n.linkedTaskIds = n.linkedTaskIds.filter((x) => !set.has(x));
    }
    for (const b of d.bookmarks.bookmarks) {
      if (b.linkedTaskIds?.some((x) => set.has(x))) b.linkedTaskIds = b.linkedTaskIds.filter((x) => !set.has(x));
    }
    return { removed: victims.length };
  });
}

export function listTaskLists() {
  const data = readDataSync();
  return { lists: data.tasks.lists };
}

export async function createTaskList(input = {}) {
  return updateDomain('tasks', (d) => {
    const name = String(input.name ?? '').trim() || '新清单';
    const list = {
      id: newId(),
      name,
      color: typeof input.color === 'string' ? input.color : 'sky',
      icon: typeof input.icon === 'string' ? input.icon : 'list',
      order: d.tasks.lists.reduce((m, l) => Math.max(m, l.order ?? 0), -1) + 1,
      createdAt: new Date().toISOString(),
    };
    d.tasks.lists.push(list);
    return list;
  });
}

export async function updateTaskList(id, patch = {}) {
  return updateDomain('tasks', (d) => {
    const list = d.tasks.lists.find((l) => l.id === id);
    if (!list) throw new HttpError('清单不存在', 404, 'NOT_FOUND');
    if (patch.name !== undefined) list.name = String(patch.name).trim() || list.name;
    if (patch.color !== undefined) list.color = String(patch.color || '');
    if (patch.icon !== undefined) list.icon = String(patch.icon || '');
    if (patch.order !== undefined && Number.isFinite(Number(patch.order))) list.order = Number(patch.order);
    return list;
  });
}

export async function deleteTaskList(id) {
  return updateDomain('tasks', (d) => {
    const list = d.tasks.lists.find((l) => l.id === id);
    if (!list) throw new HttpError('清单不存在', 404, 'NOT_FOUND');
    const fallback = d.tasks.lists.find((l) => l.id !== id)?.id || null;
    for (const t of d.tasks.tasks) if (t.listId === id) t.listId = fallback;
    d.tasks.lists = d.tasks.lists.filter((l) => l.id !== id);
    return { id, movedTo: fallback };
  });
}

export function taskStats() {
  const data = readDataSync();
  const today = todayStr();
  const tasks = data.tasks.tasks;
  return {
    total: tasks.length,
    open: tasks.filter((t) => t.status !== 'done').length,
    done: tasks.filter((t) => t.status === 'done').length,
    overdue: tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today).length,
    today: tasks.filter((t) => t.status !== 'done' && t.dueDate === today).length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
  };
}


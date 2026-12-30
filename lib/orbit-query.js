import { readDataSync } from './store/core.js';
import { HttpError } from './errors.js';

const ALLOWED_KEYS = new Set([
  'type',
  'title',
  'folder',
  'group',
  'list',
  'series',
  'tag',
  'tags',
  'status',
  'priority',
  'pinned',
  'public',
  'q',
  'sort',
  'limit',
]);

/**
 * Declarative, eval-free query language. One `key: value` per line; `#` and
 * `//` start comments. Unknown keys are rejected with an explicit error.
 */
export function parseOrbitQuery(raw) {
  const query = {};
  const lines = String(raw ?? '').split(/\r?\n/);
  for (const original of lines) {
    let line = original;
    const commentIdx = line.indexOf('//');
    if (commentIdx >= 0) line = line.slice(0, commentIdx);
    if (line.trim().startsWith('#')) continue;
    line = line.trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) throw new HttpError(`orbit-query 语法错误（缺少冒号）：${original}`, 400, 'QUERY_SYNTAX');
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (!ALLOWED_KEYS.has(key)) throw new HttpError(`orbit-query 不支持的字段：${key}`, 400, 'QUERY_FIELD');
    if (key === 'tag' || key === 'tags') {
      query.tags = [...(query.tags || []), ...value.split(',').map((v) => v.trim().toLowerCase()).filter(Boolean)];
    } else if (key === 'limit') {
      const n = Number(value);
      query.limit = Math.min(50, Math.max(1, Number.isFinite(n) ? Math.round(n) : 20));
    } else if (key === 'pinned' || key === 'public') {
      query[key] = value === 'true' || value === '1' || value === 'yes';
    } else {
      query[key] = value;
    }
  }
  if (!query.type) query.type = 'notes';
  if (!['notes', 'tasks', 'bookmarks'].includes(query.type)) {
    throw new HttpError(`orbit-query 不支持的 type：${query.type}`, 400, 'QUERY_TYPE');
  }
  if (!['updated', 'created', 'title', 'due', 'priority'].includes(query.sort || '')) query.sort = query.sort || '';
  return query;
}

function sortItems(items, sort, type) {
  const by = sort || (type === 'tasks' ? 'due' : 'updated');
  const pri = { high: 0, medium: 1, low: 2 };
  return [...items].sort((a, b) => {
    if (by === 'title') return String(a.title).localeCompare(String(b.title), 'zh-CN');
    if (by === 'created') return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    if (by === 'updated') return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    if (by === 'due') {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      if (!!a.dueDate !== !!b.dueDate) return a.dueDate ? -1 : 1;
      return (pri[a.priority] ?? 1) - (pri[b.priority] ?? 1);
    }
    if (by === 'priority') {
      const d = (pri[a.priority] ?? 1) - (pri[b.priority] ?? 1);
      if (d) return d;
      return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    }
    return 0;
  });
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function noteItems(data, q) {
  const folders = data.notes.folders;
  const descendantIds = (folderId) => {
    const ids = new Set([folderId]);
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
  };
  let items = data.notes.notes.filter((n) => !n.trashedAt && !n.folderIndex);
  if (q.title) {
    const t = q.title.toLowerCase();
    items = items.filter((n) => String(n.title).toLowerCase().includes(t));
  }
  if (q.folder) {
    const t = q.folder.toLowerCase();
    const matchFolders = new Set(
      folders.filter((f) => String(f.name).toLowerCase().includes(t)).flatMap((f) => [...descendantIds(f.id)]),
    );
    items = items.filter((n) => n.folderId && matchFolders.has(n.folderId));
  }
  if (q.series) {
    const s = q.series.toLowerCase();
    items = items.filter((n) => String(n.series || '').toLowerCase() === s);
  }
  if (q.tags?.length) {
    items = items.filter((n) => q.tags.every((tag) => (n.tags || []).some((x) => String(x).toLowerCase() === tag)));
  }
  if (q.pinned === true) items = items.filter((n) => n.pinned);
  if (q.public === true) items = items.filter((n) => n.isPublic);
  if (q.public === false) items = items.filter((n) => !n.isPublic);
  if (q.q) {
    const t = q.q.toLowerCase();
    items = items.filter((n) => `${n.title}\n${n.excerpt}\n${(n.tags || []).join(' ')}\n${(n.keywords || []).join(' ')}`.toLowerCase().includes(t));
  }
  items = sortItems(items, q.sort, 'notes');
  return items.map((n) => ({
    id: n.id,
    title: n.title,
    folderId: n.folderId,
    tags: n.tags,
    series: n.series,
    seriesOrder: n.seriesOrder,
    excerpt: n.excerpt,
    pinned: n.pinned,
    isPublic: n.isPublic,
    updatedAt: n.updatedAt,
    createdAt: n.createdAt,
  }));
}

function taskItems(data, q) {
  let items = [...data.tasks.tasks];
  if (q.title) items = items.filter((t) => String(t.title).toLowerCase().includes(q.title.toLowerCase()));
  if (q.list) {
    const l = q.list.toLowerCase();
    const lists = new Set(data.tasks.lists.filter((x) => String(x.name).toLowerCase().includes(l)).map((x) => x.id));
    items = items.filter((t) => lists.has(t.listId));
  }
  if (q.tags?.length) {
    items = items.filter((t) => q.tags.every((tag) => (t.tags || []).some((x) => String(x).toLowerCase() === tag)));
  }
  if (q.status) {
    const s = q.status.toLowerCase();
    const today = todayStr();
    if (s === 'open') items = items.filter((t) => t.status !== 'done');
    else if (s === 'overdue') items = items.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today);
    else if (['todo', 'in_progress', 'done'].includes(s)) items = items.filter((t) => t.status === s);
    else throw new HttpError(`orbit-query 不支持的 status：${q.status}`, 400, 'QUERY_VALUE');
  }
  if (q.priority) {
    if (!['high', 'medium', 'low'].includes(q.priority)) throw new HttpError(`orbit-query 不支持的 priority：${q.priority}`, 400, 'QUERY_VALUE');
    items = items.filter((t) => t.priority === q.priority);
  }
  if (q.pinned === true) items = items.filter((t) => t.pinned);
  if (q.q) {
    const t = q.q.toLowerCase();
    items = items.filter((task) => `${task.title}\n${task.notes}\n${(task.tags || []).join(' ')}`.toLowerCase().includes(t));
  }
  return sortItems(items, q.sort, 'tasks');
}

function bookmarkItems(data, q) {
  let items = [...data.bookmarks.bookmarks];
  if (q.title) items = items.filter((b) => String(b.title).toLowerCase().includes(q.title.toLowerCase()));
  if (q.group) {
    const g = q.group.toLowerCase();
    const ids = new Set(data.bookmarks.groups.filter((x) => String(x.name).toLowerCase().includes(g)).map((x) => x.id));
    let changed = true;
    while (changed) {
      changed = false;
      for (const x of data.bookmarks.groups) {
        if (x.parentId && ids.has(x.parentId) && !ids.has(x.id)) {
          ids.add(x.id);
          changed = true;
        }
      }
    }
    items = items.filter((b) => !b.groupId || ids.has(b.groupId));
  }
  if (q.tags?.length) {
    items = items.filter((b) => q.tags.every((tag) => (b.tags || []).some((x) => String(x).toLowerCase() === tag)));
  }
  if (q.pinned === true) items = items.filter((b) => b.pinned);
  if (q.q) {
    const t = q.q.toLowerCase();
    items = items.filter((b) => `${b.title}\n${b.url}\n${b.description}\n${(b.tags || []).join(' ')}`.toLowerCase().includes(t));
  }
  return sortItems(items, q.sort, 'bookmarks');
}

export function executeOrbitQuery(raw, data = readDataSync()) {
  const query = parseOrbitQuery(raw);
  let items;
  if (query.type === 'tasks') items = taskItems(data, query);
  else if (query.type === 'bookmarks') items = bookmarkItems(data, query);
  else items = noteItems(data, query);
  const total = items.length;
  const limit = query.limit || 20;
  return { type: query.type, query, total, items: items.slice(0, limit) };
}

export function executeOrbitQueryFromStore(raw) {
  return executeOrbitQuery(raw, readDataSync());
}

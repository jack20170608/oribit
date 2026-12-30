import { readDataSync, updateDomain, newId } from './core.js';
import { HttpError } from '../errors.js';
import { parseQuery, searchStickies } from '../search-engine.js';
import { normalizeTags, createNote } from './notes.js';
import { createTask } from './tasks.js';

export const STICKY_COLORS = ['amber', 'sky', 'emerald', 'rose', 'violet', 'slate'];

export function listStickies(opts = {}) {
  const { q = '', tag = '', color = '', publicOnly = false } = opts;
  const data = readDataSync();
  let stickies;
  if (String(q || '').trim()) {
    stickies = searchStickies(parseQuery(q), data).map((r) => r.item);
  } else {
    stickies = [...data.stickies.stickies];
  }
  if (publicOnly) stickies = stickies.filter((s) => s.isPublic);
  if (tag) {
    const t = String(tag).toLowerCase();
    stickies = stickies.filter((s) => (s.tags || []).some((x) => String(x).toLowerCase() === t));
  }
  if (color) stickies = stickies.filter((s) => s.color === color);
  stickies.sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
  });
  return { stickies, total: stickies.length };
}

export function getSticky(id) {
  const data = readDataSync();
  const sticky = data.stickies.stickies.find((s) => s.id === id);
  if (!sticky) throw new HttpError('便利贴不存在', 404, 'NOT_FOUND');
  return sticky;
}

export async function createSticky(input = {}) {
  return updateDomain('stickies', (d) => {
    const now = new Date().toISOString();
    const content = String(input.content ?? '').trim();
    if (!content) throw new HttpError('便利贴内容不能为空', 400);
    const sticky = {
      id: newId(),
      content,
      color: STICKY_COLORS.includes(input.color) ? input.color : 'amber',
      tags: normalizeTags(input.tags),
      pinned: input.pinned === true,
      isPublic: input.isPublic === true || input.public === true,
      createdAt: now,
      updatedAt: now,
    };
    d.stickies.stickies.push(sticky);
    return sticky;
  });
}

export async function updateSticky(id, patch = {}) {
  return updateDomain('stickies', (d) => {
    const sticky = d.stickies.stickies.find((s) => s.id === id);
    if (!sticky) throw new HttpError('便利贴不存在', 404, 'NOT_FOUND');
    if (patch.content !== undefined) {
      const content = String(patch.content).trim();
      if (!content) throw new HttpError('便利贴内容不能为空', 400);
      sticky.content = content;
    }
    if (patch.color !== undefined && STICKY_COLORS.includes(patch.color)) sticky.color = patch.color;
    if (patch.tags !== undefined) sticky.tags = normalizeTags(patch.tags);
    if (patch.pinned !== undefined) sticky.pinned = patch.pinned === true;
    if (patch.isPublic !== undefined) sticky.isPublic = patch.isPublic === true;
    sticky.updatedAt = new Date().toISOString();
    return sticky;
  });
}

export async function deleteSticky(id) {
  return updateDomain('stickies', (d) => {
    const sticky = d.stickies.stickies.find((s) => s.id === id);
    if (!sticky) throw new HttpError('便利贴不存在', 404, 'NOT_FOUND');
    d.stickies.stickies = d.stickies.stickies.filter((s) => s.id !== id);
    return { id };
  });
}

function stickyTitle(content) {
  const firstLine = String(content || '')
    .split('\n')
    .map((l) => l.replace(/^[#>\-*\s]+/, '').trim())
    .find(Boolean);
  return (firstLine || '随想闪念').slice(0, 50);
}

/** One-click conversion of a sticky into a formal note or task. */
export async function convertSticky(id, { to = 'note', folderId = null } = {}) {
  const sticky = getSticky(id);
  let result;
  if (to === 'task') {
    const task = await createTask({
      title: stickyTitle(sticky.content),
      notes: sticky.content,
      tags: sticky.tags,
      priority: 'medium',
      parse: false,
    });
    result = { kind: 'task', task };
  } else {
    const note = await createNote({
      title: stickyTitle(sticky.content),
      folderId,
      content: sticky.content,
      tags: sticky.tags,
      isPublic: sticky.isPublic,
    });
    result = { kind: 'note', note };
  }
  await deleteSticky(id);
  return result;
}

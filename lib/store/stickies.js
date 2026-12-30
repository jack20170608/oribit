import { readDataSync, updateDomain, newId } from './core.js';
import { HttpError } from '../errors.js';
import { parseQuery, searchStickies } from '../search-engine.js';
import { normalizeTags, createNote } from './notes.js';
import { createTask } from './tasks.js';

export const STICKY_COLORS = ['amber', 'sky', 'emerald', 'rose', 'violet', 'slate'];

/** Free-desktop geometry limits (px). Stored on the sticky so layouts survive reloads/devices. */
export const STICKY_GEOMETRY_LIMITS = {
  minWidth: 210,
  maxWidth: 680,
  minHeight: 150,
  maxHeight: 620,
  maxX: 20000,
  maxY: 20000,
};

function clampNumber(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

/** Only pick geometry fields actually supplied; round & clamp to desktop bounds. */
function sanitizeStickyGeometry(input = {}) {
  const out = {};
  if (input.width !== undefined) {
    const v = clampNumber(input.width, STICKY_GEOMETRY_LIMITS.minWidth, STICKY_GEOMETRY_LIMITS.maxWidth);
    if (v !== null) out.width = Math.round(v);
  }
  if (input.height !== undefined) {
    const v = clampNumber(input.height, STICKY_GEOMETRY_LIMITS.minHeight, STICKY_GEOMETRY_LIMITS.maxHeight);
    if (v !== null) out.height = Math.round(v);
  }
  if (input.x !== undefined) {
    const v = clampNumber(input.x, 0, STICKY_GEOMETRY_LIMITS.maxX);
    if (v !== null) out.x = Math.round(v);
  }
  if (input.y !== undefined) {
    const v = clampNumber(input.y, 0, STICKY_GEOMETRY_LIMITS.maxY);
    if (v !== null) out.y = Math.round(v);
  }
  return out;
}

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
    // x/y/width/height are optional; the free-desktop UI sends them on create.
    Object.assign(sticky, sanitizeStickyGeometry(input));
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
    Object.assign(sticky, sanitizeStickyGeometry(patch));
    sticky.updatedAt = new Date().toISOString();
    return sticky;
  });
}

/** Persist a batch of free-desktop positions/sizes without touching content timestamps. */
export async function updateStickiesLayout(updates = []) {
  const list = Array.isArray(updates) ? updates : [];
  if (!list.length) return { updated: 0, stickies: [] };
  return updateDomain('stickies', (d) => {
    const updated = [];
    const seen = new Set();
    for (const update of list) {
      if (!update || typeof update.id !== 'string' || seen.has(update.id)) continue;
      const sticky = d.stickies.stickies.find((s) => s.id === update.id);
      if (!sticky) continue;
      Object.assign(sticky, sanitizeStickyGeometry(update));
      seen.add(sticky.id);
      updated.push(sticky);
    }
    return { updated: updated.length, stickies: updated };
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

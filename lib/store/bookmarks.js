import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { currentConfig, currentPaths, readDataSync, updateDomain, newId } from './core.js';
import { HttpError } from '../errors.js';
import { parseQuery, searchBookmarks } from '../search-engine.js';
import { safeFetchExternal, validateRemoteUrl } from '../net-safety.js';
import { decodeEntities } from '../html-to-markdown.js';
import { clipWebPage } from '../web-clipper.js';
import { createNote, normalizeTags, updateLinkedDomains } from './notes.js';

export function normalizeUrl(raw) {
  let value = String(raw ?? '').trim();
  if (!value) throw new HttpError('URL 不能为空', 400);
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) value = `https://${value}`;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError('URL 格式无效', 400);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HttpError('仅支持 http/https 链接', 400);
  }
  return url.toString();
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

export function faviconEndpoint(url) {
  const origin = originOf(url);
  return `/api/favicon?url=${encodeURIComponent(`${origin}/favicon.ico`)}`;
}

function urlKey(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return url;
  }
}

function ensureStringArray(v) {
  return Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];
}

/** Effective group memberships for a bookmark (multi-group aware, legacy-safe). */
export function bookmarkGroupIds(bookmark) {
  const ids = [];
  if (bookmark?.groupId) ids.push(bookmark.groupId);
  for (const id of bookmark?.groupIds || []) if (id && !ids.includes(id)) ids.push(id);
  return ids;
}

function bookmarkInData(d, input, config) {
  const now = new Date().toISOString();
  const url = normalizeUrl(input.url);
  const knownGroupIds = new Set(d.bookmarks.groups.map((g) => g.id));
  const requestedGroups = Array.isArray(input.groupIds)
    ? input.groupIds
    : input.groupId
      ? [input.groupId]
      : [];
  const groupIds = [...new Set(requestedGroups.map((id) => String(id)).filter((id) => knownGroupIds.has(id)))];
  const groupId = groupIds[0] || null;
  let title = String(input.title ?? '').trim();
  if (!title) {
    try {
      title = new URL(url).hostname;
    } catch {
      title = url;
    }
  }
  const bookmark = {
    id: input.id && !d.bookmarks.bookmarks.some((b) => b.id === input.id) ? input.id : newId(),
    groupId,
    groupIds,
    title,
    url,
    description: String(input.description ?? input.note ?? '').trim(),
    tags: normalizeTags(input.tags),
    pinned: input.pinned === true,
    favicon: typeof input.favicon === 'string' ? input.favicon : faviconEndpoint(url),
    linkedNoteIds: ensureStringArray(input.linkedNoteIds),
    linkedTaskIds: ensureStringArray(input.linkedTaskIds),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
  };
  d.bookmarks.bookmarks.push(bookmark);
  return bookmark;
}

export function listBookmarks(opts = {}) {
  const { q = '', groupId = '', tag = '', page, pageSize, sort = 'pinned' } = opts;
  const config = currentConfig();
  const data = readDataSync();
  const size = Math.min(200, Math.max(1, Number(pageSize) || config.bookmarks.pageSize));
  const pageNum = Math.max(1, Number(page) || 1);
  let items;
  const query = String(q || '').trim();
  if (query) {
    const parsed = parseQuery(query);
    items = searchBookmarks(parsed, data).map((r) => r.item);
  } else {
    items = [...data.bookmarks.bookmarks];
  }
  if (groupId) {
    const ids = new Set([groupId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const g of data.bookmarks.groups) {
        if (g.parentId && ids.has(g.parentId) && !ids.has(g.id)) {
          ids.add(g.id);
          changed = true;
        }
      }
    }
    items = items.filter((b) => {
      const memberships = bookmarkGroupIds(b);
      return memberships.length === 0 || memberships.some((id) => ids.has(id));
    });
  }
  if (tag) {
    const t = String(tag).toLowerCase();
    items = items.filter((b) => (b.tags || []).some((x) => String(x).toLowerCase() === t));
  }
  if (sort === 'title') items.sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh-CN'));
  else if (sort === 'created') items.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  else if (!query) {
    items.sort((a, b) => {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    });
  }
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const start = (pageNum - 1) * size;
  return {
    bookmarks: items.slice(start, start + size),
    total,
    page: pageNum,
    pageSize: size,
    totalPages,
    groups: data.bookmarks.groups,
  };
}

export function getBookmark(id) {
  const data = readDataSync();
  const bookmark = data.bookmarks.bookmarks.find((b) => b.id === id);
  if (!bookmark) throw new HttpError('书签不存在', 404, 'NOT_FOUND');
  return bookmark;
}

export async function createBookmark(input = {}) {
  return updateLinkedDomains(['bookmarks', 'notes', 'tasks'], (d) => {
    const bm = bookmarkInData(d, input, currentConfig());
    syncBookmarkLinks(d, bm, null);
    return bm;
  });
}

function syncBookmarkLinks(d, bookmark, prev) {
  const before = new Set(prev?.linkedNoteIds || []);
  const after = new Set(bookmark.linkedNoteIds || []);
  for (const note of d.notes.notes) {
    const had = before.has(note.id);
    const has = after.has(note.id);
    if (had === has) continue;
    const list = new Set(note.linkedBookmarkIds || []);
    if (has) list.add(bookmark.id);
    else list.delete(bookmark.id);
    note.linkedBookmarkIds = [...list];
  }
  const beforeTasks = new Set(prev?.linkedTaskIds || []);
  const afterTasks = new Set(bookmark.linkedTaskIds || []);
  for (const task of d.tasks.tasks) {
    const had = beforeTasks.has(task.id);
    const has = afterTasks.has(task.id);
    if (had === has) continue;
    const list = new Set(task.linkedBookmarkIds || []);
    if (has) list.add(bookmark.id);
    else list.delete(bookmark.id);
    task.linkedBookmarkIds = [...list];
  }
}

export async function updateBookmark(id, patch = {}) {
  return updateLinkedDomains(['bookmarks', 'notes', 'tasks'], (d) => {
    const bm = d.bookmarks.bookmarks.find((b) => b.id === id);
    if (!bm) throw new HttpError('书签不存在', 404, 'NOT_FOUND');
    const prev = { linkedNoteIds: [...(bm.linkedNoteIds || [])], linkedTaskIds: [...(bm.linkedTaskIds || [])] };
    if (patch.url !== undefined) bm.url = normalizeUrl(patch.url);
    if (patch.title !== undefined) bm.title = String(patch.title).trim() || bm.title;
    if (patch.description !== undefined) bm.description = String(patch.description ?? '').trim();
    if (patch.tags !== undefined) bm.tags = normalizeTags(patch.tags);
    if (patch.pinned !== undefined) bm.pinned = patch.pinned === true;
    if (patch.groupIds !== undefined) {
      const known = new Set(d.bookmarks.groups.map((g) => g.id));
      const nextGroups = Array.isArray(patch.groupIds)
        ? [...new Set(patch.groupIds.map((id) => String(id)).filter((id) => known.has(id)))]
        : [];
      bm.groupIds = nextGroups;
      bm.groupId = nextGroups[0] || null;
    } else if (patch.groupId !== undefined) {
      bm.groupId = patch.groupId && d.bookmarks.groups.some((g) => g.id === patch.groupId) ? patch.groupId : null;
      bm.groupIds = bm.groupId ? [bm.groupId] : [];
    }
    if (patch.favicon !== undefined) bm.favicon = String(patch.favicon || '');
    if (patch.linkedNoteIds !== undefined) bm.linkedNoteIds = ensureStringArray(patch.linkedNoteIds);
    if (patch.linkedTaskIds !== undefined) bm.linkedTaskIds = ensureStringArray(patch.linkedTaskIds);
    bm.updatedAt = new Date().toISOString();
    syncBookmarkLinks(d, bm, prev);
    return bm;
  });
}

export async function deleteBookmark(id) {
  return updateLinkedDomains(['bookmarks', 'notes', 'tasks'], (d) => {
    const bm = d.bookmarks.bookmarks.find((b) => b.id === id);
    if (!bm) throw new HttpError('书签不存在', 404, 'NOT_FOUND');
    d.bookmarks.bookmarks = d.bookmarks.bookmarks.filter((b) => b.id !== id);
    for (const n of d.notes.notes) {
      if (n.linkedBookmarkIds?.includes(id)) n.linkedBookmarkIds = n.linkedBookmarkIds.filter((x) => x !== id);
    }
    for (const t of d.tasks.tasks) {
      if (t.linkedBookmarkIds?.includes(id)) t.linkedBookmarkIds = t.linkedBookmarkIds.filter((x) => x !== id);
    }
    return { id };
  });
}

/* ------------------------------- Groups --------------------------------- */

export async function saveGroup(input = {}) {
  return updateDomain('bookmarks', (d) => {
    const name = String(input.name ?? '').trim() || '新建分组';
    const parentId = input.parentId && d.bookmarks.groups.some((g) => g.id === input.parentId) ? input.parentId : null;
    if (d.bookmarks.groups.some((g) => (g.parentId || null) === parentId && g.name === name)) {
      throw new HttpError('同级分组已存在', 409, 'CONFLICT');
    }
    const group = {
      id: newId(),
      name,
      parentId,
      icon: typeof input.icon === 'string' ? input.icon : '',
      order:
        d.bookmarks.groups
          .filter((g) => (g.parentId || null) === parentId)
          .reduce((m, g) => Math.max(m, g.order ?? 0), -1) + 1,
      createdAt: new Date().toISOString(),
    };
    d.bookmarks.groups.push(group);
    return group;
  });
}

function descendantGroupIds(data, id) {
  const ids = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const g of data.bookmarks.groups) {
      if (g.parentId && ids.has(g.parentId) && !ids.has(g.id)) {
        ids.add(g.id);
        changed = true;
      }
    }
  }
  return ids;
}

export async function updateGroup(id, patch = {}) {
  return updateDomain('bookmarks', (d) => {
    const group = d.bookmarks.groups.find((g) => g.id === id);
    if (!group) throw new HttpError('分组不存在', 404, 'NOT_FOUND');
    if (patch.name !== undefined) {
      const name = String(patch.name).trim();
      if (!name) throw new HttpError('分组名不能为空', 400);
      const dup = d.bookmarks.groups.find(
        (g) => g.id !== id && (g.parentId || null) === (group.parentId || null) && g.name === name,
      );
      if (dup) throw new HttpError('同级分组已存在', 409, 'CONFLICT');
      group.name = name;
    }
    if (patch.parentId !== undefined) {
      const next = patch.parentId || null;
      if (next && !d.bookmarks.groups.some((g) => g.id === next)) throw new HttpError('父分组不存在', 404);
      if (next && descendantGroupIds(d, id).has(next)) throw new HttpError('分组不能移动到自身子级', 400);
      group.parentId = next;
    }
    if (patch.icon !== undefined) group.icon = String(patch.icon || '');
    if (patch.order !== undefined && Number.isFinite(Number(patch.order))) group.order = Number(patch.order);
    return group;
  });
}

export async function deleteGroup(id) {
  return updateDomain('bookmarks', (d) => {
    const group = d.bookmarks.groups.find((g) => g.id === id);
    if (!group) throw new HttpError('分组不存在', 404, 'NOT_FOUND');
    const parentId = group.parentId || null;
    for (const b of d.bookmarks.bookmarks) {
      const memberships = bookmarkGroupIds(b);
      if (!memberships.includes(id)) continue;
      const next = [...new Set(memberships.map((gid) => (gid === id ? parentId : gid)).filter(Boolean))];
      b.groupId = next[0] || null;
      b.groupIds = next;
    }
    for (const g of d.bookmarks.groups) if (g.parentId === id) g.parentId = parentId;
    d.bookmarks.groups = d.bookmarks.groups.filter((g) => g.id !== id);
    return { id, movedTo: parentId };
  });
}

/* ----------------------------- Metadata fetch --------------------------- */

function parseHeadMeta(html) {
  const head = String(html ?? '');
  const pick = (patterns) => {
    for (const re of patterns) {
      const m = re.exec(head);
      if (m && m[1]) return decodeEntities(m[1]).replace(/\s+/g, ' ').trim();
    }
    return '';
  };
  const title =
    pick([
      /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i,
    ]) || pick([/<title[^>]*>([\s\S]*?)<\/title>/i]);
  const description = pick([
    /<meta[^>]+name=["']description["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+name=["']twitter:description["'][^>]*content=["']([^"']+)["']/i,
  ]);
  const iconMatch =
    /<link[^>]+rel=["'](?:icon|shortcut icon|apple-touch-icon)["'][^>]*href=["']([^"']+)["']/i.exec(head) ||
    /<link[^>]+href=["']([^"']+)["'][^>]*rel=["'](?:icon|shortcut icon)["']/i.exec(head);
  return { title, description, icon: iconMatch ? iconMatch[1] : '' };
}

export async function fetchBookmarkMetadata(rawUrl) {
  const check = validateRemoteUrl(normalizeUrl(rawUrl));
  if (!check.ok) throw new HttpError(check.error, 400);
  const res = await safeFetchExternal(check.url.toString(), { maxBytes: 1.5 * 1024 * 1024, timeoutMs: 10000 });
  if (!res.ok) throw new HttpError(`抓取失败：HTTP ${res.status}`, 502, 'FETCH_FAILED');
  const meta = parseHeadMeta(res.text);
  let favicon = '';
  if (meta.icon) {
    try {
      favicon = new URL(meta.icon, res.url).toString();
    } catch {
      favicon = '';
    }
  }
  if (!favicon) favicon = `${originOf(res.url)}/favicon.ico`;
  return {
    url: res.url,
    title: meta.title,
    description: meta.description,
    favicon,
    siteName: originOf(res.url),
  };
}

/* ----------------------------- HTML import ------------------------------ */

function attrOf(attrs, name) {
  const re = new RegExp(`${name}=["']([^"']*)["']`, 'i');
  const m = re.exec(attrs || '');
  return m ? decodeEntities(m[1]) : '';
}

export async function importBookmarksHtml(html, { groupId = null } = {}) {
  const text = String(html ?? '');
  return updateDomain('bookmarks', (d) => {
    const now = new Date().toISOString();
    const rootParent = groupId && d.bookmarks.groups.some((g) => g.id === groupId) ? groupId : null;
    const stack = [rootParent];
    const pendingFolder = { name: null };
    let foldersCreated = 0;
    let added = 0;
    let skipped = 0;
    const existing = new Map();
    for (const b of d.bookmarks.bookmarks) existing.set(urlKey(b.url), b);

    const ensureGroup = (name, parentId) => {
      const found = d.bookmarks.groups.find(
        (g) => (g.parentId || null) === parentId && String(g.name) === name,
      );
      if (found) return found;
      const group = {
        id: newId(),
        name,
        parentId,
        icon: '',
        order: d.bookmarks.groups.filter((g) => (g.parentId || null) === parentId).length,
        createdAt: now,
      };
      d.bookmarks.groups.push(group);
      foldersCreated += 1;
      return group;
    };

    const tokenRe = /<H3\b[^>]*>([\s\S]*?)<\/H3>|<A\b([^>]*)>([\s\S]*?)<\/A>|<DL\b[^>]*>|<\/DL>/gi;
    let m;
    while ((m = tokenRe.exec(text))) {
      if (m[0].toLowerCase() === '<dl>') {
        if (pendingFolder.name) {
          const parentId = stack[stack.length - 1];
          const g = ensureGroup(pendingFolder.name, parentId);
          stack.push(g.id);
          pendingFolder.name = null;
        } else {
          stack.push(stack[stack.length - 1]);
        }
      } else if (m[0].toLowerCase() === '</dl>') {
        if (stack.length > 1) stack.pop();
      } else if (m[1] !== undefined) {
        pendingFolder.name = decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim() || '未命名分组';
      } else if (m[2] !== undefined) {
        const attrs = m[2];
        const rawHref = attrOf(attrs, 'href');
        if (!rawHref) continue;
        let url;
        try {
          url = normalizeUrl(rawHref);
        } catch {
          skipped += 1;
          continue;
        }
        const key = urlKey(url);
        if (existing.has(key)) {
          skipped += 1;
          continue;
        }
        const title = decodeEntities(m[3].replace(/<[^>]+>/g, '')).trim() || url;
        const tagsRaw = attrOf(attrs, 'tags');
        const bm = {
          id: newId(),
          groupId: stack[stack.length - 1] || null,
          title,
          url,
          description: '',
          tags: tagsRaw ? normalizeTags(tagsRaw.split(',')) : [],
          pinned: false,
          favicon: attrOf(attrs, 'icon') || faviconEndpoint(url),
          linkedNoteIds: [],
          linkedTaskIds: [],
          createdAt: now,
          updatedAt: now,
        };
        d.bookmarks.bookmarks.push(bm);
        existing.set(key, bm);
        added += 1;
      }
    }
    return { added, skipped, foldersCreated, total: d.bookmarks.bookmarks.length };
  });
}

/* ---------------------------- Duplicates / links ------------------------ */

export function findDuplicateBookmarks() {
  const data = readDataSync();
  const groups = new Map();
  for (const b of data.bookmarks.bookmarks) {
    const key = urlKey(b.url);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  return {
    groups: [...groups.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([url, list]) => ({ url, count: list.length, bookmarks: list })),
  };
}

export async function mergeDuplicateBookmarks({ keepId, duplicateIds = [], url } = {}) {
  return updateLinkedDomains(['bookmarks', 'notes', 'tasks'], (d) => {
    let keep = keepId ? d.bookmarks.bookmarks.find((b) => b.id === keepId) : null;
    let ids = Array.isArray(duplicateIds) ? duplicateIds.filter((x) => x !== keepId) : [];
    if (url && !keep) {
      const key = urlKey(url);
      const list = d.bookmarks.bookmarks.filter((b) => urlKey(b.url) === key);
      if (list.length < 2) throw new HttpError('未找到重复书签', 404, 'NOT_FOUND');
      keep = list[0];
      ids = list.slice(1).map((b) => b.id);
    }
    if (!keep) throw new HttpError('缺少保留的书签', 400);
    if (ids.length === 0) throw new HttpError('缺少要合并的重复书签', 400);
    const dups = d.bookmarks.bookmarks.filter((b) => ids.includes(b.id));
    for (const dup of dups) {
      keep.tags = normalizeTags([...(keep.tags || []), ...(dup.tags || [])]);
      keep.linkedNoteIds = [...new Set([...(keep.linkedNoteIds || []), ...(dup.linkedNoteIds || [])])];
      keep.linkedTaskIds = [...new Set([...(keep.linkedTaskIds || []), ...(dup.linkedTaskIds || [])])];
      keep.pinned = keep.pinned || dup.pinned;
      if (!keep.description && dup.description) keep.description = dup.description;
      if (dup.createdAt && (!keep.createdAt || dup.createdAt < keep.createdAt)) keep.createdAt = dup.createdAt;
      if (!keep.favicon && dup.favicon) keep.favicon = dup.favicon;
    }
    // Re-point cross-module references from duplicates to the surviving bookmark.
    for (const n of d.notes.notes) {
      if (!n.linkedBookmarkIds?.length) continue;
      const mapped = n.linkedBookmarkIds.map((x) => (ids.includes(x) ? keep.id : x));
      n.linkedBookmarkIds = [...new Set(mapped)];
    }
    for (const t of d.tasks.tasks) {
      if (!t.linkedBookmarkIds?.length) continue;
      const mapped = t.linkedBookmarkIds.map((x) => (ids.includes(x) ? keep.id : x));
      t.linkedBookmarkIds = [...new Set(mapped)];
    }
    d.bookmarks.bookmarks = d.bookmarks.bookmarks.filter((b) => !ids.includes(b.id));
    keep.updatedAt = new Date().toISOString();
    return { kept: keep, removed: dups.length };
  });
}

/** Direct URL lookup used by the /clip popup's live duplicate check. */
export function findBookmarkByUrl(raw) {
  try {
    const key = urlKey(normalizeUrl(raw));
    const data = readDataSync();
    return { bookmark: data.bookmarks.bookmarks.find((b) => urlKey(b.url) === key) || null };
  } catch {
    return { bookmark: null };
  }
}

async function probeUrl(url) {
  const check = validateRemoteUrl(url);
  if (!check.ok) return { ok: false, status: 0, error: check.error };
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(check.url, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Orbit/4.1 link-check)' },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return { ok: false, status: res.status, error: '重定向缺少 Location' };
        return probeUrl(new URL(loc, check.url).toString());
      }
      if (method === 'HEAD' && (res.status === 405 || res.status === 403 || res.status === 501)) continue;
      return { ok: res.status < 400, status: res.status, error: res.status < 400 ? '' : `HTTP ${res.status}` };
    } catch (err) {
      if (method === 'GET') return { ok: false, status: 0, error: String(err?.message || err) };
      if (err?.name === 'TimeoutError') return { ok: false, status: 0, error: '请求超时' };
    }
  }
  return { ok: false, status: 0, error: '无法访问' };
}

export async function checkLinks(ids = [], concurrency = 8) {
  const data = readDataSync();
  let targets = data.bookmarks.bookmarks;
  if (Array.isArray(ids) && ids.length) targets = targets.filter((b) => ids.includes(b.id));
  const results = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < targets.length) {
      const bm = targets[cursor];
      cursor += 1;
      const r = await probeUrl(bm.url);
      results.push({ id: bm.id, url: bm.url, title: bm.title, ...r, checkedAt: new Date().toISOString() });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));
  results.sort((a, b) => targets.findIndex((t) => t.id === a.id) - targets.findIndex((t) => t.id === b.id));
  return { results, total: results.length, broken: results.filter((r) => !r.ok).length };
}

/* ------------------------------- Clipping ------------------------------- */

export async function clipBookmarkToNote({ bookmarkId, url, folderId = null, title } = {}) {
  let targetUrl = url;
  if (!targetUrl && bookmarkId) targetUrl = getBookmark(bookmarkId).url;
  if (!targetUrl) throw new HttpError('缺少要剪藏的 URL', 400);
  const page = await clipWebPage(targetUrl);
  const host = (() => {
    try {
      return new URL(page.url).hostname;
    } catch {
      return '';
    }
  })();
  const note = await createNote({
    title: title || page.title || host || '剪藏笔记',
    folderId,
    content: page.markdown,
    tags: ['clipped', ...(host ? [host] : [])],
    excerpt: page.description || '',
  });
  return { note, page: { url: page.url, title: page.title, description: page.description } };
}

/* ------------------------------- Favicons ------------------------------- */

export function getFavicon(rawUrl) {
  const check = validateRemoteUrl(rawUrl);
  if (!check.ok) throw new HttpError(check.error, 400);
  const u = check.url;
  const host = u.hostname;
  const paths = currentPaths();
  const cacheKey = crypto.createHash('sha1').update(host).digest('hex');
  const cacheFile = path.join(paths.dirs.favicons, `${cacheKey}.ico`);
  const metaFile = path.join(paths.dirs.favicons, `${cacheKey}.json`);
  if (fs.existsSync(cacheFile)) {
    let mime = 'image/x-icon';
    try {
      mime = JSON.parse(fs.readFileSync(metaFile, 'utf8')).mimeType || mime;
    } catch {
      /* ignore */
    }
    return { buffer: fs.readFileSync(cacheFile), mimeType: mime, cached: true };
  }
  return null;
}

export async function fetchAndCacheFavicon(rawUrl) {
  const check = validateRemoteUrl(rawUrl);
  if (!check.ok) throw new HttpError(check.error, 400);
  const u = check.url;
  const host = u.hostname;
  const paths = currentPaths();
  const cacheKey = crypto.createHash('sha1').update(host).digest('hex');
  const cacheFile = path.join(paths.dirs.favicons, `${cacheKey}.ico`);
  const metaFile = path.join(paths.dirs.favicons, `${cacheKey}.json`);
  if (fs.existsSync(cacheFile)) return getFavicon(rawUrl);
  const candidates = [`https://${host}/favicon.ico`, rawUrl];
  for (const candidate of candidates) {
    try {
      const res = await safeFetchExternal(candidate, { maxBytes: 256 * 1024, timeoutMs: 6000 });
      if (!res.ok) continue;
      const mime = String(res.headers.get('content-type') || 'image/x-icon').split(';')[0];
      if (!mime.startsWith('image/')) continue;
      fs.mkdirSync(paths.dirs.favicons, { recursive: true });
      fs.writeFileSync(cacheFile, res.buffer);
      fs.writeFileSync(metaFile, JSON.stringify({ mimeType: mime, host, url: candidate, fetchedAt: new Date().toISOString() }));
      return { buffer: res.buffer, mimeType: mime, cached: false };
    } catch {
      /* try next candidate */
    }
  }
  return null;
}

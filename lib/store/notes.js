import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  currentConfig,
  currentPaths,
  readDataSync,
  updateDomain,
  updateDomains,
  markInternalWrite,
  newId,
  collectDescendantFolderIds,
  folderChain,
  getStoreVersion,
} from './core.js';
import { parseYaml, dumpYaml, writeFileAtomicSync, writeYamlSync } from '../fs-safe.js';
import { makeExcerpt, extractKeywords } from '../keywords.js';
import { parseQuery, searchNotes as searchNotesEngine } from '../search-engine.js';
import { safeAssetRelPath } from '../net-safety.js';
import { createZip } from '../zip.js';

const MOC_START = '<!-- orbit:folder-index:start -->';
const MOC_END = '<!-- orbit:folder-index:end -->';
const MOC_BLOCK_RE = /<!-- orbit:folder-index:start -->[\s\S]*?<!-- orbit:folder-index:end -->/;
const CONTENT_CACHE_KEY = '__ORBIT_NOTE_CONTENT_CACHE__';

export class OrbitError extends Error {
  constructor(message, code = 'BAD_REQUEST', status = 400) {
    super(message);
    this.name = 'OrbitError';
    this.code = code;
    this.status = status;
  }
}

function contentCache() {
  if (!globalThis[CONTENT_CACHE_KEY]) globalThis[CONTENT_CACHE_KEY] = new Map();
  return globalThis[CONTENT_CACHE_KEY];
}

function clearContentCache(id) {
  if (id) contentCache().delete(id);
  else contentCache().clear();
}

export function safeTitle(name) {
  const cleaned = String(name ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 60)
    .trim();
  return cleaned || '未命名笔记';
}

export function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of tags) {
    const t = String(raw ?? '').trim().replace(/^#/, '').slice(0, 40);
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

function relPosix(...parts) {
  return parts.filter((p) => p !== '' && p != null).join('/');
}

function toPosix(p) {
  return String(p).split(path.sep).join('/');
}

function ensureStringArray(v) {
  return Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];
}

export function parseNoteMarkdown(raw) {
  const text = String(raw ?? '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { frontmatter: {}, body: text };
  let fm = {};
  try {
    fm = parseYaml(m[1]) || {};
  } catch {
    fm = {};
  }
  if (!fm || typeof fm !== 'object' || Array.isArray(fm)) fm = {};
  return { frontmatter: fm, body: text.slice(m[0].length) };
}

export function serializeNoteMarkdown(note, body) {
  const fm = {
    id: note.id,
    title: note.title,
  };
  if (note.tags?.length) fm.tags = note.tags;
  if (note.keywords?.length) fm.keywords = note.keywords;
  if (note.pinned) fm.pinned = true;
  fm.public = note.isPublic === true;
  if (note.folderIndex) fm.folderIndex = true;
  if (note.series) fm.series = note.series;
  if (note.series && Number.isInteger(note.seriesOrder) && note.seriesOrder > 0) fm.seriesOrder = note.seriesOrder;
  if (note.linkedBookmarkIds?.length) fm.linkedBookmarkIds = note.linkedBookmarkIds;
  if (note.linkedTaskIds?.length) fm.linkedTaskIds = note.linkedTaskIds;
  if (note.excerpt) fm.excerpt = note.excerpt;
  fm.createdAt = note.createdAt;
  fm.updatedAt = note.updatedAt;
  const content = String(body ?? '');
  return `---\n${dumpYaml(fm)}---\n${content}`;
}

function noteFromFrontmatter(fm, base = {}) {
  const now = new Date().toISOString();
  const seriesOrderRaw = Number(fm.seriesOrder);
  return {
    ...base,
    id: typeof fm.id === 'string' && fm.id ? fm.id : base.id,
    title: typeof fm.title === 'string' && fm.title.trim() ? fm.title.trim() : base.title,
    tags: normalizeTags(fm.tags),
    keywords: ensureStringArray(fm.keywords),
    pinned: fm.pinned === true,
    isPublic: fm.public === true || fm.isPublic === true,
    folderIndex: fm.folderIndex === true || base.folderIndex === true,
    series: typeof fm.series === 'string' ? fm.series.trim() : '',
    seriesOrder: Number.isInteger(seriesOrderRaw) && seriesOrderRaw > 0 ? seriesOrderRaw : null,
    linkedBookmarkIds: ensureStringArray(fm.linkedBookmarkIds),
    linkedTaskIds: ensureStringArray(fm.linkedTaskIds),
    excerpt: typeof fm.excerpt === 'string' && fm.excerpt ? fm.excerpt : base.excerpt || '',
    createdAt: fm.createdAt ? String(fm.createdAt) : base.createdAt || now,
    updatedAt: fm.updatedAt ? String(fm.updatedAt) : base.updatedAt || now,
  };
}

export function bundleAbs(paths, note) {
  if (note.folderId === '__trash__' || note.trashedAt) return path.join(paths.notesDir, '.trash', note.id);
  return path.join(paths.notesDir, ...String(note.bundleDir || '').split('/'));
}

function indexAbs(paths, note) {
  return path.join(bundleAbs(paths, note), 'index.md');
}

function statMtime(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

function readNoteRaw(paths, note) {
  const file = indexAbs(paths, note);
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return { raw, mtimeMs: statMtime(file), file, missing: false };
  } catch {
    return { raw: '', mtimeMs: 0, file, missing: true };
  }
}

function readNoteBody(paths, note) {
  const { raw } = readNoteRaw(paths, note);
  return parseNoteMarkdown(raw).body;
}

function revisionOf(raw) {
  return createHash('sha256').update(raw).digest('hex');
}

function writeNoteFile(paths, note, body) {
  const file = indexAbs(paths, note);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomicSync(file, serializeNoteMarkdown(note, body));
  markInternalWrite();
  clearContentCache(note.id);
}

export function getNoteContentCached(note, paths = currentPaths()) {
  if (!note) return '';
  const cache = contentCache();
  const file = indexAbs(paths, note);
  const mtimeMs = statMtime(file);
  const hit = cache.get(note.id);
  if (hit && hit.mtimeMs === mtimeMs && hit.bundleDir === (note.folderId === '__trash__' ? '__trash__' : note.bundleDir)) {
    return hit.content;
  }
  const { raw } = readNoteRaw(paths, note);
  const { body } = parseNoteMarkdown(raw);
  cache.set(note.id, {
    mtimeMs,
    content: body,
    bundleDir: note.folderId === '__trash__' ? '__trash__' : note.bundleDir,
  });
  return body;
}

function usedBundleDirs(data, excludeId) {
  return new Set(
    data.notes.notes
      .filter((n) => n.id !== excludeId && !n.trashedAt && n.bundleDir)
      .map((n) => n.bundleDir),
  );
}

function folderNamesFor(data, folderId) {
  if (!folderId || folderId === '__draft__') return ['草稿箱'];
  const chain = folderChain(data, folderId);
  if (chain.length === 0) return ['草稿箱'];
  return chain.map((f) => safeTitle(f.name));
}

export function computeBundleDir(data, paths, folderId, title, excludeId = null) {
  const parts = [...folderNamesFor(data, folderId), safeTitle(title)];
  const used = usedBundleDirs(data, excludeId);
  let candidate = parts.join('/');
  let i = 2;
  while (used.has(candidate) || fs.existsSync(path.join(paths.notesDir, ...candidate.split('/')))) {
    candidate = [...parts.slice(0, -1), `${parts[parts.length - 1]}-${i}`].join('/');
    i += 1;
  }
  return candidate;
}

function countNotesInFolder(data, folderId) {
  const ids = collectDescendantFolderIds(data, folderId);
  return data.notes.notes.filter(
    (n) => !n.trashedAt && !n.folderIndex && n.folderId && ids.has(n.folderId),
  ).length;
}

function buildMocBlock(data, paths, folder) {
  const children = data.notes.folders
    .filter((f) => f.parentId === folder.id)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(String(b.name), 'zh-CN'));
  const notes = data.notes.notes
    .filter((n) => n.folderId === folder.id && !n.trashedAt && !n.folderIndex)
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh-CN'));
  const lines = [MOC_START];
  lines.push('### 📁 子目录');
  if (children.length === 0) lines.push('_暂无子目录_');
  for (const child of children) {
    const moc = child.indexNoteId ? data.notes.notes.find((n) => n.id === child.indexNoteId) : null;
    const count = countNotesInFolder(data, child.id);
    if (moc) lines.push(`- [[${moc.title}|${child.name}]] — ${count} 篇笔记`);
    else lines.push(`- [🔗 ${child.name}](orbit://folder/${child.id}) — ${count} 篇笔记`);
  }
  lines.push('');
  lines.push('### 📄 本目录笔记');
  if (notes.length === 0) lines.push('_暂无笔记_');
  for (const n of notes) {
    const d = (n.updatedAt || '').slice(0, 10);
    lines.push(`- [[${n.title}]]${d ? ` — ${d}` : ''}`);
  }
  lines.push(MOC_END);
  return lines.join('\n');
}

/** Replace the controlled MOC block, preserving everything outside the anchors. */
export function applyMocBlock(existingBody, block) {
  const body = String(existingBody || '');
  if (MOC_BLOCK_RE.test(body)) return body.replace(MOC_BLOCK_RE, block);
  if (!body.trim()) return block;
  return `${body.replace(/\s+$/, '')}\n\n${block}\n`;
}

export function syncFolderIndexBody(data, paths, folderId) {
  let changedAny = false;
  const folder = data.notes.folders.find((f) => f.id === folderId);
  if (!folder || !folder.indexNoteId) return false;
  const moc = data.notes.notes.find((n) => n.id === folder.indexNoteId);
  if (!moc) return false;
  const block = buildMocBlock(data, paths, folder);
  const current = readNoteBody(paths, moc);
  const next = applyMocBlock(current, block);
  if (next === current) return false;
  moc.excerpt = makeExcerpt(next.replace(MOC_BLOCK_RE, ' '), 220) || moc.excerpt || '';
  moc.updatedAt = new Date().toISOString();
  writeNoteFile(paths, moc, next);
  changedAny = true;
  return changedAny;
}

function ancestorIds(data, folderId) {
  const ids = [];
  const seen = new Set();
  let cur = folderId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    ids.push(cur);
    const f = data.notes.folders.find((x) => x.id === cur);
    cur = f?.parentId || null;
  }
  return ids;
}

export function syncAffectedMocs(data, paths, folderIds) {
  const ids = new Set();
  for (const fid of folderIds.filter(Boolean)) {
    if (fid === '__trash__' || fid === '__draft__') continue;
    for (const a of ancestorIds(data, fid)) ids.add(a);
  }
  let changed = false;
  for (const fid of ids) {
    if (syncFolderIndexBody(data, paths, fid)) changed = true;
  }
  return changed;
}

function uniqueMocTitle(data, folderId, baseTitle, excludeId) {
  const siblings = data.notes.notes.filter((n) => n.folderId === folderId && n.id !== excludeId);
  const existing = new Set(siblings.map((n) => String(n.title).toLowerCase()));
  if (!existing.has(baseTitle.toLowerCase())) return baseTitle;
  let i = 2;
  while (existing.has(`${baseTitle} ${i}`.toLowerCase())) i += 1;
  return `${baseTitle} ${i}`;
}

function ensureFolderIndexInData(data, paths, folderId) {
  const folder = data.notes.folders.find((f) => f.id === folderId);
  if (!folder) throw new OrbitError('目录不存在', 'NOT_FOUND', 404);
  if (folder.indexNoteId) {
    const existing = data.notes.notes.find((n) => n.id === folder.indexNoteId);
    if (existing) {
      syncFolderIndexBody(data, paths, folderId);
      return { note: existing, created: false };
    }
  }
  const now = new Date().toISOString();
  const title = uniqueMocTitle(data, folder.id, `00-${safeTitle(folder.name)} · 目录总览`, null);
  const id = newId();
  const note = {
    id,
    folderId: folder.id,
    previousFolderId: null,
    trashedAt: null,
    title,
    bundleDir: computeBundleDir(data, paths, folder.id, title, id),
    excerpt: `${folder.name} 目录总览`,
    tags: ['moc'],
    keywords: ['moc'],
    series: '',
    seriesOrder: null,
    pinned: false,
    isPublic: false,
    folderIndex: true,
    linkedBookmarkIds: [],
    linkedTaskIds: [],
    createdAt: now,
    updatedAt: now,
  };
  data.notes.notes.push(note);
  const body = `# ${folder.name} · 目录总览\n\n> 由 Orbit 自动维护的目录主页。锚点外的内容可以自由编辑。\n\n${buildMocBlock(data, paths, folder)}\n`;
  writeNoteFile(paths, note, body);
  folder.indexNoteId = id;
  return { note, created: true };
}

function refreshBodyDerived(note, body, config) {
  note.excerpt = makeExcerpt(body, 220);
  const kws = extractKeywords(body, config.notes.maxKeywords);
  if (kws.length) note.keywords = kws;
}

function createNoteInData(data, paths, input = {}, config = currentConfig()) {
  const now = new Date().toISOString();
  const title = safeTitle(input.title || '未命名笔记');
  let folderId = input.folderId || null;
  if (folderId === '__draft__' || folderId === '__trash__') folderId = null;
  if (folderId && !data.notes.folders.some((f) => f.id === folderId)) folderId = null;
  const content = input.content ?? '';
  const id = input.id && !data.notes.notes.some((n) => n.id === input.id) ? input.id : newId();
  const bundleDir = computeBundleDir(data, paths, folderId, title, id);
  const note = {
    id,
    folderId,
    previousFolderId: null,
    trashedAt: null,
    title,
    bundleDir,
    excerpt: input.excerpt != null ? String(input.excerpt).slice(0, 240) : makeExcerpt(content, 220),
    tags: normalizeTags(input.tags),
    keywords: input.keywords ? ensureStringArray(input.keywords) : extractKeywords(content, config.notes.maxKeywords),
    series: typeof input.series === 'string' ? input.series.trim() : '',
    seriesOrder: Number.isInteger(Number(input.seriesOrder)) && Number(input.seriesOrder) > 0 ? Number(input.seriesOrder) : null,
    pinned: input.pinned === true,
    isPublic: input.isPublic === true || input.public === true,
    folderIndex: input.folderIndex === true,
    linkedBookmarkIds: ensureStringArray(input.linkedBookmarkIds),
    linkedTaskIds: ensureStringArray(input.linkedTaskIds),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
  };
  data.notes.notes.push(note);
  writeNoteFile(paths, note, content);
  return note;
}

export async function createNote(input = {}) {
  const paths = currentPaths();
  return updateDomain('notes', (d) => {
    const note = createNoteInData(d, paths, input);
    syncAffectedMocs(d, paths, [note.folderId]);
    return note;
  });
}

const HEAL_FIELDS = [
  'title',
  'tags',
  'keywords',
  'pinned',
  'isPublic',
  'folderIndex',
  'series',
  'seriesOrder',
  'linkedBookmarkIds',
  'linkedTaskIds',
  'excerpt',
  'createdAt',
  'updatedAt',
];

export async function getNote(id) {
  const paths = currentPaths();
  let data = readDataSync();
  let note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const { raw, mtimeMs, missing } = readNoteRaw(paths, note);
  if (missing) {
    return { note, content: '', revision: null, mtimeMs: 0, missing: true };
  }
  const { frontmatter, body } = parseNoteMarkdown(raw);
  const healed = noteFromFrontmatter(frontmatter, note);
  // Derive excerpt/keywords from the live Markdown body so external body edits
  // never get overwritten by stale auto-generated frontmatter values.
  const config = currentConfig();
  const maxKeywords = config.notes?.maxKeywords || 10;
  healed.excerpt = healed.folderIndex
    ? makeExcerpt(body.replace(MOC_BLOCK_RE, ' '), 220) || note.excerpt || ''
    : makeExcerpt(body, 220);
  healed.keywords = extractKeywords(body, maxKeywords);
  const healedUpdatedMs = healed.updatedAt ? Date.parse(healed.updatedAt) || 0 : 0;
  if (mtimeMs && mtimeMs > healedUpdatedMs + 50) {
    healed.updatedAt = new Date(mtimeMs).toISOString();
  }
  const prevUpdatedMs = note.updatedAt ? Date.parse(note.updatedAt) || 0 : 0;
  const nextUpdatedMs = healed.updatedAt ? Date.parse(healed.updatedAt) || 0 : 0;
  if (prevUpdatedMs && nextUpdatedMs && Math.abs(nextUpdatedMs - prevUpdatedMs) <= 50) {
    healed.updatedAt = note.updatedAt;
  }
  let changed = false;
  for (const f of HEAL_FIELDS) {
    if (JSON.stringify(healed[f]) !== JSON.stringify(note[f])) {
      changed = true;
      break;
    }
  }
  if (changed) {
    // Read-time reconciliation: external Frontmatter edits win.
    await updateDomain(
      'notes',
      (d) => {
        const target = d.notes.notes.find((n) => n.id === id);
        if (!target) return null;
        if (readNoteRaw(paths, target).raw !== raw) return null;
        for (const f of HEAL_FIELDS) target[f] = healed[f];
        return target;
      },
      { deferFlush: true, skipEchoShield: true },
    );
    data = readDataSync();
    note = data.notes.notes.find((n) => n.id === id);
  }
  return { note, content: body, revision: revisionOf(raw), mtimeMs };
}

// Task and bookmark edits must survive both a read-time heal and a full rescan.
export function updateLinkedDomains(domains, mutate) {
  return updateDomains(domains, (draft, prev) => {
    const result = mutate(draft);
    const paths = currentPaths();
    for (const [i, note] of draft.notes.notes.entries()) {
      const before = prev.notes.notes[i];
      const changed = ['linkedTaskIds', 'linkedBookmarkIds'].filter(
        (key) => JSON.stringify(note[key]) !== JSON.stringify(before[key]),
      );
      if (!changed.length) continue;
      const { raw, file, missing } = readNoteRaw(paths, note);
      if (missing) continue;
      const { frontmatter, body } = parseNoteMarkdown(raw);
      if (!frontmatter.id) throw new OrbitError(`请先修复笔记「${note.title}」的文件头`, 'INVALID_NOTE', 409);
      for (const key of changed) frontmatter[key] = note[key];
      writeFileAtomicSync(file, `---\n${dumpYaml(frontmatter)}---\n${body}`);
      clearContentCache(note.id);
    }
    return result;
  });
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceWikiLinks(body, oldTitle, newTitle) {
  if (!oldTitle || oldTitle === newTitle) return body;
  const re = new RegExp(`\\[\\[${escapeRegExp(oldTitle)}(?=(?:#|\\||\\]\\]))`, 'g');
  return body.replace(re, `[[${newTitle}`);
}

function renameLinksAcrossNotes(data, paths, oldTitle, newTitle, skipId, config) {
  if (!oldTitle || oldTitle === newTitle) return [];
  const touched = [];
  for (const n of data.notes.notes) {
    if (n.id === skipId) continue;
    const body = readNoteBody(paths, n);
    if (!body.includes('[[')) continue;
    const next = replaceWikiLinks(body, oldTitle, newTitle);
    if (next === body) continue;
    n.updatedAt = new Date().toISOString();
    refreshBodyDerived(n, next, config);
    writeNoteFile(paths, n, next);
    touched.push(n.id);
  }
  return touched;
}

function movePhysicalDir(fromAbs, toAbs) {
  if (fromAbs === toAbs) return;
  if (!fs.existsSync(fromAbs)) {
    fs.mkdirSync(toAbs, { recursive: true });
    return;
  }
  fs.mkdirSync(path.dirname(toAbs), { recursive: true });
  try {
    fs.renameSync(fromAbs, toAbs);
  } catch {
    // cross-device or locked target: copy then delete
    fs.cpSync(fromAbs, toAbs, { recursive: true });
    fs.rmSync(fromAbs, { recursive: true, force: true });
  }
}

function pruneEmptyDirs(dir, stopAt) {
  let removed = false;
  const stop = path.resolve(stopAt);
  const walk = (d) => {
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) walk(path.join(d, e.name));
    }
    try {
      if (fs.readdirSync(d).length === 0 && path.resolve(d) !== stop) {
        fs.rmdirSync(d);
        removed = true;
      }
    } catch {
      /* ignore */
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return removed;
}

function localTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function snapshotIfEnabled(paths, note, config, force = false) {
  if (!force && !config.notes.enableLocalHistory) return null;
  const dir = path.join(bundleAbs(paths, note), '.history');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${Date.now()}-${localTimestamp()}.md`);
  const { raw } = readNoteRaw(paths, note);
  if (!raw) return null;
  try {
    fs.writeFileSync(file, raw, 'utf8');
  } catch {
    return null;
  }
  // keep latest 20 snapshots
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .sort();
    while (files.length > 20) {
      const victim = files.shift();
      fs.rmSync(path.join(dir, victim), { force: true });
    }
  } catch {
    /* ignore */
  }
  return file;
}

function moveNoteToFolder(data, paths, note, newFolderId) {
  const targetFolder = newFolderId && newFolderId !== '__draft__' ? newFolderId : null;
  if (targetFolder && !data.notes.folders.some((f) => f.id === targetFolder)) {
    throw new OrbitError('目标目录不存在', 'NOT_FOUND', 404);
  }
  const newDir = computeBundleDir(data, paths, targetFolder, note.title, note.id);
  const oldAbs = bundleAbs(paths, note);
  const newAbs = path.join(paths.notesDir, ...newDir.split('/'));
  movePhysicalDir(oldAbs, newAbs);
  note.folderId = targetFolder;
  note.bundleDir = newDir;
  note.updatedAt = new Date().toISOString();
  clearContentCache(note.id);
}

export async function updateNote(id, patch = {}) {
  const paths = currentPaths();
  const config = currentConfig();
  return updateDomain('notes', (d) => {
    const note = d.notes.notes.find((n) => n.id === id);
    if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
    if (note.trashedAt) throw new OrbitError('回收站中的笔记需先还原', 'TRASHED', 409);
    const oldTitle = note.title;
    const oldFolderId = note.folderId;
    let title = patch.title !== undefined && String(patch.title).trim() ? safeTitle(patch.title) : oldTitle;
    const { raw, missing } = readNoteRaw(paths, note);
    if (patch.revision !== undefined && (missing || revisionOf(raw) !== patch.revision)) {
      if (typeof patch.content !== 'string') throw new OrbitError('原文件已变化，请重新打开', 'NOTE_CONFLICT', 409);
      const copy = createNoteInData(d, paths, {
        title: `冲突副本 · ${title}`,
        content: patch.content,
        tags: patch.tags ?? note.tags,
        series: patch.series ?? note.series,
        seriesOrder: patch.seriesOrder ?? note.seriesOrder,
      }, config);
      return { conflict: true, note: copy, content: patch.content, revision: revisionOf(readNoteRaw(paths, copy).raw) };
    }
    const currentBody = parseNoteMarkdown(raw).body;
    const content = patch.content !== undefined ? String(patch.content) : currentBody;
    const contentChanged = content !== currentBody;

    // Move folder first if requested (uses old title for bundle dir, then renamed below).
    if (patch.folderId !== undefined) {
      const target = patch.folderId === '__draft__' ? null : patch.folderId || null;
      if (target !== note.folderId) moveNoteToFolder(d, paths, note, target);
    }
    if (patch.series !== undefined) note.series = typeof patch.series === 'string' ? patch.series.trim() : '';
    if (patch.seriesOrder !== undefined) {
      const n = Number(patch.seriesOrder);
      note.seriesOrder = Number.isInteger(n) && n > 0 ? n : null;
    }
    if (patch.tags !== undefined) note.tags = normalizeTags(patch.tags);
    if (patch.keywords !== undefined) note.keywords = ensureStringArray(patch.keywords).slice(0, 12);
    if (patch.pinned !== undefined) note.pinned = patch.pinned === true;
    if (patch.isPublic !== undefined) note.isPublic = patch.isPublic === true;
    if (patch.linkedBookmarkIds !== undefined) note.linkedBookmarkIds = ensureStringArray(patch.linkedBookmarkIds);
    if (patch.linkedTaskIds !== undefined) note.linkedTaskIds = ensureStringArray(patch.linkedTaskIds);
    if (patch.excerpt !== undefined) note.excerpt = String(patch.excerpt).slice(0, 240);

    // Title change: physical rename + wiki-link rewrite across the vault.
    if (title !== oldTitle) {
      const oldAbs = bundleAbs(paths, note);
      const newDir = computeBundleDir(d, paths, note.folderId, title, note.id);
      const newAbs = path.join(paths.notesDir, ...newDir.split('/'));
      movePhysicalDir(oldAbs, newAbs);
      note.title = title;
      note.bundleDir = newDir;
      renameLinksAcrossNotes(d, paths, oldTitle, title, note.id, config);
      clearContentCache(note.id);
    } else if (patch.title !== undefined) {
      note.title = title;
    }

    if (contentChanged) {
      snapshotIfEnabled(paths, note, config);
      note.updatedAt = new Date().toISOString();
      if (patch.excerpt === undefined) refreshBodyDerived(note, content, config);
    } else if (title !== oldTitle || patch.folderId !== undefined || patch.updatedAt) {
      note.updatedAt = new Date().toISOString();
    }

    writeNoteFile(paths, note, content);
    const mocChanged = syncAffectedMocs(d, paths, [oldFolderId, note.folderId]);
    const savedRaw = readNoteRaw(paths, note).raw;
    return {
      note,
      content: note.folderIndex ? parseNoteMarkdown(savedRaw).body : content,
      revision: revisionOf(savedRaw),
      refreshRequired: mocChanged || title !== oldTitle || oldFolderId !== note.folderId,
      renamedFrom: title !== oldTitle ? oldTitle : null,
      renamedTo: title !== oldTitle ? title : null,
    };
  });
}

export async function deleteNote(id, { permanent = false } = {}) {
  const paths = currentPaths();
  return updateDomains(['notes', 'bookmarks', 'tasks'], (d) => {
    const note = d.notes.notes.find((n) => n.id === id);
    if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
    if (permanent || note.trashedAt) {
      try {
        fs.rmSync(bundleAbs(paths, note), { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      d.notes.notes = d.notes.notes.filter((n) => n.id !== id);
      for (const bm of d.bookmarks.bookmarks) {
        if (bm.linkedNoteIds?.includes(id)) bm.linkedNoteIds = bm.linkedNoteIds.filter((x) => x !== id);
      }
      for (const t of d.tasks.tasks) {
        if (t.linkedNoteIds?.includes(id)) t.linkedNoteIds = t.linkedNoteIds.filter((x) => x !== id);
      }
      clearContentCache(id);
      if (note.folderId && note.folderId !== '__trash__') syncAffectedMocs(d, paths, [note.folderId]);
      return { id, permanent: true };
    }
    const previous = note.folderId && note.folderId !== '__trash__' ? note.folderId : note.previousFolderId || null;
    const trashAbs = path.join(paths.notesDir, '.trash', note.id);
    movePhysicalDir(bundleAbs(paths, note), trashAbs);
    note.previousFolderId = previous;
    note.folderId = '__trash__';
    note.trashedAt = new Date().toISOString();
    note.updatedAt = note.trashedAt;
    clearContentCache(id);
    syncAffectedMocs(d, paths, [previous]);
    return { id, permanent: false };
  });
}

export async function restoreNote(id) {
  const paths = currentPaths();
  return updateDomain('notes', (d) => {
    const note = d.notes.notes.find((n) => n.id === id);
    if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
    if (!note.trashedAt) return { note };
    let target = note.previousFolderId || null;
    if (target && !d.notes.folders.some((f) => f.id === target)) target = null;
    const newDir = computeBundleDir(d, paths, target, note.title, note.id);
    const from = bundleAbs(paths, note);
    const to = path.join(paths.notesDir, ...newDir.split('/'));
    movePhysicalDir(from, to);
    note.folderId = target;
    note.bundleDir = newDir;
    note.trashedAt = null;
    note.previousFolderId = null;
    note.updatedAt = new Date().toISOString();
    clearContentCache(note.id);
    syncAffectedMocs(d, paths, [target]);
    return { note };
  });
}

export async function emptyTrash() {
  const paths = currentPaths();
  return updateDomain('notes', (d) => {
    const trashed = d.notes.notes.filter((n) => n.trashedAt);
    for (const n of trashed) {
      try {
        fs.rmSync(path.join(paths.notesDir, '.trash', n.id), { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      clearContentCache(n.id);
    }
    d.notes.notes = d.notes.notes.filter((n) => !n.trashedAt);
    return { removed: trashed.length };
  });
}

export async function emptyDrafts() {
  const paths = currentPaths();
  return updateDomain('notes', (d) => {
    const drafts = d.notes.notes.filter((n) => !n.trashedAt && !n.folderIndex && !n.folderId);
    const now = new Date().toISOString();
    const ids = [];
    for (const note of drafts) {
      const trashAbs = path.join(paths.notesDir, '.trash', note.id);
      movePhysicalDir(bundleAbs(paths, note), trashAbs);
      note.previousFolderId = null;
      note.folderId = '__trash__';
      note.trashedAt = now;
      note.updatedAt = now;
      clearContentCache(note.id);
      ids.push(note.id);
    }
    return { moved: drafts.length, ids };
  });
}

/* ------------------------------- Folders -------------------------------- */

function folderParent(data, folderId) {
  if (!folderId) return [];
  const out = [];
  const seen = new Set();
  let cur = folderId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    out.unshift(cur);
    const f = data.notes.folders.find((x) => x.id === cur);
    cur = f?.parentId || null;
  }
  return out;
}

function ensureFolderRecord(data, name, parentId) {
  const clean = safeTitle(name);
  const existing = data.notes.folders.find(
    (f) => (f.parentId || null) === (parentId || null) && String(f.name).toLowerCase() === clean.toLowerCase(),
  );
  if (existing) return existing;
  const now = new Date().toISOString();
  const siblings = data.notes.folders.filter((f) => (f.parentId || null) === (parentId || null));
  const folder = {
    id: newId(),
    name: clean,
    parentId: parentId || null,
    color: '',
    indexNoteId: null,
    order: siblings.reduce((m, f) => Math.max(m, f.order ?? 0), -1) + 1,
    createdAt: now,
  };
  data.notes.folders.push(folder);
  return folder;
}

function createFolderInData(data, paths, input = {}) {
  const name = safeTitle(input.name || '新建目录');
  const parentId = input.parentId || null;
  if (parentId && !data.notes.folders.some((f) => f.id === parentId)) {
    throw new OrbitError('父目录不存在', 'NOT_FOUND', 404);
  }
  const duplicate = data.notes.folders.find(
    (f) => (f.parentId || null) === parentId && String(f.name).toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) throw new OrbitError('同级目录已存在同名目录', 'CONFLICT', 409);
  const siblings = data.notes.folders.filter((f) => (f.parentId || null) === parentId);
  const folder = {
    id: newId(),
    name,
    parentId,
    color: typeof input.color === 'string' ? input.color : '',
    indexNoteId: null,
    order: siblings.reduce((m, f) => Math.max(m, f.order ?? 0), -1) + 1,
    createdAt: new Date().toISOString(),
  };
  data.notes.folders.push(folder);
  ensureFolderIndexInData(data, paths, folder.id);
  syncAffectedMocs(data, paths, [folder.id]);
  return folder;
}

export async function createFolder(input = {}) {
  const paths = currentPaths();
  return updateDomain('notes', (d) => createFolderInData(d, paths, input));
}

export async function updateFolder(id, patch = {}) {
  const paths = currentPaths();
  const config = currentConfig();
  return updateDomain('notes', (d) => {
    const folder = d.notes.folders.find((f) => f.id === id);
    if (!folder) throw new OrbitError('目录不存在', 'NOT_FOUND', 404);
    const oldRootAbs = path.join(paths.notesDir, ...folderNamesFor(d, folder.id));
    const oldAncestorIds = ancestorIds(d, folder.id);
    const oldParentId = folder.parentId;

    if (patch.name !== undefined) {
      const name = safeTitle(patch.name);
      if (!name) throw new OrbitError('目录名不能为空', 'BAD_REQUEST', 400);
      const duplicate = d.notes.folders.find(
        (f) =>
          f.id !== id &&
          (f.parentId || null) === (folder.parentId || null) &&
          String(f.name).toLowerCase() === name.toLowerCase(),
      );
      if (duplicate) throw new OrbitError('同级目录已存在同名目录', 'CONFLICT', 409);
      folder.name = name;
    }
    if (patch.parentId !== undefined) {
      const nextParent = patch.parentId || null;
      if (nextParent) {
        if (nextParent === id) throw new OrbitError('目录不能移动到自身', 'BAD_REQUEST', 400);
        if (!d.notes.folders.some((f) => f.id === nextParent)) throw new OrbitError('父目录不存在', 'NOT_FOUND', 404);
        if (collectDescendantFolderIds(d, id).has(nextParent)) {
          throw new OrbitError('目录不能移动到自己的子目录', 'BAD_REQUEST', 400);
        }
        const siblings = d.notes.folders.filter((f) => (f.parentId || null) === nextParent && f.id !== id);
        const dup = siblings.find((f) => String(f.name).toLowerCase() === folder.name.toLowerCase());
        if (dup) throw new OrbitError('目标目录下已存在同名目录', 'CONFLICT', 409);
      }
      folder.parentId = nextParent;
      folder.order = d.notes.folders
        .filter((f) => (f.parentId || null) === nextParent && f.id !== id)
        .reduce((m, f) => Math.max(m, f.order ?? 0), -1) + 1;
    }
    if (patch.color !== undefined) folder.color = typeof patch.color === 'string' ? patch.color : '';
    if (patch.order !== undefined && Number.isFinite(Number(patch.order))) folder.order = Number(patch.order);
    if (patch.icon !== undefined) folder.icon = String(patch.icon || '');

    // MOC title follows folder name
    const moc = folder.indexNoteId ? d.notes.notes.find((n) => n.id === folder.indexNoteId) : null;
    if (moc && patch.name !== undefined) {
      const oldMocTitle = moc.title;
      const newMocTitle = uniqueMocTitle(d, folder.id, `00-${folder.name} · 目录总览`, moc.id);
      if (newMocTitle !== oldMocTitle) {
        moc.title = newMocTitle;
        renameLinksAcrossNotes(d, paths, oldMocTitle, newMocTitle, moc.id, config);
      }
    }

    // Recompute physical bundle dirs for every note in the moved/renamed subtree.
    const subtree = collectDescendantFolderIds(d, folder.id);
    const affectedNotes = d.notes.notes.filter(
      (n) => !n.trashedAt && n.folderId && subtree.has(n.folderId),
    );
    for (const n of affectedNotes) {
      const newDir = computeBundleDir(d, paths, n.folderId, n.title, n.id);
      if (newDir !== n.bundleDir) {
        const fromAbs = path.join(paths.notesDir, ...String(n.bundleDir || '').split('/'));
        const toAbs = path.join(paths.notesDir, ...newDir.split('/'));
        movePhysicalDir(fromAbs, toAbs);
        n.bundleDir = newDir;
        clearContentCache(n.id);
      }
    }
    // Remove now-empty legacy directory tree (but never the notes root itself).
    const newRootAbs = path.join(paths.notesDir, ...folderNamesFor(d, folder.id));
    if (oldRootAbs !== newRootAbs || oldParentId !== folder.parentId) {
      pruneEmptyDirs(oldRootAbs, paths.notesDir);
    }
    pruneEmptyDirs(newRootAbs, paths.notesDir);

    const affected = new Set([...oldAncestorIds, ...ancestorIds(d, folder.id)]);
    for (const fid of affected) {
      if (fid === folder.id) continue;
      syncFolderIndexBody(d, paths, fid);
    }
    syncFolderIndexBody(d, paths, folder.id);
    return folder;
  });
}

export async function deleteFolder(id) {
  const paths = currentPaths();
  return updateDomain('notes', (d) => {
    const folder = d.notes.folders.find((f) => f.id === id);
    if (!folder) throw new OrbitError('目录不存在', 'NOT_FOUND', 404);
    const children = d.notes.folders.filter((f) => f.parentId === id);
    if (children.length > 0) throw new OrbitError('请先移动或删除子目录', 'HAS_CHILDREN', 409);
    const parentId = folder.parentId || null;
    // Resolve the physical folder path BEFORE removing the record — afterwards
    // folderNamesFor() would fall back to the drafts directory and delete it.
    const oldFolderAbs = path.join(paths.notesDir, ...folderNamesFor(d, id));
    const notesInFolder = d.notes.notes.filter((n) => n.folderId === id);
    let moved = 0;
    let removedMocs = 0;
    for (const n of notesInFolder) {
      if (n.folderIndex) {
        try {
          fs.rmSync(bundleAbs(paths, n), { recursive: true, force: true });
        } catch {
          /* ignore */
        }
        clearContentCache(n.id);
        removedMocs += 1;
        continue;
      }
      if (n.trashedAt) continue;
      const newDir = computeBundleDir(d, paths, null, n.title, n.id);
      movePhysicalDir(bundleAbs(paths, n), path.join(paths.notesDir, ...newDir.split('/')));
      n.folderId = null;
      n.bundleDir = newDir;
      n.updatedAt = new Date().toISOString();
      clearContentCache(n.id);
      moved += 1;
    }
    d.notes.notes = d.notes.notes.filter((n) => n.folderId !== id);
    d.notes.folders = d.notes.folders.filter((f) => f.id !== id);
    try {
      fs.rmSync(oldFolderAbs, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    syncAffectedMocs(d, paths, [parentId]);
    return { id, movedToDraft: moved, removedMocs };
  });
}

export async function ensureFolderIndex(folderId) {
  const paths = currentPaths();
  return updateDomain('notes', (d) => {
    const result = ensureFolderIndexInData(d, paths, folderId);
    syncAffectedMocs(d, paths, [folderId]);
    return result;
  });
}

/* ------------------------------- Queries -------------------------------- */

function matchesFolder(data, note, folderId) {
  if (!folderId) return true;
  if (folderId === '__draft__') return !note.folderId;
  if (folderId === '__trash__') return !!note.trashedAt;
  const ids = collectDescendantFolderIds(data, folderId);
  return note.folderId && ids.has(note.folderId);
}

export async function listNotes(opts = {}) {
  const { q = '', folderId = '', tag = '', series = '', includeMoc = false, includeTrash = false, limit, offset = 0 } = opts;
  const paths = currentPaths();
  if (!fs.existsSync(paths.files.notesMetadata) || !readDataSync().notes.notes.length) {
    // metadata.yaml is a rebuildable cache
    if (!fs.existsSync(paths.files.notesMetadata)) {
      await rebuildNotesIndexFromDisk({ allowEmpty: true });
    }
  }
  const data = readDataSync();
  let notes;
  const query = String(q || '').trim();
  if (query) {
    const parsed = parseQuery(query);
    if (includeTrash && !parsed.include.is.includes('trash')) parsed.include.is.push('trash');
    const byId = new Map(data.notes.notes.map((n) => [n.id, n]));
    notes = searchNotesEngine(parsed, data, (id) => getNoteContentCached(byId.get(id), paths)).map((r) => r.item);
    if (!includeMoc) notes = notes.filter((n) => !n.folderIndex);
    if (includeTrash) notes = notes.filter((n) => !!n.trashedAt);
  } else {
    notes = data.notes.notes.filter((n) => {
      if (!includeTrash && n.trashedAt) return false;
      if (includeTrash && !n.trashedAt) return false;
      if (!includeMoc && n.folderIndex) return false;
      if (!matchesFolder(data, n, folderId)) return false;
      return true;
    });
  }
  if (folderId) notes = notes.filter((n) => matchesFolder(data, n, folderId));
  if (tag) {
    const t = String(tag).toLowerCase();
    notes = notes.filter((n) => (n.tags || []).some((x) => String(x).toLowerCase() === t));
  }
  if (series) {
    const s = String(series).toLowerCase();
    notes = notes.filter((n) => String(n.series || '').toLowerCase() === s);
  }
  if (!query) notes = [...notes].sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
  });
  const total = notes.length;
  const sliced = limit != null ? notes.slice(offset, offset + Number(limit)) : notes.slice(offset);
  return { notes: sliced, total };
}

export function listFolders() {
  const data = readDataSync();
  return { folders: data.notes.folders, totalNotes: data.notes.notes.filter((n) => !n.trashedAt).length };
}

export function listTags() {
  const data = readDataSync();
  const counts = new Map();
  for (const n of data.notes.notes) {
    if (n.trashedAt) continue;
    for (const t of n.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
  }
  return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
}

export async function backlinks(id) {
  const data = readDataSync();
  const paths = currentPaths();
  const target = data.notes.notes.find((n) => n.id === id);
  if (!target) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const out = [];
  const esc = escapeRegExp(target.title);
  const re = new RegExp(`\\[\\[${esc}(?=(?:#|\\||\\]\\]))`, 'i');
  for (const n of data.notes.notes) {
    if (n.id === id || n.trashedAt) continue;
    const body = getNoteContentCached(n, paths);
    if (!re.test(body)) continue;
    const line = body.split('\n').find((l) => re.test(l)) || body;
    out.push({ noteId: n.id, title: n.title, folderId: n.folderId, excerpt: line.trim().slice(0, 180) });
  }
  return { backlinks: out, total: out.length };
}

export async function exportNote(id) {
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const { raw } = readNoteRaw(pathsOf(), note);
  if (raw) return { filename: `${safeTitle(note.title)}.md`, markdown: raw };
  const body = getNoteContentCached(note);
  return { filename: `${safeTitle(note.title)}.md`, markdown: serializeNoteMarkdown(note, body) };
}

function pathsOf() {
  return currentPaths();
}

export function getCachedNoteRefs() {
  const data = readDataSync();
  return data.notes.notes;
}

/* ----------------------------- Daily / Import --------------------------- */

export function todayLocal(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DAILY_TEMPLATE = (date) => `# ${date}

## 今日重点
- 

## 进展
- 

## 灵感与随想
- 

## 明日计划
- 
`;

function findDailyFolder(data) {
  return data.notes.folders.find((f) => /^(06|07)-daily$/i.test(f.name) || f.name === '日记');
}

export async function dailyNote(dateStr) {
  const paths = currentPaths();
  const date = dateStr || todayLocal();
  return updateDomains(['notes', 'tasks'], (d) => {
    let folder = findDailyFolder(d);
    if (!folder) {
      folder = createFolderInData(d, paths, { name: '06-Daily' });
    }
    let note = d.notes.notes.find(
      (n) => !n.trashedAt && n.folderId === folder.id && (n.title === date || n.title === `Daily ${date}`),
    );
    let created = false;
    const today = todayLocal();
    const relevantTasks = d.tasks.tasks.filter(
      (t) => t.status !== 'done' && t.dueDate && t.dueDate <= today,
    );
    if (!note) {
      const taskLines = relevantTasks.length
        ? relevantTasks.map((t) => `- [ ] ${t.title}`).join('\n')
        : '- （今天没有到期任务）';
      const content = `${DAILY_TEMPLATE(date)}\n## 今日任务\n${taskLines}\n`;
      note = createNoteInData(d, paths, {
        title: date,
        folderId: folder.id,
        content,
        tags: ['daily'],
        linkedTaskIds: relevantTasks.map((t) => t.id),
      });
      created = true;
      syncAffectedMocs(d, paths, [folder.id]);
    }
    for (const t of relevantTasks) {
      if (!Array.isArray(t.linkedNoteIds)) t.linkedNoteIds = [];
      if (!t.linkedNoteIds.includes(note.id)) t.linkedNoteIds.push(note.id);
    }
    return { note, created, folderId: folder.id };
  });
}

export async function importMarkdown(files = [], folderId = null) {
  const paths = currentPaths();
  const config = currentConfig();
  return updateDomain('notes', (d) => {
    const created = [];
    for (const file of files) {
      const raw = String(file?.content ?? '');
      const { frontmatter: fm, body } = parseNoteMarkdown(raw);
      const fallbackTitle = path.basename(String(file?.name || '未命名'), path.extname(String(file?.name || '')));
      const note = createNoteInData(
        d,
        paths,
        {
          title: fm.title || fallbackTitle || '未命名笔记',
          folderId: folderId || null,
          content: body,
          tags: fm.tags,
          keywords: fm.keywords,
          series: fm.series,
          seriesOrder: fm.seriesOrder,
          pinned: fm.pinned,
          isPublic: fm.public === true || fm.isPublic === true,
          linkedBookmarkIds: fm.linkedBookmarkIds,
          linkedTaskIds: fm.linkedTaskIds,
          excerpt: fm.excerpt,
        },
        config,
      );
      created.push(note);
    }
    syncAffectedMocs(d, paths, [folderId]);
    return { notes: created, count: created.length };
  });
}

/* ----------------------------- History API ------------------------------ */

function historyDir(paths, note) {
  return path.join(bundleAbs(paths, note), '.history');
}

export async function listNoteHistory(id) {
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const dir = historyDir(currentPaths(), note);
  if (!fs.existsSync(dir)) return { snapshots: [] };
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, size: st.size, createdAt: st.mtime.toISOString() };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return { snapshots: files };
}

export async function readNoteHistory(id, name) {
  const safe = safeAssetRelPath(name);
  if (!safe.ok || safe.relPath.includes('/')) throw new OrbitError('快照名非法', 'BAD_REQUEST', 400);
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const file = path.join(historyDir(currentPaths(), note), safe.relPath);
  if (!fs.existsSync(file)) throw new OrbitError('快照不存在', 'NOT_FOUND', 404);
  return { name: safe.relPath, markdown: fs.readFileSync(file, 'utf8') };
}

export async function createNoteSnapshot(id) {
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const file = snapshotIfEnabled(currentPaths(), note, currentConfig(), true);
  return { created: !!file, name: file ? path.basename(file) : null };
}

export async function restoreNoteHistory(id, name) {
  const paths = currentPaths();
  const config = currentConfig();
  const { markdown } = await readNoteHistory(id, name);
  const { frontmatter, body } = parseNoteMarkdown(markdown);
  const data = readDataSync();
  const existing = data.notes.notes.find((n) => n.id === id);
  if (!existing) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  return updateDomain('notes', (d) => {
    const note = d.notes.notes.find((n) => n.id === id);
    snapshotIfEnabled(paths, note, config, true);
    const healed = noteFromFrontmatter(frontmatter, note);
    for (const f of HEAL_FIELDS) {
      if (f === 'excerpt' || f === 'keywords' || f === 'updatedAt') continue;
      note[f] = healed[f];
    }
    note.updatedAt = new Date().toISOString();
    refreshBodyDerived(note, body, config);
    writeNoteFile(paths, note, body);
    syncAffectedMocs(d, paths, [note.folderId]);
    return { note, content: body };
  });
}

export async function cleanupAllHistory() {
  const paths = currentPaths();
  let removed = 0;
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const p = path.join(dir, e.name);
      if (e.name === '.history') {
        removed += 1;
        fs.rmSync(p, { recursive: true, force: true });
      } else if (!['.trash', 'assets', '.git'].includes(e.name)) {
        walk(p);
      }
    }
  };
  walk(paths.notesDir);
  return { dirsRemoved: removed };
}

/* ----------------------------- Note assets ------------------------------ */

function noteAssetsDir(paths, note) {
  return path.join(bundleAbs(paths, note), 'assets');
}

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'asset'));
  const cleaned = base.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120);
  return cleaned || 'asset';
}

export function assetDescriptor(noteId, filename, stat) {
  return {
    filename,
    name: filename,
    relPath: `./assets/${filename}`,
    relativePath: `assets/${filename}`,
    url: `/api/notes/${noteId}/assets/${encodeURIComponent(filename)}`,
    previewUrl: `/api/notes/${noteId}/assets/${encodeURIComponent(filename)}`,
    size: stat?.size ?? 0,
    mtimeMs: stat?.mtimeMs ?? 0,
    updatedAt: stat ? stat.mtime.toISOString() : null,
  };
}

export async function listNoteAssets(id) {
  const paths = currentPaths();
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const dir = noteAssetsDir(paths, note);
  const assets = [];
  try {
    for (const de of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!de.isFile()) continue;
      const st = fs.statSync(path.join(dir, de.name));
      assets.push(assetDescriptor(id, de.name, st));
    }
  } catch {
    /* no assets dir yet */
  }
  assets.sort((a, b) => a.filename.localeCompare(b.filename));
  return { assets, total: assets.length };
}

export async function saveNoteAsset(id, filename, buffer) {
  const paths = currentPaths();
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  if (!buffer || !buffer.length) throw new OrbitError('文件内容为空', 'BAD_REQUEST', 400);
  if (buffer.length > 25 * 1024 * 1024) throw new OrbitError('附件超过 25MB 限制', 'PAYLOAD_TOO_LARGE', 413);
  const dir = noteAssetsDir(paths, note);
  fs.mkdirSync(dir, { recursive: true });
  let name = sanitizeFilename(filename);
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let i = 2;
  while (fs.existsSync(path.join(dir, name))) {
    name = `${stem}-${i}${ext}`;
    i += 1;
  }
  const file = path.join(dir, name);
  fs.writeFileSync(file, buffer);
  markInternalWrite();
  return assetDescriptor(id, name, fs.statSync(file));
}

export async function deleteNoteAsset(id, filename) {
  const paths = currentPaths();
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const safe = safeAssetRelPath(filename);
  if (!safe.ok || safe.relPath.includes('/')) throw new OrbitError('附件名非法', 'BAD_REQUEST', 400);
  const file = path.join(noteAssetsDir(paths, note), safe.relPath);
  if (!fs.existsSync(file)) throw new OrbitError('附件不存在', 'NOT_FOUND', 404);
  fs.rmSync(file, { force: true });
  return { deleted: safe.relPath };
}

export function resolveNoteAssetFile(id, filename) {
  const paths = currentPaths();
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) return null;
  const safe = safeAssetRelPath(filename);
  if (!safe.ok || safe.relPath.includes('/')) return null;
  const file = path.join(noteAssetsDir(paths, note), safe.relPath);
  const base = path.resolve(noteAssetsDir(paths, note));
  const resolved = path.resolve(file);
  if (!resolved.startsWith(base + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

/* ------------------------- Disk scan / rebuild -------------------------- */

const IGNORED_DIRS = new Set(['.trash', '.history', '.git', 'node_modules', 'assets']);

function writeFrontmatterIfMissing(paths, note, fm, body) {
  if (fm.id && fm.title && fm.createdAt && fm.updatedAt) return false;
  writeNoteFile(paths, note, body);
  return true;
}

export async function rebuildNotesIndexFromDisk(opts = {}) {
  const paths = currentPaths();
  const config = currentConfig();
  return updateDomain('notes', (d) => {
    const now = new Date().toISOString();
    const existingByDir = new Map();
    const existingById = new Map();
    for (const n of d.notes.notes) {
      existingById.set(n.id, n);
      if (!n.trashedAt && n.bundleDir) existingByDir.set(n.bundleDir, n);
    }
    const prevFolderIds = new Set(d.notes.folders.map((f) => f.id));
    const seenIds = new Set();
    const found = [];
    const changedNoteIds = [];
    let added = 0;
    let updated = 0;
    let repaired = 0;
    let barePromoted = 0;
    let mocsSynced = 0;

    const ensureFoldersForParts = (parts) => {
      let parentId = null;
      for (const part of parts) {
        const clean = safeTitle(part);
        let folder = d.notes.folders.find(
          (f) => (f.parentId || null) === parentId && String(f.name).toLowerCase() === clean.toLowerCase(),
        );
        if (!folder) {
          const siblings = d.notes.folders.filter((f) => (f.parentId || null) === parentId);
          folder = {
            id: newId(),
            name: clean,
            parentId,
            color: '',
            indexNoteId: null,
            order: siblings.reduce((m, f) => Math.max(m, f.order ?? 0), -1) + 1,
            createdAt: now,
          };
          d.notes.folders.push(folder);
        }
        parentId = folder.id;
      }
      return parentId;
    };

    const processBundle = (absDir, relParts) => {
      const indexFile = path.join(absDir, 'index.md');
      let raw;
      try {
        raw = fs.readFileSync(indexFile, 'utf8');
      } catch {
        return;
      }
      const { frontmatter: fm, body } = parseNoteMarkdown(raw);
      const folderParts = relParts.slice(0, -1);
      const isDraftDir = folderParts.length === 1 && folderParts[0] === '草稿箱';
      if (isDraftDir && fm.folderIndex === true) {
        try {
          fs.rmSync(absDir, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
        return;
      }
      const folderId = folderParts.length && !isDraftDir ? ensureFoldersForParts(folderParts) : null;
      const bundleDir = relPosix(...relParts);
      let note = (fm.id && existingById.get(String(fm.id))) || existingByDir.get(bundleDir);
      if (note && fm.id && note.id !== String(fm.id) && seenIds.has(String(fm.id))) note = null;
      if (!note) {
        note = {
          id: newId(),
          folderId,
          previousFolderId: null,
          trashedAt: null,
          title: '',
          bundleDir,
          excerpt: '',
          tags: [],
          keywords: [],
          series: '',
          seriesOrder: null,
          pinned: false,
          isPublic: false,
          folderIndex: false,
          linkedBookmarkIds: [],
          linkedTaskIds: [],
          createdAt: now,
          updatedAt: now,
        };
      }
      if (note.id && seenIds.has(note.id)) {
        note = { ...note, id: newId() };
      }
      const h1Fallback = (/^#\s+(.+?)\s*$/m.exec(body) || [])[1] || '';
      const healed = noteFromFrontmatter(fm, {
        ...note,
        id: note.id,
        title:
          typeof fm.title === 'string' && fm.title.trim()
            ? fm.title.trim()
            : note.title || String(h1Fallback).trim() || path.basename(absDir),
      });
      const prevNote = existingById.get(note.id) || existingByDir.get(bundleDir) || null;
      const mtimeMs = statMtime(indexFile);
      const isFolderIndex = fm.folderIndex === true || healed.folderIndex === true;
      const nextExcerpt = isFolderIndex
        ? makeExcerpt(body.replace(MOC_BLOCK_RE, ' '), 220) || prevNote?.excerpt || healed.excerpt || ''
        : makeExcerpt(body, 220);
      const nextKeywords = extractKeywords(body, config.notes.maxKeywords);
      const prevUpdatedMs = prevNote?.updatedAt ? Date.parse(prevNote.updatedAt) || 0 : 0;
      const externallyModified =
        !!prevNote &&
        ((mtimeMs && prevUpdatedMs && mtimeMs > prevUpdatedMs + 50) ||
          nextExcerpt !== (prevNote.excerpt || '') ||
          JSON.stringify(nextKeywords) !== JSON.stringify(prevNote.keywords || []) ||
          healed.title !== prevNote.title ||
          JSON.stringify(healed.tags || []) !== JSON.stringify(prevNote.tags || []) ||
          healed.folderId !== prevNote.folderId ||
          healed.bundleDir !== prevNote.bundleDir);
      if (!healed.createdAt) healed.createdAt = new Date(mtimeMs || Date.now()).toISOString();
      if (!healed.updatedAt) healed.updatedAt = new Date(mtimeMs || Date.now()).toISOString();
      if (externallyModified && mtimeMs > prevUpdatedMs + 50) {
        healed.updatedAt = new Date(mtimeMs).toISOString();
      } else if (prevNote?.updatedAt) {
        const healedUpdatedMs = Date.parse(healed.updatedAt) || 0;
        if (prevUpdatedMs && healedUpdatedMs && Math.abs(healedUpdatedMs - prevUpdatedMs) <= 50) {
          healed.updatedAt = prevNote.updatedAt;
        }
      }
      healed.excerpt = nextExcerpt;
      healed.keywords = nextKeywords;
      healed.folderId = folderId;
      healed.bundleDir = bundleDir;
      healed.folderIndex = isFolderIndex;
      healed.trashedAt = null;
      healed.previousFolderId = null;
      if (!fm.id || !fm.title || !fm.createdAt || !fm.updatedAt) {
        writeNoteFile(paths, healed, body);
        repaired += 1;
      }
      clearContentCache(healed.id);
      seenIds.add(healed.id);
      const idx = d.notes.notes.findIndex((n) => n.id === healed.id);
      if (idx >= 0) {
        d.notes.notes[idx] = healed;
        if (externallyModified) {
          updated += 1;
          changedNoteIds.push(healed.id);
        }
      } else {
        d.notes.notes.push(healed);
        added += 1;
        changedNoteIds.push(healed.id);
      }
      if (healed.folderIndex && folderId) {
        const folder = d.notes.folders.find((f) => f.id === folderId);
        if (folder) folder.indexNoteId = healed.id;
      }
      found.push(healed.id);
      return healed;
    };

    const walk = (absDir, relParts) => {
      let entries = [];
      try {
        entries = fs.readdirSync(absDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name.startsWith('metadata.yaml')) continue;
        const abs = path.join(absDir, entry.name);
        if (entry.isFile()) {
          if (entry.name.toLowerCase().endsWith('.md') && entry.name.toLowerCase() !== 'index.md') {
            // Promote a bare markdown file into a Page Bundle.
            const base = path.basename(entry.name, path.extname(entry.name));
            const targetDir = path.join(absDir, safeTitle(base));
            const targetIndex = path.join(targetDir, 'index.md');
            try {
              if (!fs.existsSync(targetIndex)) {
                fs.mkdirSync(targetDir, { recursive: true });
                fs.renameSync(abs, targetIndex);
                barePromoted += 1;
                processBundle(targetDir, [...relParts, safeTitle(base)]);
              } else {
                // Move into an unused sibling bundle name
                let i = 2;
                let altDir = targetDir;
                while (fs.existsSync(path.join(altDir, 'index.md'))) {
                  altDir = path.join(absDir, `${safeTitle(base)}-${i}`);
                  i += 1;
                }
                fs.mkdirSync(altDir, { recursive: true });
                fs.renameSync(abs, path.join(altDir, 'index.md'));
                barePromoted += 1;
                processBundle(altDir, [...relParts, path.basename(altDir)]);
              }
            } catch {
              /* ignore unreadable file */
            }
          }
          continue;
        }
        if (!entry.isDirectory()) continue;
        if (IGNORED_DIRS.has(entry.name)) continue;
        if (fs.existsSync(path.join(abs, 'index.md'))) {
          processBundle(abs, [...relParts, entry.name]);
        } else {
          walk(abs, [...relParts, entry.name]);
        }
      }
    };
    walk(paths.notesDir, []);

    // Remove metadata for notes whose files vanished (trash entries keep their .trash dir).
    let removed = 0;
    const keepIds = new Set([...seenIds]);
    for (const n of d.notes.notes) {
      if (!n.trashedAt) continue;
      const trashAbs = path.join(paths.notesDir, '.trash', n.id);
      if (fs.existsSync(path.join(trashAbs, 'index.md'))) keepIds.add(n.id);
    }
    const before = d.notes.notes.length;
    if (found.length === 0 && before >= 3 && !opts.allowEmpty) {
      throw new OrbitError('磁盘扫描未发现任何笔记，已中止重建以防误删（可显式 allowEmpty）', 'SCAN_GUARD', 409);
    }
    d.notes.notes = d.notes.notes.filter((n) => {
      if (keepIds.has(n.id)) return true;
      removed += 1;
      return false;
    });

    // Heal any bogus top-level real folder named '草稿箱' left over from older rescans.
    const bogusDraftFolderIds = new Set(
      d.notes.folders
        .filter((f) => !f.parentId && f.name === '草稿箱' && !d.notes.folders.some((c) => c.parentId === f.id))
        .map((f) => f.id),
    );
    if (bogusDraftFolderIds.size > 0) {
      for (const n of d.notes.notes) {
        if (bogusDraftFolderIds.has(n.folderId) && !n.trashedAt) n.folderId = null;
      }
      d.notes.notes = d.notes.notes.filter((n) => !(n.folderIndex && (!n.folderId || bogusDraftFolderIds.has(n.folderId))));
      d.notes.folders = d.notes.folders.filter((f) => !bogusDraftFolderIds.has(f.id));
    }

    // Auto-create MOCs for folders and refresh all controlled blocks.
    const folderIds = d.notes.folders.map((f) => f.id);
    for (const fid of folderIds) {
      const folder = d.notes.folders.find((f) => f.id === fid);
      if (!folder) continue;
      if (!folder.indexNoteId || !d.notes.notes.some((n) => n.id === folder.indexNoteId)) {
        const res = ensureFolderIndexInData(d, paths, fid);
        if (res?.created) mocsSynced += 1;
      }
    }
    for (const fid of folderIds) {
      if (syncFolderIndexBody(d, paths, fid)) mocsSynced += 1;
    }

    const nextFolderIds = new Set(d.notes.folders.map((f) => f.id));
    let foldersChanged = bogusDraftFolderIds.size;
    for (const id of nextFolderIds) if (!prevFolderIds.has(id)) foldersChanged += 1;
    for (const id of prevFolderIds) if (!nextFolderIds.has(id)) foldersChanged += 1;

    return {
      notes: d.notes.notes.filter((n) => !n.trashedAt).length,
      folders: d.notes.folders.length,
      added,
      updated,
      removed,
      repaired,
      barePromoted,
      mocsSynced,
      foldersChanged,
      changedNoteIds,
      recovered: true,
    };
  }, { skipEchoShield: true });
}

/**
 * Rewrite bodies of notes for which replacer(body, note) returns a different
 * string. Used by the asset library to keep Markdown references in sync after
 * rename / WebP replacement.
 */
export function rewriteNoteBodiesWhere(data, paths, replacer) {
  const touched = [];
  for (const n of data.notes.notes) {
    if (n.trashedAt) continue;
    const body = getNoteContentCached(n, paths);
    const next = replacer(body, n);
    if (next === body) continue;
    n.updatedAt = new Date().toISOString();
    n.excerpt = makeExcerpt(next, 220);
    writeNoteFile(paths, n, next);
    touched.push(n.id);
  }
  return touched;
}

export function noteBundlePath(paths, note) {
  return bundleAbs(paths, note);
}

export function writeNoteBodyFile(paths, note, body) {
  writeNoteFile(paths, note, body);
}

/** Cheap count of files under a note's dedicated ./assets/ dir (for tree badges). */
export function countNoteAssets(note, paths = currentPaths()) {
  if (!note) return 0;
  try {
    const dir = path.join(bundleAbs(paths, note), 'assets');
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).length;
  } catch {
    return 0;
  }
}

/** Export a single note Page Bundle (index.md + ./assets/) as a ZIP archive. */
export async function exportNoteZip(id) {
  const data = readDataSync();
  const note = data.notes.notes.find((n) => n.id === id);
  if (!note) throw new OrbitError('笔记不存在', 'NOT_FOUND', 404);
  const root = bundleAbs(currentPaths(), note);
  const entries = [];
  const walk = (dir, rel) => {
    let items = [];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (item.name === '.history' || item.name.startsWith('.')) continue;
      const abs = path.join(dir, item.name);
      const next = rel ? `${rel}/${item.name}` : item.name;
      if (item.isDirectory()) walk(abs, next);
      else entries.push({ path: next, data: fs.readFileSync(abs) });
    }
  };
  walk(root, '');
  if (!entries.some((e) => e.path === 'index.md')) {
    entries.push({ path: 'index.md', data: Buffer.from(serializeNoteMarkdown(note, getNoteContentCached(note)), 'utf8') });
  }
  return { filename: `${safeTitle(note.title)}.zip`, buffer: createZip(entries) };
}

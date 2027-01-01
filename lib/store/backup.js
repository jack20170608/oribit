import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  currentConfig,
  currentPaths,
  readDataSync,
  updateDomains,
  flushPendingDiskWrites,
  resetStoreCache,
  bumpStoreVersion,
  withWriteLock,
  getStoreVersion,
  directorySizeBytes,
} from './core.js';
import { loadConfig, saveConfig, resolvePaths, ensureLayout, normalizeConfig, PROJECT_ROOT } from '../config.js';
import { HttpError } from '../errors.js';
import { parseYaml } from '../fs-safe.js';
import { restartWatcher } from '../notes-watcher.js';
import { createZip, extractZip } from '../zip.js';
import {
  getNoteContentCached,
  countNoteAssets,
  computeBundleDir,
  parseNoteMarkdown,
  serializeNoteMarkdown,
  writeNoteBodyFile,
  noteBundlePath,
} from './notes.js';
import { taskStats } from './tasks.js';

const APP_VERSION = '4.1.0';

export function computeEtag(value) {
  return `"${crypto.createHash('sha1').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex')}"`;
}

function todayStr(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function buildInsights(data = readDataSync()) {
  const notes = data.notes.notes.filter((n) => !n.trashedAt && !n.folderIndex);
  const publicNotes = notes.filter((n) => n.isPublic);
  const tasks = taskStats();
  const now = Date.now();
  const trend = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(now - i * 86400000);
    const day = todayStr(d);
    const count = notes.filter((n) => (n.updatedAt || '').slice(0, 10) === day).length;
    const created = notes.filter((n) => (n.createdAt || '').slice(0, 10) === day).length;
    trend.push({ date: day, updated: count, created });
  }
  const tagCounts = new Map();
  for (const n of notes) for (const t of n.tags || []) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  const seriesMap = new Map();
  for (const n of notes) {
    if (!n.series) continue;
    const key = String(n.series).trim().toLowerCase().replace(/\s+/g, '');
    if (!seriesMap.has(key)) seriesMap.set(key, { name: n.series, count: 0, completed: 0, publicCount: 0 });
    const s = seriesMap.get(key);
    s.count += 1;
    if (n.isPublic) s.publicCount += 1;
  }
  const folders = data.notes.folders.map((f) => ({
    id: f.id,
    name: f.name,
    parentId: f.parentId,
    color: f.color,
    noteCount: notes.filter((n) => n.folderId === f.id).length,
  }));
  const recentActivity = [
    ...notes.map((n) => ({ type: 'note', id: n.id, title: n.title, updatedAt: n.updatedAt })),
    ...data.bookmarks.bookmarks.map((b) => ({ type: 'bookmark', id: b.id, title: b.title, updatedAt: b.updatedAt })),
    ...data.tasks.tasks.map((t) => ({ type: 'task', id: t.id, title: t.title, updatedAt: t.updatedAt })),
    ...data.stickies.stickies.map((s) => ({ type: 'sticky', id: s.id, title: s.content.slice(0, 40), updatedAt: s.updatedAt })),
  ]
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
    .slice(0, 12);
  const words = notes.reduce((sum, n) => sum + (n.excerpt || '').split(/\s+/).filter(Boolean).length, 0);
  const paths = currentPaths();
  let diskBytes = 0;
  try {
    diskBytes = directorySizeBytes(paths.dataRoot);
  } catch {
    diskBytes = 0;
  }
  return {
    counts: {
      notes: notes.length,
      publicNotes: publicNotes.length,
      pinnedNotes: notes.filter((n) => n.pinned).length,
      folders: data.notes.folders.length,
      bookmarks: data.bookmarks.bookmarks.length,
      bookmarkGroups: data.bookmarks.groups.length,
      tasks: data.tasks.tasks.length,
      tasksOpen: tasks.open,
      tasksDone: tasks.done,
      tasksOverdue: tasks.overdue,
      stickies: data.stickies.stickies.length,
      stickiesPublic: data.stickies.stickies.filter((s) => s.isPublic).length,
      contacts: data.contacts.contacts.length,
      assets: data.assets.assets.length,
      series: seriesMap.size,
      words,
      diskBytes,
    },
    trend,
    tags: [...tagCounts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count),
    series: [...seriesMap.values()].sort((a, b) => b.count - a.count),
    folders,
    recentActivity,
    tasks,
  };
}

/** Aggregate payload for the main workbench (GET /api/workbench). */
export function buildWorkbench({ full = false, compact = false } = {}) {
  const data = readDataSync();
  const config = loadConfig();
  const paths = currentPaths();
  const pageSize = config.bookmarks.pageSize;
  const allBookmarks = data.bookmarks.bookmarks;
  const bookmarks = full ? allBookmarks : allBookmarks.slice(0, pageSize);
  return {
    storeVersion: getStoreVersion(),
    ...(!compact && { generatedAt: new Date().toISOString() }),
    config,
    resolvedPaths: { dataRoot: paths.dataRoot, notesDir: paths.notesDir, bookmarksDir: paths.bookmarksDir, configFile: paths.configFile },
    notes: data.notes.notes.map((n) => ({ ...n, assetCount: countNoteAssets(n, paths) })),
    noteFolders: data.notes.folders,
    bookmarks,
    bookmarkPagination: { total: allBookmarks.length, page: 1, pageSize: full ? allBookmarks.length || 1 : pageSize, totalPages: Math.max(1, Math.ceil(allBookmarks.length / (full ? Math.max(1, allBookmarks.length) : pageSize))) },
    bookmarkGroups: data.bookmarks.groups,
    tasks: data.tasks.tasks,
    taskLists: data.tasks.lists,
    stickies: data.stickies.stickies,
    contacts: data.contacts.contacts,
    assetsMeta: data.assets.assets,
    ...(!compact && { insights: buildInsights(data) }),
  };
}

function seriesKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, '');
}

/** Privacy-hardened payload for the public digital garden (GET /api/showcase). */
export function buildShowcase({ includePrivate = false } = {}) {
  const data = readDataSync();
  const config = loadConfig();
  const paths = currentPaths();
  const visible = data.notes.notes.filter((n) => {
    if (n.trashedAt || n.folderIndex) return false;
    return includePrivate ? true : n.isPublic === true;
  });
  const noteIds = new Set(visible.map((n) => n.id));
  const notesOut = visible.map((n) => {
    const content = getNoteContentCached(n, paths);
    const plainLen = content.replace(/[#>*_`\-[\]()!]/g, ' ').trim().length;
    return {
      id: n.id,
      title: n.title,
      excerpt: n.excerpt,
      tags: n.tags || [],
      series: n.series || '',
      seriesOrder: n.seriesOrder ?? null,
      pinned: !!n.pinned,
      isPublic: !!n.isPublic,
      folderId: n.folderId,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
      content,
      readingMinutes: Math.max(1, Math.round(plainLen / 400)),
    };
  });
  // Folder labels (only folders that contain visible notes or their ancestors)
  const folderIds = new Set();
  let changed = true;
  for (const n of visible) if (n.folderId) folderIds.add(n.folderId);
  while (changed) {
    changed = false;
    for (const f of data.notes.folders) {
      if (f.parentId && folderIds.has(f.id) && !folderIds.has(f.parentId)) {
        folderIds.add(f.parentId);
        changed = true;
      }
    }
  }
  const foldersOut = data.notes.folders
    .filter((f) => folderIds.has(f.id))
    .map((f) => {
      const chain = [];
      let cur = f;
      const seen = new Set();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        chain.unshift(cur.name);
        cur = cur.id && data.notes.folders.find((x) => x.id === cur.parentId);
      }
      return { id: f.id, name: f.name, parentId: f.parentId, color: f.color, path: chain.join(' / ') };
    });
  // Series aggregation (case / whitespace insensitive)
  const seriesMap = new Map();
  for (const n of notesOut) {
    if (!n.series) continue;
    const key = seriesKey(n.series);
    if (!seriesMap.has(key)) seriesMap.set(key, { name: n.series.trim(), notes: [] });
    seriesMap.get(key).notes.push(n);
  }
  const series = [...seriesMap.values()].map((s) => ({
    name: s.name,
    count: s.notes.length,
    notes: s.notes
      .slice()
      .sort((a, b) => (a.seriesOrder ?? 999) - (b.seriesOrder ?? 999) || (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0))
      .map((n) => ({ id: n.id, title: n.title, seriesOrder: n.seriesOrder })),
  }));
  const sparks = data.stickies.stickies
    .filter((s) => (includePrivate ? true : s.isPublic === true))
    .slice()
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
    .map((s) => ({
      id: s.id,
      content: s.content,
      color: s.color,
      tags: s.tags || [],
      pinned: !!s.pinned,
      isPublic: !!s.isPublic,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));
  const featured = data.bookmarks.bookmarks
    .filter((b) => b.pinned)
    .slice()
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
    .map((b) => ({
      id: b.id,
      title: b.title,
      url: b.url,
      description: b.description || '',
      tags: b.tags || [],
      favicon: b.favicon || '',
    }));
  const tagCounts = new Map();
  for (const n of notesOut) for (const t of n.tags) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  for (const s of sparks) for (const t of s.tags) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  const tagCloud = [...tagCounts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
  const totalWords = notesOut.reduce((sum, n) => sum + (n.content || '').length, 0);
  return {
    generatedAt: new Date().toISOString(),
    storeVersion: getStoreVersion(),
    garden: config.garden,
    theme: { defaultTheme: config.defaultTheme, accentColor: config.accentColor, fontStyle: config.fontStyle },
    includePrivate,
    notes: notesOut,
    folders: foldersOut,
    series,
    sparks,
    featured,
    tags: tagCloud,
    stats: {
      publicNotes: notesOut.length,
      privateNotes: data.notes.notes.filter((n) => !n.trashedAt && !n.folderIndex && !n.isPublic).length,
      series: series.length,
      sparks: sparks.length,
      characters: totalWords,
      updatedAt: new Date().toISOString(),
    },
    // tasks and contacts are intentionally never part of this payload
  };
}

/* --------------------------------- JSON --------------------------------- */

export async function exportJson() {
  await flushPendingDiskWrites();
  const data = readDataSync();
  const config = loadConfig();
  const noteContents = {};
  const paths = currentPaths(config);
  for (const n of data.notes.notes) {
    if (n.trashedAt) continue;
    noteContents[n.id] = getNoteContentCached(n, paths);
  }
  return {
    app: 'orbit',
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    config,
    data: structuredClone(data),
    noteContents,
  };
}

export async function importJson(payload, { mode = 'merge' } = {}) {
  if (!payload || typeof payload !== 'object') throw new HttpError('无效的备份 JSON', 400);
  const incoming = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const noteContents = payload.noteContents && typeof payload.noteContents === 'object' ? payload.noteContents : {};
  if (!incoming.notes && !incoming.bookmarks && !incoming.tasks) {
    throw new HttpError('备份文件缺少可识别的数据域', 400);
  }
  const paths = currentPaths();
  const now = new Date().toISOString();
  const merged = await updateDomains(
    ['notes', 'bookmarks', 'tasks', 'stickies', 'contacts', 'assets'],
    (d) => {
      const counts = {};
      const replace = mode === 'replace';
      // Notes domain
      if (incoming.notes) {
        const mergeById = (target, source, label) => {
          if (!Array.isArray(source)) return target;
          if (replace) return source.map((x) => structuredClone(x));
          const map = new Map(target.map((x) => [x.id, x]));
          for (const item of source) {
            if (!item || !item.id) continue;
            map.set(item.id, structuredClone(item));
          }
          return [...map.values()];
        };
        d.notes.folders = mergeById(d.notes.folders, incoming.notes.folders, 'folders');
        const before = d.notes.notes.length;
        d.notes.notes = mergeById(d.notes.notes, incoming.notes.notes, 'notes');
        counts.notes = d.notes.notes.length - (replace ? 0 : before);
        if (replace) counts.notes = d.notes.notes.length;
      }
      // bookmark groups before bookmarks
      if (incoming.bookmarks) {
        const mergeById = (target, source) => {
          if (!Array.isArray(source)) return target;
          if (replace) return source.map((x) => structuredClone(x));
          const map = new Map(target.map((x) => [x.id, x]));
          for (const item of source) if (item?.id) map.set(item.id, structuredClone(item));
          return [...map.values()];
        };
        d.bookmarks.groups = mergeById(d.bookmarks.groups, incoming.bookmarks.groups);
        d.bookmarks.bookmarks = mergeById(d.bookmarks.bookmarks, incoming.bookmarks.bookmarks);
        counts.bookmarks = d.bookmarks.bookmarks.length;
      }
      if (incoming.tasks) {
        const mergeById = (target, source) => {
          if (!Array.isArray(source)) return target;
          if (replace) return source.map((x) => structuredClone(x));
          const map = new Map(target.map((x) => [x.id, x]));
          for (const item of source) if (item?.id) map.set(item.id, structuredClone(item));
          return [...map.values()];
        };
        d.tasks.lists = mergeById(d.tasks.lists, incoming.tasks.lists);
        d.tasks.tasks = mergeById(d.tasks.tasks, incoming.tasks.tasks);
        counts.tasks = d.tasks.tasks.length;
      }
      if (incoming.stickies) {
        const source = Array.isArray(incoming.stickies.stickies) ? incoming.stickies.stickies : [];
        if (replace) d.stickies.stickies = source.map((x) => structuredClone(x));
        else {
          const map = new Map(d.stickies.stickies.map((x) => [x.id, x]));
          for (const item of source) if (item?.id) map.set(item.id, structuredClone(item));
          d.stickies.stickies = [...map.values()];
        }
      }
      if (incoming.contacts) {
        const source = Array.isArray(incoming.contacts.contacts) ? incoming.contacts.contacts : [];
        if (replace) d.contacts.contacts = source.map((x) => structuredClone(x));
        else {
          const map = new Map(d.contacts.contacts.map((x) => [x.id, x]));
          for (const item of source) if (item?.id) map.set(item.id, structuredClone(item));
          d.contacts.contacts = [...map.values()];
        }
      }
      if (incoming.assets) {
        const source = Array.isArray(incoming.assets.assets) ? incoming.assets.assets : [];
        if (replace) d.assets.assets = source.map((x) => structuredClone(x));
        else {
          const map = new Map(d.assets.assets.map((x) => [x.id, x]));
          for (const item of source) if (item?.id) map.set(item.id, structuredClone(item));
          d.assets.assets = [...map.values()];
        }
      }
      // Make sure each note has a physical bundle and write provided content.
      if (incoming.notes) {
        const folderIds = new Set(d.notes.folders.map((f) => f.id));
        for (const n of d.notes.notes) {
          if (n.folderId && !folderIds.has(n.folderId)) n.folderId = null;
          if (n.trashedAt) continue;
          if (!n.bundleDir) n.bundleDir = computeBundleDir(d, paths, n.folderId, n.title, n.id);
          if (noteContents[n.id] !== undefined) {
            writeNoteBodyFile(paths, n, String(noteContents[n.id]));
          } else if (!fs.existsSync(path.join(noteBundlePath(paths, n), 'index.md'))) {
            writeNoteBodyFile(paths, n, '');
          }
        }
      }
      counts.folders = d.notes.folders.length;
      return counts;
    },
    { allowEmptyWipe: mode === 'replace' },
  );
  return { mode, counts: merged, importedAt: now };
}

/* --------------------------------- ZIP ---------------------------------- */

function walkFiles(root, rel = '', out = []) {
  const entries = fs.readdirSync(root, { withFileTypes: true });
  for (const e of entries) {
    const abs = path.join(root, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (['.git', 'node_modules'].includes(e.name)) continue;
      walkFiles(abs, r, out);
    } else if (e.isFile()) {
      if (/\.(bak|tmp|corrupt)/.test(e.name) || e.name.includes('.tmp-')) continue;
      out.push({ path: r, abs });
    }
  }
  return out;
}

export async function exportZip() {
  await flushPendingDiskWrites();
  const paths = currentPaths();
  const config = loadConfig();
  if (paths.notesDir !== path.join(paths.dataRoot, 'notes') || paths.bookmarksDir !== path.join(paths.dataRoot, 'bookmarks')) {
    throw new HttpError('笔记或书签使用独立目录，无法完整备份。请先将它们迁回数据根目录。', 409);
  }
  readDataSync();
  const files = walkFiles(paths.dataRoot);
  const entries = files.map((f) => ({ path: f.path, data: fs.readFileSync(f.abs) }));
  entries.push({
    path: '_orbit/manifest.json',
    data: Buffer.from(
      JSON.stringify(
        {
          app: 'orbit',
          version: APP_VERSION,
          exportedAt: new Date().toISOString(),
          config: { ...config, storage: { ...config.storage, dataRoot: './data', notesDir: '', bookmarksDir: '' } },
          files: entries.length,
        },
        null,
        2,
      ),
    ),
  });
  if (entries.length > 65535 || entries.reduce((sum, e) => sum + e.data.length, 0) > 512 * 1024 * 1024) {
    throw new HttpError('超出 ZIP 还原上限（65535 个文件或 512 MB），请直接备份数据目录。', 413);
  }
  return { buffer: createZip(entries), files: entries.length, filename: `orbit-backup-${todayStr()}.zip` };
}

export async function restoreZip(buffer, { configMode = 'keep' } = {}) {
  if (!buffer || !buffer.length) throw new HttpError('缺少 ZIP 文件内容', 400);
  let entries;
  try {
    entries = extractZip(buffer, { maxFiles: 65535 });
  } catch (err) {
    throw new HttpError(`ZIP 解析失败：${err.message}`, 400);
  }
  const manifestEntry = entries.find((e) => e.path === '_orbit/manifest.json' || e.path.endsWith('/_orbit/manifest.json'));
  if (!manifestEntry) throw new HttpError('ZIP 缺少 Orbit 清单文件（_orbit/manifest.json）', 400);
  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.data.toString('utf8'));
  } catch {
    throw new HttpError('Orbit 清单文件损坏', 400);
  }
  if (manifest?.app !== 'orbit') throw new HttpError('不是有效的 Orbit 整库备份', 400);
  const prefix = manifestEntry.path.slice(0, manifestEntry.path.length - '_orbit/manifest.json'.length);
  if (manifest.files !== entries.length - 1 || !manifest.files) throw new HttpError('备份文件数量与清单不符', 400);
  await flushPendingDiskWrites();
  return withWriteLock(() => installBackup(entries, prefix, manifest, configMode));
}

function installBackup(entries, prefix, manifest, configMode) {
  const paths = currentPaths();
  const root = paths.dataRoot;
  if (paths.notesDir !== path.join(root, 'notes') || paths.bookmarksDir !== path.join(root, 'bookmarks')) {
    throw new HttpError('当前使用独立存储目录，无法安全替换整库', 409);
  }
  const staging = fs.mkdtempSync(`${root}.restore-`);
  const rollbackDir = `${root}.pre-restore-${Date.now()}`;
  try {
    for (const e of entries) {
      if (e.path === `${prefix}_orbit/manifest.json`) continue;
      const rel = e.path.slice(prefix.length);
      const abs = path.resolve(staging, rel);
      if (!e.path.startsWith(prefix) || !abs.startsWith(staging + path.sep) || rel.split('/')[0] === '.git') {
        throw new HttpError('ZIP 还原路径无效', 400);
      }
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, e.data, { flag: 'wx' });
    }
    validateBackup(staging, paths);
    const git = path.join(root, '.git');
    if (fs.existsSync(git)) fs.cpSync(git, path.join(staging, '.git'), { recursive: true });
    // Keep the original intact until the entire replacement is on the same filesystem.
    fs.renameSync(root, rollbackDir);
    try {
      fs.renameSync(staging, root);
    } catch (err) {
      fs.renameSync(rollbackDir, root);
      throw err;
    }
  } finally {
    if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true });
  }
  if (configMode === 'restore' && manifest.config) {
    try {
      const current = loadConfig();
      const restored = normalizeConfig({ ...manifest.config, storage: current.storage });
      saveConfig(restored);
    } catch {
      /* config restore is best effort */
    }
  }
  resetStoreCache();
  bumpStoreVersion();
  ensureLayout(resolvePaths(loadConfig()));
  restartWatcher();
  return {
    restoredAt: new Date().toISOString(),
    files: entries.length,
    rollbackDir,
    manifest: { version: manifest.version, exportedAt: manifest.exportedAt },
  };
}

function validateBackup(staging, paths) {
  const domains = {
    notesMetadata: ['notes', 'folders'], bookmarks: ['bookmarks', 'groups'], tasks: ['tasks', 'lists'],
    assetsMetadata: ['assets'], contacts: ['contacts'], stickies: ['stickies'],
  };
  for (const [key, fields] of Object.entries(domains)) {
    const rel = path.relative(paths.dataRoot, paths.files[key]);
    const file = path.join(staging, rel);
    if (!fs.existsSync(file)) throw new HttpError(`备份缺少 ${rel}，已取消还原`, 400);
    let data;
    try {
      data = parseYaml(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new HttpError(`备份中的 ${rel} 无法解析`, 400);
    }
    if (!fields.every((field) => Array.isArray(data?.[field]))) {
      throw new HttpError(`备份中的 ${rel} 格式不正确`, 400);
    }
    if (key === 'notesMetadata') {
      const notesDir = path.dirname(file);
      for (const note of data.notes) {
        const bundle = note?.trashedAt ? path.join('.trash', String(note.id)) : note?.bundleDir;
        const index = path.resolve(notesDir, bundle || '', 'index.md');
        if (!bundle || !index.startsWith(notesDir + path.sep) || !fs.statSync(index, { throwIfNoEntry: false })?.isFile()) {
          throw new HttpError(`备份缺少笔记正文：${note?.title || '未命名笔记'}`, 400);
        }
      }
    }
  }
}

export function dataRootInfo() {
  const config = loadConfig();
  const paths = resolvePaths(config);
  return { config, paths };
}

export { PROJECT_ROOT };

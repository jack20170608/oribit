import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  currentPaths,
  currentConfig,
  readDataSync,
  updateDomain,
  updateDomains,
  newId,
  markInternalWrite,
} from './core.js';
import { HttpError } from '../errors.js';
import { contentTypeFor, safeAssetRelPath, resolveInside } from '../net-safety.js';
import { normalizeTags, rewriteNoteBodiesWhere, getNoteContentCached, noteBundlePath } from './notes.js';

const MIGRATION_FLAG = '__ORBIT_ASSETS_LEGACY_MIGRATED__';

function monthBucket(date = new Date()) {
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function sanitizeSlug(filename) {
  const base = path.basename(String(filename || 'file'));
  const ext = path.extname(base);
  const stem = base
    .slice(0, base.length - ext.length)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const safeExt = ext.toLowerCase().replace(/[^.a-z0-9]/g, '');
  return `${stem || 'file'}${safeExt}`;
}

export function assetUrl(relPath) {
  return `/api/assets/files/${String(relPath)
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')}`;
}

function kindOf(mime) {
  const m = String(mime || '');
  if (m.startsWith('image/')) return 'image';
  if (m === 'application/pdf') return 'pdf';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  return 'file';
}

function encodeVariants(relPath) {
  const out = new Set([relPath]);
  try {
    out.add(encodeURI(relPath));
  } catch {
    /* ignore */
  }
  try {
    out.add(encodeURIComponent(relPath));
  } catch {
    /* ignore */
  }
  out.add(encodeURI(relPath).replace(/\//g, '%2F'));
  return [...out];
}

function referencedByNotes(data, bodies, relPath, filename) {
  const refs = [];
  const needles = [...encodeVariants(relPath), `./assets/${filename}`, `assets/${filename}`];
  for (const n of data.notes.notes) {
    if (n.trashedAt) continue;
    const body = bodies.get(n.id) ?? '';
    if (needles.some((needle) => needle && body.includes(needle))) refs.push({ noteId: n.id, title: n.title });
  }
  return refs;
}

function loadBodies(data) {
  const paths = currentPaths();
  const map = new Map();
  for (const n of data.notes.notes) {
    if (n.trashedAt) continue;
    map.set(n.id, getNoteContentCached(n, paths));
  }
  return map;
}

function libraryView(meta, data, paths, bodies) {
  const file = path.join(paths.assetsDir, ...String(meta.relPath).split('/'));
  const mime = meta.mimeType || contentTypeFor(meta.relPath);
  return {
    ...meta,
    id: `lib:${meta.relPath}`,
    source: 'library',
    filename: path.basename(meta.relPath),
    mimeType: mime,
    kind: kindOf(mime),
    url: assetUrl(meta.relPath),
    previewUrl: assetUrl(meta.relPath),
    usedByNotes: referencedByNotes(data, bodies, meta.relPath, path.basename(meta.relPath)),
    exists: fs.existsSync(file),
  };
}

function noteAssetViews(note, paths, bodies) {
  const dir = path.join(noteBundlePath(paths, note), 'assets');
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const de of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!de.isFile()) continue;
    const abs = path.join(dir, de.name);
    let st;
    try {
      st = fs.statSync(abs);
    } catch {
      continue;
    }
    const mime = contentTypeFor(de.name);
    const filename = de.name;
    const refs = referencedByNotes({ ...{ notes: { notes: [note] } } }, bodies, `assets/${filename}`, filename);
    out.push({
      id: `note:${note.id}:${filename}`,
      source: 'note',
      noteId: note.id,
      noteTitle: note.title,
      filename,
      relPath: `./assets/${filename}`,
      relativePath: `assets/${filename}`,
      title: filename,
      tags: [],
      notes: '',
      mimeType: mime,
      kind: kindOf(mime),
      size: st.size,
      createdAt: st.birthtime.toISOString(),
      updatedAt: st.mtime.toISOString(),
      url: `/api/notes/${note.id}/assets/${encodeURIComponent(filename)}`,
      previewUrl: `/api/notes/${note.id}/assets/${encodeURIComponent(filename)}`,
      usedByNotes: bodies.get(note.id)?.includes(filename) ? refs : [],
    });
  }
  return out;
}

export async function migrateLegacyUploads() {
  if (globalThis[MIGRATION_FLAG]) return { migrated: 0 };
  globalThis[MIGRATION_FLAG] = true;
  const paths = currentPaths();
  const legacyDir = path.join(paths.assetsDir, 'uploads');
  if (!fs.existsSync(legacyDir)) return { migrated: 0 };
  const files = fs.readdirSync(legacyDir, { withFileTypes: true }).filter((e) => e.isFile());
  if (!files.length) return { migrated: 0 };
  const now = new Date().toISOString();
  const migrated = [];
  await updateDomain('assets', (d) => {
    for (const f of files) {
      const from = path.join(legacyDir, f.name);
      const st = fs.statSync(from);
      const bucket = monthBucket(new Date(st.mtime || Date.now()));
      const relPath = `${bucket}/${newId().slice(0, 8)}-${sanitizeSlug(f.name)}`;
      const to = path.join(paths.assetsDir, ...relPath.split('/'));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(from, to);
      if (!d.assets.assets.some((a) => a.relPath === relPath)) {
        d.assets.assets.push({
          relPath,
          title: path.basename(f.name, path.extname(f.name)),
          tags: [],
          notes: '',
          mimeType: contentTypeFor(f.name),
          size: st.size,
          createdAt: now,
          updatedAt: now,
        });
      }
      migrated.push(relPath);
    }
    return migrated;
  });
  try {
    fs.rmSync(legacyDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  return { migrated: migrated.length, files: migrated };
}

export async function listAssets(opts = {}) {
  await migrateLegacyUploads();
  const { q = '', source = '' } = opts;
  const paths = currentPaths();
  const data = readDataSync();
  const bodies = loadBodies(data);
  let assets = [];
  if (!source || source === 'library') {
    assets = assets.concat(data.assets.assets.filter((a) => fs.existsSync(path.join(paths.assetsDir, ...String(a.relPath).split('/')))).map((a) => libraryView(a, data, paths, bodies)));
  }
  if (!source || source === 'note') {
    for (const n of data.notes.notes) {
      if (n.trashedAt || n.folderIndex) continue;
      assets = assets.concat(noteAssetViews(n, paths, bodies));
    }
  }
  const query = String(q || '').trim().toLowerCase();
  if (query) {
    assets = assets.filter((a) => {
      const hay = `${a.title || ''} ${a.filename || ''} ${a.relPath || ''} ${(a.tags || []).join(' ')} ${a.notes || ''} ${a.noteTitle || ''}`.toLowerCase();
      return hay.includes(query);
    });
  }
  assets.sort((a, b) => (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0));
  const images = assets.filter((a) => a.kind === 'image').length;
  const totalSize = assets.reduce((s, a) => s + (a.size || 0), 0);
  return { assets, total: assets.length, stats: { total: assets.length, images, totalSize } };
}

export async function saveAsset(input = {}) {
  await migrateLegacyUploads();
  const { filename, buffer, title, tags, notes } = input;
  const paths = currentPaths();
  if (!buffer || !buffer.length) throw new HttpError('文件内容为空', 400);
  if (buffer.length > 60 * 1024 * 1024) throw new HttpError('资源超过 60MB 限制', 413, 'PAYLOAD_TOO_LARGE');
  const cleanName = sanitizeSlug(filename || 'file');
  const relPath = `${monthBucket()}/${newId().slice(0, 8)}-${cleanName}`;
  const abs = path.join(paths.assetsDir, ...relPath.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buffer);
  markInternalWrite();
  const now = new Date().toISOString();
  const meta = await updateDomain('assets', (d) => {
    const entry = {
      relPath,
      title: String(title ?? path.basename(cleanName, path.extname(cleanName))).trim() || cleanName,
      tags: normalizeTags(tags),
      notes: String(notes ?? ''),
      mimeType: contentTypeFor(cleanName),
      size: buffer.length,
      createdAt: now,
      updatedAt: now,
    };
    d.assets.assets.push(entry);
    return entry;
  });
  const data = readDataSync();
  return libraryView(meta, data, paths, loadBodies(data));
}

function rewriteReferences(d, paths, replacements) {
  const touched = rewriteNoteBodiesWhere(d, paths, (body) => {
    let next = body;
    for (const [from, to] of replacements) {
      if (!from || from === to) continue;
      next = next.split(from).join(to);
    }
    return next;
  });
  return touched;
}

export async function updateAsset(input = {}) {
  const { relPath, noteId, filename } = input;
  const paths = currentPaths();
  const now = new Date().toISOString();

  if (noteId) {
    // Note-local asset update (rename / WebP replacement / metadata).
    const target = safeAssetRelPath(filename || '');
    if (!target.ok || target.relPath.includes('/')) throw new HttpError('附件名非法', 400);
    const oldRel = target.relPath;
    let newName = oldRel;
    if (input.newFilename) {
      const clean = sanitizeSlug(input.newFilename);
      newName = clean;
    }
    const result = await updateDomains(['notes'], (d) => {
      const note = d.notes.notes.find((n) => n.id === noteId);
      if (!note) throw new HttpError('笔记不存在', 404, 'NOT_FOUND');
      const dir = path.join(noteBundlePath(paths, note), 'assets');
      const oldAbs = path.join(dir, oldRel);
      if (!fs.existsSync(oldAbs)) throw new HttpError('附件不存在', 404, 'NOT_FOUND');
      let data = input.dataBase64 ? Buffer.from(String(input.dataBase64), 'base64') : input.buffer || null;
      let outName = newName;
      if (data) {
        if (outName === oldRel) {
          const ext = data ? '.webp' : '';
          outName = ext ? oldRel.replace(/\.[^.]+$/, '') + ext : oldRel;
        }
        fs.writeFileSync(path.join(dir, outName), data);
        if (outName !== oldRel) fs.rmSync(oldAbs, { force: true });
      } else if (outName !== oldRel) {
        if (fs.existsSync(path.join(dir, outName))) throw new HttpError('同名附件已存在', 409, 'CONFLICT');
        fs.renameSync(oldAbs, path.join(dir, outName));
      }
      if (outName !== oldRel) {
        rewriteNoteBodiesWhere(d, paths, (body) => body.split(`assets/${oldRel}`).join(`assets/${outName}`));
      }
      return { noteId, filename: outName, renamed: outName !== oldRel };
    });
    const newPath = input.dataBase64 && newName === oldRel ? oldRel.replace(/\.[^.]+$/, '') + '.webp' : newName === oldRel && input.dataBase64 ? newName : result.filename;
    return {
      source: 'note',
      noteId,
      filename: newPath,
      relPath: `./assets/${newPath}`,
      relativePath: `assets/${newPath}`,
      url: `/api/notes/${noteId}/assets/${encodeURIComponent(newPath)}`,
      previewUrl: `/api/notes/${noteId}/assets/${encodeURIComponent(newPath)}`,
    };
  }

  const safe = safeAssetRelPath(relPath || '');
  if (!safe.ok) throw new HttpError(safe.error, 400);
  const oldRel = safe.relPath;
  const oldAbs = resolveInside(paths.assetsDir, oldRel);
  if (!oldAbs) throw new HttpError('资源路径逃逸', 400);
  if (!fs.existsSync(oldAbs)) throw new HttpError('资源不存在', 404, 'NOT_FOUND');

  return updateDomains(['assets', 'notes'], (d) => {
    const meta = d.assets.assets.find((a) => a.relPath === oldRel);
    if (!meta) throw new HttpError('资源不存在', 404, 'NOT_FOUND');
    let newRel = oldRel;
    const dir = path.dirname(oldRel);
    if (input.newFilename) {
      const clean = sanitizeSlug(input.newFilename);
      newRel = `${dir}/${path.basename(clean)}`;
    }
    let data = input.dataBase64 ? Buffer.from(String(input.dataBase64), 'base64') : input.buffer || null;
    if (data) {
      if (newRel === oldRel) {
        const ext = '.webp';
        newRel = `${dir}/${path.basename(oldRel, path.extname(oldRel))}${ext}`;
      }
      const newAbs = path.join(paths.assetsDir, ...newRel.split('/'));
      if (newRel !== oldRel && fs.existsSync(newAbs)) throw new HttpError('目标文件名已存在', 409, 'CONFLICT');
      fs.writeFileSync(newAbs, data);
      if (newRel !== oldRel) fs.rmSync(oldAbs, { force: true });
      meta.size = data.length;
      meta.mimeType = contentTypeFor(newRel);
    } else if (newRel !== oldRel) {
      const newAbs = path.join(paths.assetsDir, ...newRel.split('/'));
      if (fs.existsSync(newAbs)) throw new HttpError('目标文件名已存在', 409, 'CONFLICT');
      fs.renameSync(oldAbs, newAbs);
    }
    if (input.title !== undefined) meta.title = String(input.title).trim() || meta.title;
    if (input.tags !== undefined) meta.tags = normalizeTags(input.tags);
    if (input.notes !== undefined) meta.notes = String(input.notes ?? '');
    if (newRel !== oldRel) {
      const oldName = path.basename(oldRel);
      const newName = path.basename(newRel);
      const replacements = [];
      for (const v of encodeVariants(oldRel)) replacements.push([v, newRel]);
      replacements.push([oldRel, newRel]);
      for (const v of encodeVariants(oldName)) replacements.push([v, newName]);
      rewriteReferences(d, paths, replacements);
      meta.relPath = newRel;
    }
    meta.updatedAt = now;
    return { ...meta, source: 'library', url: assetUrl(meta.relPath) };
  });
}

export async function deleteAsset(input = {}) {
  const paths = currentPaths();
  const { relPath, noteId, filename } = input;
  if (noteId) {
    const safe = safeAssetRelPath(filename || '');
    if (!safe.ok || safe.relPath.includes('/')) throw new HttpError('附件名非法', 400);
    const data = readDataSync();
    const note = data.notes.notes.find((n) => n.id === noteId);
    if (!note) throw new HttpError('笔记不存在', 404, 'NOT_FOUND');
    const abs = path.join(noteBundlePath(paths, note), 'assets', safe.relPath);
    if (!fs.existsSync(abs)) throw new HttpError('附件不存在', 404, 'NOT_FOUND');
    fs.rmSync(abs, { force: true });
    return { deleted: `note:${safe.relPath}` };
  }
  const safe = safeAssetRelPath(relPath || '');
  if (!safe.ok) throw new HttpError(safe.error, 400);
  return updateDomain('assets', (d) => {
    const meta = d.assets.assets.find((a) => a.relPath === safe.relPath);
    if (!meta) throw new HttpError('资源不存在', 404, 'NOT_FOUND');
    const abs = resolveInside(paths.assetsDir, safe.relPath);
    if (abs && fs.existsSync(abs)) fs.rmSync(abs, { force: true });
    d.assets.assets = d.assets.assets.filter((a) => a.relPath !== safe.relPath);
    return { deleted: safe.relPath };
  });
}

export function resolveAssetFile(relPath) {
  const safe = safeAssetRelPath(relPath);
  if (!safe.ok) return { error: safe.error };
  const paths = currentPaths();
  const abs = resolveInside(paths.assetsDir, safe.relPath);
  if (!abs) return { error: '路径逃逸被拒绝' };
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return { error: '资源不存在', notFound: true };
  return { abs, relPath: safe.relPath, mimeType: contentTypeFor(safe.relPath) };
}

export async function cleanupOrphans({ remove = false, includeLibrary = true } = {}) {
  const paths = currentPaths();
  const data = readDataSync();
  const bodies = loadBodies(data);
  const orphans = [];
  // 1) unreferenced note-local assets
  for (const n of data.notes.notes) {
    if (n.trashedAt) continue;
    const dir = path.join(noteBundlePath(paths, n), 'assets');
    if (!fs.existsSync(dir)) continue;
    const body = bodies.get(n.id) || '';
    for (const de of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!de.isFile()) continue;
      if (body.includes(de.name)) continue;
      orphans.push({ source: 'note', noteId: n.id, noteTitle: n.title, filename: de.name, path: `assets/${de.name}`, size: fs.statSync(path.join(dir, de.name)).size });
    }
  }
  // 2) library files unreferenced by any note
  if (includeLibrary) {
    for (const meta of data.assets.assets) {
      const refs = referencedByNotes(data, bodies, meta.relPath, path.basename(meta.relPath));
      if (refs.length) continue;
      orphans.push({ source: 'library', relPath: meta.relPath, filename: path.basename(meta.relPath), size: meta.size || 0, title: meta.title });
    }
  }
  // 3) stray library files missing from metadata
  const known = new Set(data.assets.assets.map((a) => a.relPath));
  const walkAssets = (dir, rel) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === 'uploads') continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walkAssets(path.join(dir, e.name), r);
      else if (!known.has(r)) orphans.push({ source: 'library', relPath: r, filename: e.name, size: fs.statSync(path.join(dir, e.name)).size, stray: true });
    }
  };
  walkAssets(paths.assetsDir, '');

  let removed = 0;
  if (remove && orphans.length) {
    await updateDomains(['assets', 'notes'], (d) => {
      for (const o of orphans) {
        if (o.source === 'note') {
          const note = d.notes.notes.find((n) => n.id === o.noteId);
          if (!note) continue;
          const abs = path.join(noteBundlePath(paths, note), 'assets', o.filename);
          if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });
        } else {
          const abs = resolveInside(paths.assetsDir, o.relPath);
          if (abs && fs.existsSync(abs)) fs.rmSync(abs, { force: true });
          d.assets.assets = d.assets.assets.filter((a) => a.relPath !== o.relPath);
        }
        removed += 1;
      }
    });
  }
  return { orphans, total: orphans.length, removed };
}

export function assetDiagnostics() {
  const paths = currentPaths();
  const data = readDataSync();
  return {
    libraryCount: data.assets.assets.length,
    noteCount: data.notes.notes.filter((n) => !n.trashedAt && !n.folderIndex).length,
    assetsDir: paths.assetsDir,
  };
}

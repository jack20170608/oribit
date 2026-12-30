import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTmpOrbit } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-assets');
const store = await import('../lib/store.js');

after(() => tmp.cleanup());

test('uploading a library asset creates a YYYY/MM file and tracks reverse references', async () => {
  const asset = await store.saveAsset({ filename: 'diagram.png', buffer: Buffer.from('png-bytes'), title: 'Diagram', tags: ['arch'] });
  assert.match(asset.relPath, /^\d{4}\/\d{2}\//);
  assert.ok(asset.relPath.endsWith('.png'));
  assert.equal(asset.source, 'library');
  const paths = store.currentPaths();
  assert.ok(fs.existsSync(path.join(paths.assetsDir, ...asset.relPath.split('/'))));
  assert.ok(asset.url.startsWith('/api/assets/files/'));

  const note = await store.createNote({ title: 'Asset Referrer', content: `![diagram](/api/assets/files/${asset.relPath})` });
  const listed = await store.listAssets();
  const found = listed.assets.find((a) => a.source === 'library' && a.relPath === asset.relPath);
  assert.ok(found);
  assert.ok(found.usedByNotes.some((n) => n.noteId === note.id), 'reverse reference detected');
  assert.equal(listed.stats.images >= 1, true);
});

test('renaming a library asset moves the file and rewrites Markdown references', async () => {
  const asset = await store.saveAsset({ filename: 'old-name.png', buffer: Buffer.from('bytes'), tags: ['x'] });
  const note = await store.createNote({ title: 'Rename Ref', content: `![x](/api/assets/files/${asset.relPath})` });
  const updated = await store.updateAsset({ relPath: asset.relPath, newFilename: 'brand-new.png' });
  assert.ok(updated.relPath.endsWith('/brand-new.png'));
  assert.notEqual(updated.relPath, asset.relPath);
  const paths = store.currentPaths();
  assert.ok(fs.existsSync(path.join(paths.assetsDir, ...updated.relPath.split('/'))));
  assert.ok(!fs.existsSync(path.join(paths.assetsDir, ...asset.relPath.split('/'))), 'old file removed');
  const body = (await store.getNote(note.id)).content;
  assert.ok(body.includes(updated.relPath), 'reference rewritten');
  assert.ok(!body.includes(asset.relPath), 'old reference gone');
  const meta = store.readDataSync().assets.assets.find((a) => a.relPath === updated.relPath);
  assert.equal(meta.relPath, updated.relPath);
});

test('WebP replacement swaps the file, updates mime/name and note references', async () => {
  const asset = await store.saveAsset({ filename: 'photo.png', buffer: Buffer.from('raw-png') });
  const note = await store.createNote({ title: 'WebP Ref', content: `![p](/api/assets/files/${asset.relPath})` });
  const base = path.basename(asset.relPath, '.png');
  const replaced = await store.updateAsset({
    relPath: asset.relPath,
    newFilename: `${base}.webp`,
    dataBase64: Buffer.from('webp-bytes').toString('base64'),
  });
  assert.ok(replaced.relPath.endsWith('.webp'));
  assert.equal(replaced.mimeType, 'image/webp');
  const abs = path.join(store.currentPaths().assetsDir, ...replaced.relPath.split('/'));
  assert.equal(fs.readFileSync(abs, 'utf8'), 'webp-bytes');
  assert.ok(!fs.existsSync(path.join(store.currentPaths().assetsDir, ...asset.relPath.split('/'))));
  const body = (await store.getNote(note.id)).content;
  assert.ok(body.includes(replaced.relPath));
  const listed = await store.listAssets({ q: 'webp' });
  assert.ok(listed.assets.some((a) => a.relPath === replaced.relPath));
});

test('note-local ./assets supports upload, rename, list, delete and path safety', async () => {
  const note = await store.createNote({ title: 'Local Assets', content: 'notes' });
  const saved = await store.saveNoteAsset(note.id, 'pasted image.png', Buffer.from('img'));
  assert.equal(saved.relPath, `./assets/${saved.filename}`);
  assert.ok(saved.url.includes(`/api/notes/${note.id}/assets/`));
  assert.ok(fs.existsSync(path.join(store.currentPaths().notesDir, ...note.bundleDir.split('/'), 'assets', saved.filename)));
  const renamed = await store.updateAsset({ noteId: note.id, filename: saved.filename, newFilename: 'renamed.png' });
  assert.equal(renamed.filename.startsWith('renamed'), true);
  assert.ok(renamed.filename.endsWith('.png'));
  const listed = await store.listNoteAssets(note.id);
  assert.ok(listed.assets.some((a) => a.filename === renamed.filename));
  const resolved = store.resolveNoteAssetFile(note.id, renamed.filename);
  assert.ok(resolved && fs.existsSync(resolved));
  assert.equal(store.resolveNoteAssetFile(note.id, '../index.md'), null, 'path traversal blocked');
  await store.deleteNoteAsset(note.id, renamed.filename);
  assert.equal((await store.listNoteAssets(note.id)).total, 0);
});

test('orphan cleanup finds unreferenced note assets and library files, and can remove them', async () => {
  const note = await store.createNote({ title: 'Orphan Owner', content: 'no references here' });
  await store.saveNoteAsset(note.id, 'unused.png', Buffer.from('unused'));
  const lib = await store.saveAsset({ filename: 'unused-lib.png', buffer: Buffer.from('unused-lib') });
  const found = await store.cleanupOrphans({ remove: false });
  assert.ok(found.orphans.some((o) => o.source === 'note' && o.filename === 'unused.png'));
  assert.ok(found.orphans.some((o) => o.source === 'library' && o.relPath === lib.relPath));
  const removed = await store.cleanupOrphans({ remove: true });
  assert.ok(removed.removed >= 2);
  const paths = store.currentPaths();
  assert.ok(!fs.existsSync(path.join(paths.assetsDir, ...lib.relPath.split('/'))));
  assert.ok(!fs.existsSync(path.join(paths.notesDir, ...note.bundleDir.split('/'), 'assets', 'unused.png')));
  const after = await store.cleanupOrphans({ remove: false });
  assert.ok(!after.orphans.some((o) => o.filename === 'unused.png'));
});

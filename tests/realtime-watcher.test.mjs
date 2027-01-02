import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTmpOrbit } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-watcher');
const store = await import('../lib/store.js');
const watcher = await import('../lib/notes-watcher.js');

after(() => {
  watcher.closeWatcher();
  tmp.cleanup();
});

test('bare markdown dropped by an external tool is promoted to a Page Bundle within a rescan', { timeout: 15000 }, async () => {
  const paths = store.currentPaths();
  // An existing internal note plus his directory MOC
  await store.createNote({ title: 'Internal Note', content: 'internal' });
  // Let the internal-write echo shield (2s) expire so the external change is accepted.
  await new Promise((resolve) => setTimeout(resolve, 2100));

  const chunks = [];
  const unsubscribe = watcher.addSubscriber({
    write(chunk) {
      chunks.push(String(chunk));
    },
  });

  const externalDir = path.join(paths.notesDir, '08-External');
  fs.mkdirSync(externalDir, { recursive: true });
  fs.writeFileSync(
    path.join(externalDir, 'external-thought.md'),
    '# External Thought\n\nWritten by an AI agent outside Orbit.\n\n!high this is a bare markdown file\n',
    'utf8',
  );

  await watcher.triggerRescan();
  unsubscribe();

  // promoted into a standard Page Bundle
  const promoted = path.join(externalDir, 'external-thought', 'index.md');
  assert.ok(fs.existsSync(promoted), 'bare md promoted to <name>/index.md');
  assert.ok(!fs.existsSync(path.join(externalDir, 'external-thought.md')), 'bare file removed');
  const raw = fs.readFileSync(promoted, 'utf8');
  assert.match(raw, /^---\n/, 'frontmatter generated');
  assert.match(raw, /title: External Thought/);
  assert.match(raw, /public: false/);
  assert.match(raw, /excerpt:/);
  assert.match(raw, /keywords:/);

  const listed = await store.listNotes();
  assert.ok(listed.notes.some((n) => n.title === 'External Thought'));

  // the parent folder was auto-created with its own MOC listing the new note
  const data = store.readDataSync();
  const folder = data.notes.folders.find((f) => f.name === '08-External');
  assert.ok(folder, 'folder record created from disk directory');
  assert.ok(folder.indexNoteId, 'folder got a MOC note');
  const mocBody = (await store.getNote(folder.indexNoteId)).content;
  assert.ok(mocBody.includes('[[External Thought]]'), 'MOC lists the promoted note');

  const payload = chunks.join('');
  assert.match(payload, /event: notes-synced/);
  assert.match(payload, /barePromoted/);
  assert.ok(!/event: notes-sync-error/.test(payload));
});

test('external edit to an existing note refreshes excerpt, updatedAt, changedNoteIds and broadcasts SSE', { timeout: 15000 }, async () => {
  const paths = store.currentPaths();
  const created = await store.createNote({
    title: 'Synced Draft',
    content: '# Synced Draft\n\nInitial paragraph before external edit.',
  });
  const initialDoc = await store.getNote(created.id);
  const noteFile = path.join(paths.notesDir, created.bundleDir, 'index.md');
  assert.ok(fs.existsSync(noteFile), 'note bundle exists on disk');

  // Let the internal-write echo shield expire, then simulate a third-party editor saving the file.
  await new Promise((resolve) => setTimeout(resolve, 2100));

  const chunks = [];
  const unsubscribe = watcher.addSubscriber({
    write(chunk) {
      chunks.push(String(chunk));
    },
  });

  const before = fs.readFileSync(noteFile, 'utf8');
  const nextRaw = `${before.trimEnd()}\n\nUpdated externally via VS Code with fresh autonomous sync content.\n`;
  fs.writeFileSync(noteFile, nextRaw, 'utf8');

  // Wait for hybrid watcher (fs.watch or 1.5s poll + 550ms debounce) to detect automatically without manual rescan.
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline && !chunks.join('').includes('event: notes-synced')) {
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  unsubscribe();

  const payload = chunks.join('');
  assert.match(payload, /event: notes-synced/, 'watcher automatically broadcast notes-synced');
  assert.ok(payload.includes(created.id), 'SSE payload carries changedNoteIds for the edited note');

  const reloaded = await store.getNote(created.id);
  assert.match(reloaded.content, /Updated externally via VS Code/);
  assert.match(reloaded.note.excerpt, /Updated externally via VS Code/);
  assert.notEqual(reloaded.revision, initialDoc.revision);
});

test('rebuildNotesIndexFromDisk heals a bogus top-level 草稿箱 folder and keeps drafts virtual', async () => {
  const paths = store.currentPaths();
  const draft = await store.createNote({ title: 'Virtual Draft Note', content: '# Virtual Draft\n\nBody.' });
  const bogus = await store.createFolder({ name: '草稿箱' });
  await store.ensureFolderIndex(bogus.id);
  assert.ok(store.readDataSync().notes.folders.some((f) => f.id === bogus.id));

  await store.rebuildNotesIndexFromDisk();

  const after = store.readDataSync().notes;
  assert.ok(!after.folders.some((f) => !f.parentId && f.name === '草稿箱'), 'bogus top-level 草稿箱 folder pruned');
  const healedDraft = after.notes.find((n) => n.id === draft.id);
  assert.equal(healedDraft?.folderId, null, 'draft remains virtual with folderId=null');
  assert.ok(!after.notes.some((n) => n.folderIndex && !n.folderId), 'orphan draft MOC removed');
  assert.ok(!fs.existsSync(path.join(paths.notesDir, '草稿箱', '00-草稿箱 · 目录总览')), 'stray MOC dir removed from disk');
});

test('manual rescan is exposed in watcher status and can be closed cleanly', () => {
  const status = watcher.watcherStatus();
  assert.equal(typeof status.running, 'boolean');
  assert.ok(['fs.watch', 'polling', 'stopped'].includes(status.mode));
  watcher.closeWatcher();
  const after = watcher.watcherStatus();
  assert.equal(after.running, false);
  assert.equal(after.subscribers, 0);
});

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTmpOrbit, listFiles } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-reliability');
const store = await import('../lib/store.js');
const config = await import('../lib/config.js');

after(() => tmp.cleanup());

test('bootstrap creates the Zero-DB layout and seeds default folders/lists', async () => {
  const result = await store.listNotes();
  assert.equal(result.total, 0);
  const paths = store.currentPaths();
  assert.ok(fs.existsSync(paths.files.notesMetadata), 'metadata.yaml should exist after first read');
  assert.ok(fs.existsSync(paths.files.tasks), 'tasks.yaml should exist after first read');
  const data = store.readDataSync();
  assert.ok(data.notes.folders.some((f) => f.name === '00-Inbox'));
  assert.ok(data.tasks.lists.length >= 1);
});

test('atomic YAML writes leave no tmp files and mirror .bak', async () => {
  const paths = store.currentPaths();
  await store.createNote({ title: 'Atomic One', content: 'one' });
  const firstFiles = listFiles(paths.notesDir).filter((f) => /\.tmp-/.test(f));
  assert.equal(firstFiles.length, 0, 'no .tmp files after note creation');
  await store.createNote({ title: 'Atomic Two', content: 'two' });
  const secondTmp = listFiles(paths.notesDir).filter((f) => /\.tmp-/.test(f));
  assert.equal(secondTmp.length, 0, 'no .tmp files after second write');
  assert.ok(fs.existsSync(`${paths.files.notesMetadata}.bak`), 'metadata.yaml.bak should be mirrored');
  assert.ok(fs.statSync(paths.files.notesMetadata).size > 0);
});

test('corrupted YAML is quarantined and self-heals from .bak', async () => {
  const paths = store.currentPaths();
  const note = await store.createNote({ title: 'Heal Me', content: 'precious' });
  await store.updateNote(note.id, { content: 'precious v2' });
  // corrupt the main metadata file with Git conflict markers
  fs.writeFileSync(paths.files.notesMetadata, '<<<<<<< HEAD\nnotes: [broken\n=======\n>>>>>>> origin\n', 'utf8');
  const data = store.readDataSync();
  const healed = data.notes.notes.find((n) => n.id === note.id);
  assert.ok(healed, 'note survives recovery from .bak');
  const corruptFiles = fs.readdirSync(path.dirname(paths.files.notesMetadata)).filter((f) => f.includes('.corrupt.'));
  assert.ok(corruptFiles.length >= 1, 'corrupt file should be quarantined as .corrupt.<ts>');
  // the restored main file is valid YAML again
  const restoredText = fs.readFileSync(paths.files.notesMetadata, 'utf8');
  assert.ok(!restoredText.includes('<<<<<<<'));
});

test('accidental 10+ -> 0 wipe is refused', async () => {
  const created = [];
  for (let i = 0; i < 11; i += 1) {
    created.push(await store.createNote({ title: `Wipe Guard ${i}`, content: `note ${i}` }));
  }
  await assert.rejects(
    () =>
      store.updateDomain('notes', (d) => {
        d.notes.notes = [];
      }),
    /安全断路器|拒绝/,
  );
  assert.ok(store.readDataSync().notes.notes.length >= 11, 'notes remain after rejected wipe');
  // explicit allowEmptyWipe is the only escape hatch
  const countBefore = store.readDataSync().notes.notes.length;
  assert.ok(countBefore >= 11);
});

test('deferred flush is read-your-own-writes and flushes to disk on demand', async () => {
  const paths = store.currentPaths();
  const note = await store.createNote({ title: 'Deferred', content: 'x' });
  await store.updateDomain(
    'notes',
    (d) => {
      const target = d.notes.notes.find((n) => n.id === note.id);
      target.title = 'Deferred Flushed';
    },
    { deferFlush: true },
  );
  assert.equal(store.readDataSync().notes.notes.find((n) => n.id === note.id).title, 'Deferred Flushed');
  const result = await store.flushPendingDiskWrites();
  assert.ok(result.flushed.includes('notes'));
  assert.ok(fs.readFileSync(paths.files.notesMetadata, 'utf8').includes('Deferred Flushed'));
});

test('local history snapshots can be restored', async () => {
  config.saveConfig({ notes: { enableLocalHistory: true } });
  const note = await store.createNote({ title: 'History Note', content: 'version one' });
  await store.updateNote(note.id, { content: 'version two' });
  const history = await store.listNoteHistory(note.id);
  assert.ok(history.snapshots.length >= 1, 'a snapshot should be written on update');
  const restored = await store.restoreNoteHistory(note.id, history.snapshots[0].name);
  assert.equal(restored.content, 'version one');
  const current = await store.getNote(note.id);
  assert.equal(current.content, 'version one');
  config.saveConfig({ notes: { enableLocalHistory: false } });
});

test('stale saves preserve both revisions even with history disabled', async () => {
  const note = await store.createNote({ title: 'Two editors', content: 'initial', isPublic: true });
  const { revision } = await store.getNote(note.id);
  const first = await store.updateNote(note.id, { revision, content: 'first' });
  const copy = await store.updateNote(note.id, { revision, content: 'second', isPublic: true });
  assert.equal(copy.conflict, true);
  assert.equal(copy.note.isPublic, false);
  assert.equal(copy.note.folderId, null);
  assert.equal((await store.getNote(copy.note.id)).content, 'second');
  assert.equal((await store.getNote(note.id)).content, 'first');
  const latest = await store.updateNote(note.id, { revision: first.revision, content: 'third' });
  assert.equal(latest.note.id, note.id);
  const file = path.join(store.currentPaths().notesDir, note.bundleDir, 'index.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/third$/, 'local'));
  const conflict = await store.updateNote(note.id, { revision: latest.revision, content: 'new draft' });
  assert.equal(conflict.conflict, true);
  assert.equal((await store.getNote(note.id)).content, 'local');
});

test('task and bookmark links survive opening and rescanning the note, including unlink', async () => {
  const note = await store.createNote({ title: 'Cross links', content: 'body' });
  const linkedNoteIds = [note.id];
  const task = await store.createTask({ title: 'linked', linkedNoteIds });
  const bookmark = await store.createBookmark({ url: 'https://example.org/linked', linkedNoteIds });
  assert.deepEqual((await store.getNote(note.id)).note.linkedTaskIds, [task.id]);
  await store.rebuildNotesIndexFromDisk();
  const result = await store.getNote(note.id);
  assert.deepEqual(result.note.linkedBookmarkIds, [bookmark.id]);
  assert.deepEqual(result.note.linkedTaskIds, [task.id]);
  assert.equal(result.content, 'body');
  await store.deleteTask(task.id);
  await store.updateBookmark(bookmark.id, { linkedNoteIds: [] });
  const cleared = await store.getNote(note.id);
  assert.deepEqual(cleared.note.linkedTaskIds, []);
  assert.deepEqual(cleared.note.linkedBookmarkIds, []);
});

test('renaming a note rewrites wiki links across the vault', async () => {
  const target = await store.createNote({ title: 'Link Target', content: 'target body' });
  const source = await store.createNote({ title: 'Link Source', content: 'see [[Link Target]] and [[Link Target|alias]]' });
  const before = await store.backlinks(target.id);
  assert.ok(before.backlinks.some((b) => b.noteId === source.id), 'backlinks should find the source note');
  await store.updateNote(target.id, { title: 'Renamed Target' });
  const sourceNow = await store.getNote(source.id);
  assert.ok(sourceNow.content.includes('[[Renamed Target]]'), 'plain wikilink rewritten');
  assert.ok(sourceNow.content.includes('[[Renamed Target|alias]]'), 'aliased wikilink rewritten');
  const after = await store.backlinks(target.id);
  assert.equal(after.total, 1);
});

test('folder MOC is auto-created and kept in sync with child notes', async () => {
  const folder = await store.createFolder({ name: 'MOC Folder' });
  assert.ok(folder.indexNoteId, 'folder should bind a MOC note');
  const moc = store.readDataSync().notes.notes.find((n) => n.id === folder.indexNoteId);
  assert.equal(moc.folderIndex, true);
  await store.createNote({ title: 'MOC Child', content: 'child' });
  const child = await store.createNote({ title: 'MOC Child In Folder', folderId: folder.id, content: 'child' });
  const body = (await store.getNote(folder.indexNoteId)).content;
  assert.ok(body.includes('orbit:folder-index:start') && body.includes('orbit:folder-index:end'));
  assert.ok(body.includes('[[MOC Child In Folder]]'), 'MOC block lists folder notes');
  // editing outside the anchors is preserved
  const mocFile = path.join(store.currentPaths().notesDir, moc.bundleDir, 'index.md');
  const withIntro = fs.readFileSync(mocFile, 'utf8').replace('<!-- orbit:folder-index:start -->', 'My hand-written intro.\n\n<!-- orbit:folder-index:start -->');
  fs.writeFileSync(mocFile, withIntro, 'utf8');
  await store.updateNote(child.id, { content: 'child updated' });
  const after = (await store.getNote(folder.indexNoteId)).content;
  assert.ok(after.includes('My hand-written intro.'), 'user content outside anchors preserved');
  assert.ok(after.includes('MOC Child In Folder'));
});

test('deleting a folder moves notes to drafts and removes the MOC', async () => {
  const folder = await store.createFolder({ name: 'To Delete' });
  const note = await store.createNote({ title: 'Folder Note', folderId: folder.id, content: 'x' });
  await store.deleteFolder(folder.id);
  const now = await store.getNote(note.id);
  assert.equal(now.note.folderId, null, 'note moved to drafts');
  const movedFile = path.join(store.currentPaths().notesDir, ...now.note.bundleDir.split('/'), 'index.md');
  assert.ok(fs.existsSync(movedFile), 'draft bundle survives folder deletion');
  assert.equal(now.content, 'x', 'note content readable after folder deletion');
  assert.ok(!store.readDataSync().notes.folders.some((f) => f.id === folder.id));
  assert.ok(!store.readDataSync().notes.notes.some((n) => n.id === folder.indexNoteId), 'MOC removed');
});

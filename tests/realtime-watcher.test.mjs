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

test('manual rescan is exposed in watcher status and can be closed cleanly', () => {
  const status = watcher.watcherStatus();
  assert.equal(typeof status.running, 'boolean');
  assert.ok(['fs.watch', 'polling', 'stopped'].includes(status.mode));
  watcher.closeWatcher();
  const after = watcher.watcherStatus();
  assert.equal(after.running, false);
  assert.equal(after.subscribers, 0);
});

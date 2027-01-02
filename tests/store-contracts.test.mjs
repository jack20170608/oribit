import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTmpOrbit, todayLocal, tomorrowLocal } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-contracts');
const store = await import('../lib/store.js');

after(() => tmp.cleanup());

test('notes CRUD, filtering, tags and series', async () => {
  const folder = await store.createFolder({ name: 'Contracts' });
  const a = await store.createNote({
    title: 'Contracts Note A',
    folderId: folder.id,
    content: '# A\n\nToken bucket rate limiting.',
    tags: ['架构', 'redis'],
    series: 'SBL Core',
    seriesOrder: 2,
  });
  const b = await store.createNote({ title: 'Contracts Note B', content: 'second', tags: ['redis'] });
  const listed = await store.listNotes({ folderId: folder.id });
  assert.ok(listed.notes.some((n) => n.id === a.id));
  assert.ok(!listed.notes.some((n) => n.id === b.id), 'folder filter excludes other folders');
  const byTag = await store.listNotes({ tag: '架构' });
  assert.equal(byTag.total, 1);
  const bySeries = await store.listNotes({ series: 'sbl core' });
  assert.equal(bySeries.notes[0].id, a.id);
  const updated = await store.updateNote(a.id, { pinned: true, isPublic: true, tags: ['架构'] });
  assert.equal(updated.note.pinned, true);
  assert.equal(updated.note.isPublic, true);
  const fetched = await store.getNote(a.id);
  assert.equal(fetched.note.tags.length, 1);
  assert.ok(fetched.content.includes('Token bucket'));
  // move to drafts
  await store.updateNote(b.id, { folderId: '__draft__' });
  assert.equal((await store.getNote(b.id)).note.folderId, null);
});

test('external frontmatter edits self-heal on read', async () => {
  const note = await store.createNote({ title: 'Self Heal', content: 'body text' });
  const paths = store.currentPaths();
  const file = path.join(paths.notesDir, ...note.bundleDir.split('/'), 'index.md');
  const raw = fs.readFileSync(file, 'utf8');
  const edited = raw.replace('title: Self Heal', 'title: External Rename').replace('public: false', 'public: true');
  fs.writeFileSync(file, edited, 'utf8');
  const result = await store.getNote(note.id);
  assert.equal(result.note.title, 'External Rename', 'title healed from disk');
  assert.equal(result.note.isPublic, true, 'public flag healed from disk');
});

test('trash, restore and permanent delete', async () => {
  const note = await store.createNote({ title: 'Trash Me', content: 'bye' });
  await store.deleteNote(note.id);
  const trashed = (await store.listNotes({ includeTrash: true })).notes;
  assert.ok(trashed.some((n) => n.id === note.id), 'trashed note listed');
  assert.ok(!(await store.listNotes()).notes.some((n) => n.id === note.id), 'trashed note hidden from normal list');
  await store.restoreNote(note.id);
  assert.ok((await store.listNotes()).notes.some((n) => n.id === note.id));
  await store.deleteNote(note.id);
  await store.deleteNote(note.id, { permanent: true });
  assert.ok(!store.readDataSync().notes.notes.some((n) => n.id === note.id));
});

test('emptyDrafts moves all draft notes to trash while preserving folder notes', async () => {
  const folder = await store.createFolder({ name: 'Keep Folder' });
  const folderNote = await store.createNote({ title: 'Keep In Folder', folderId: folder.id, content: 'stay' });
  const d1 = await store.createNote({ title: 'Draft One', content: 'draft 1' });
  const d2 = await store.createNote({ title: 'Draft Two', content: 'draft 2' });

  const res = await store.emptyDrafts();
  assert.ok(res.moved >= 2, 'at least both drafts moved');
  assert.ok(res.ids.includes(d1.id) && res.ids.includes(d2.id));

  const trashed = (await store.listNotes({ includeTrash: true })).notes;
  assert.ok(trashed.some((n) => n.id === d1.id), 'draft 1 in trash');
  assert.ok(trashed.some((n) => n.id === d2.id), 'draft 2 in trash');
  assert.ok((await store.listNotes()).notes.some((n) => n.id === folderNote.id), 'folder note untouched');

  await store.restoreNote(d1.id);
  const restored = await store.getNote(d1.id);
  assert.equal(restored.note.folderId, null, 'restored draft returns to drafts');
  assert.equal(restored.content, 'draft 1');
});

test('daily note is idempotent and links today/overdue tasks', async () => {
  const dueTask = await store.createTask({ title: 'Due today', dueDate: todayLocal(), parse: false });
  const first = await store.dailyNote();
  assert.equal(first.created, true);
  assert.ok(first.note.title === todayLocal());
  const again = await store.dailyNote();
  assert.equal(again.created, false);
  assert.equal(again.note.id, first.note.id);
  const body = (await store.getNote(first.note.id)).content;
  assert.ok(body.includes('## 今日任务'));
  const task = store.readDataSync().tasks.tasks.find((t) => t.id === dueTask.id);
  assert.ok(task.linkedNoteIds.includes(first.note.id), 'task links back to Daily Note');
});

test('bookmarks, groups, search, duplicates merge and HTML import', async () => {
  const g = await store.saveGroup({ name: 'Tools' });
  const b1 = await store.createBookmark({ url: 'example.com', title: 'Example', tags: ['工具'], groupId: g.id });
  assert.equal(b1.url, 'https://example.com/');
  assert.ok(b1.favicon.startsWith('/api/favicon'));
  const b2 = await store.createBookmark({ url: 'https://example.com', title: 'Example Duplicate', tags: ['dup'], groupId: g.id });
  const found = store.listBookmarks({ q: 'example' });
  assert.equal(found.total, 2);
  const dups = store.findDuplicateBookmarks();
  const group = dups.groups.find((x) => x.bookmarks.some((b) => b.id === b1.id));
  assert.ok(group && group.count === 2);
  const merged = await store.mergeDuplicateBookmarks({ keepId: b1.id, duplicateIds: [b2.id] });
  assert.equal(merged.removed, 1);
  assert.ok(merged.kept.tags.includes('dup'), 'tags merged');
  assert.equal(store.listBookmarks({ q: 'example' }).total, 1);

  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3 ADD_DATE="1">Imported</H3>
  <DL><p>
    <DT><A HREF="https://example.org/a" ADD_DATE="2">Org A</A>
    <DT><A HREF="https://example.org/b" TAGS="x,y">Org B</A>
  </DL><p>
  <DT><A HREF="https://docs.python.org" ADD_DATE="3">Python Docs</A>
</DL><p>`;
  const imported = await store.importBookmarksHtml(html, {});
  assert.equal(imported.added, 3);
  assert.ok(imported.foldersCreated >= 1);
  const again = await store.importBookmarksHtml(html, {});
  assert.equal(again.added, 0, 'duplicate URLs are skipped');
  assert.equal(again.skipped, 3);
  const toolsGroup = store.listBookmarks({ pageSize: 1 }).groups.find((x) => x.name === 'Tools');
  await store.deleteGroup(toolsGroup.id);
  assert.ok(store.listBookmarks({ pageSize: 1 }).groups.every((x) => x.id !== toolsGroup.id));
  assert.equal(store.readDataSync().bookmarks.bookmarks.find((b) => b.id === b1.id).groupId, null);
});

test('tasks: natural language, subtasks, recurrence renewal, batch and lists', async () => {
  const task = await store.createTask({ title: 'Pay bill tomorrow !high #finance' });
  assert.equal(task.title, 'Pay bill');
  assert.equal(task.priority, 'high');
  assert.equal(task.dueDate, tomorrowLocal());
  assert.deepEqual(task.tags, ['finance']);
  const withSub = await store.updateTask(task.id, {
    subtasks: [{ title: 'Collect invoice' }, { title: 'Transfer money' }],
  });
  assert.equal(withSub.task.subtasks.length, 2);
  const doneSub = await store.updateTask(task.id, {
    subtasks: withSub.task.subtasks.map((s, i) => ({ ...s, done: i === 0 })),
  });
  assert.equal(doneSub.task.subtasks.filter((s) => s.done).length, 1);

  const recurring = await store.createTask({
    title: 'Standup',
    dueDate: todayLocal(),
    recurrence: 'daily',
    parse: false,
  });
  const completed = await store.updateTask(recurring.id, { status: 'done' });
  assert.equal(completed.task.status, 'done');
  assert.ok(completed.nextOccurrence, 'recurring task spawns the next occurrence');
  assert.equal(completed.nextOccurrence.dueDate, tomorrowLocal());
  assert.equal(completed.nextOccurrence.status, 'todo');

  const extra = await store.createTask({ title: 'Batch task', parse: false });
  const batch = await store.batchTasks({ ids: [extra.id], action: 'priority', priority: 'low' });
  assert.equal(batch.affected, 1);
  assert.equal(store.readDataSync().tasks.tasks.find((t) => t.id === extra.id).priority, 'low');
  await store.batchTasks({ ids: [extra.id], action: 'complete' });
  const cleared = await store.clearCompleted('');
  assert.ok(cleared.removed >= 2);

  const list = await store.createTaskList({ name: 'Sprint', color: 'rose' });
  const movable = await store.createTask({ title: 'Move task', parse: false });
  const moved = await store.updateTask(movable.id, { listId: list.id });
  assert.equal(moved.task.listId, list.id);
  const del = await store.deleteTaskList(list.id);
  assert.equal(del.movedTo !== list.id, true);
  assert.equal(store.readDataSync().tasks.tasks.find((t) => t.id === movable.id).listId, del.movedTo);
});

test('stickies convert to note or task (and switch privacy)', async () => {
  const s1 = await store.createSticky({ content: 'Idea one\nmore detail', tags: ['idea'], isPublic: true });
  assert.equal(s1.isPublic, true);
  assert.equal(s1.color, 'amber');
  const c1 = await store.convertSticky(s1.id, { to: 'note' });
  assert.equal(c1.kind, 'note');
  assert.ok(c1.note.title.startsWith('Idea one'));
  assert.ok(!store.readDataSync().stickies.stickies.some((s) => s.id === s1.id));

  const s2 = await store.createSticky({ content: 'Task idea' });
  assert.equal(s2.isPublic, false, 'stickies are private by default');
  const c2 = await store.convertSticky(s2.id, { to: 'task' });
  assert.equal(c2.kind, 'task');
  assert.equal(c2.task.title, 'Task idea');
});

test('sticky desktop geometry persists, clamps, and batch layout keeps content timestamps', async () => {
  const s = await store.createSticky({ content: 'Desktop sticky', x: 120, y: 80, width: 9999, height: 10 });
  assert.equal(s.x, 120);
  assert.equal(s.y, 80);
  assert.equal(s.width, 680, 'width clamps to desktop max');
  assert.equal(s.height, 150, 'height clamps to desktop min');

  const batch = await store.updateStickiesLayout([
    { id: s.id, x: -10, y: 40.7, width: 281.4, height: 221.6 },
    { id: 'missing-id', x: 1, y: 1, width: 300, height: 300 },
  ]);
  assert.equal(batch.updated, 1);
  let row = store.readDataSync().stickies.stickies.find((x) => x.id === s.id);
  assert.equal(row.x, 0, 'negative x clamps to zero');
  assert.equal(row.y, 41);
  assert.equal(row.width, 281);
  assert.equal(row.height, 222);

  const before = row.updatedAt;
  await new Promise((resolve) => setTimeout(resolve, 5));
  await store.updateStickiesLayout([{ id: s.id, x: 10, y: 12, width: 300, height: 200 }]);
  row = store.readDataSync().stickies.stickies.find((x) => x.id === s.id);
  assert.equal(row.updatedAt, before, 'layout-only saves must not touch content timestamps');
  assert.deepEqual([row.x, row.y, row.width, row.height], [10, 12, 300, 200]);
});

test('stickies can be created blank and cleared again (Windows-style in-card writing)', async () => {
  const blank = await store.createSticky({ content: '', color: 'sky' });
  assert.equal(blank.content, '');
  const typed = await store.updateSticky(blank.id, { content: 'typed inside the card' });
  assert.equal(typed.content, 'typed inside the card');
  const cleared = await store.updateSticky(blank.id, { content: '' });
  assert.equal(cleared.content, '', 'clearing a sticky from inside its card must be allowed');
});

test('clip bookmarks keep multi-group membership, note excerpts and URL duplicate lookup', async () => {
  const g1 = await store.saveGroup({ name: 'Clip Work' });
  const g2 = await store.saveGroup({ name: 'Clip Reading' });
  const bm = await store.createBookmark({
    url: 'https://clip.example.com/page',
    title: 'Clip Page',
    note: 'selected excerpt',
    groupIds: [g1.id, g2.id],
    tags: ['clip', 'docs'],
    pinned: true,
  });
  assert.equal(bm.groupId, g1.id);
  assert.deepEqual(bm.groupIds, [g1.id, g2.id]);
  assert.equal(bm.description, 'selected excerpt');
  assert.ok(store.listBookmarks({ groupId: g1.id }).bookmarks.some((b) => b.id === bm.id));
  assert.ok(store.listBookmarks({ groupId: g2.id }).bookmarks.some((b) => b.id === bm.id));
  assert.equal(store.findBookmarkByUrl('https://clip.example.com/page#section').bookmark.id, bm.id);
  assert.equal(store.findBookmarkByUrl('https://no-such-bookmark.example.com/').bookmark, null);

  await store.deleteGroup(g1.id);
  const row = store.readDataSync().bookmarks.bookmarks.find((b) => b.id === bm.id);
  assert.ok(!(row.groupIds || []).includes(g1.id));
  assert.ok((row.groupIds || []).includes(g2.id));
  assert.equal(row.groupId, g2.id);
});

test('contacts CRUD and channel validation', async () => {
  const contact = await store.createContact({
    name: 'Jane Doe',
    organization: 'Acme',
    team: 'SRE',
    timezone: 'Asia/Shanghai',
    relation: 'upstream',
    channels: [
      { type: 'email', value: 'jane@acme.com' },
      { type: 'symphony', value: 'jane.doe' },
    ],
  });
  assert.equal(contact.channels[0].primary, true);
  assert.equal(contact.relation, 'upstream');
  await assert.rejects(
    () => store.createContact({ name: 'Bad', channels: [{ type: 'carrier-pigeon', value: 'x' }] }),
    /不支持的渠道类型/,
  );
  const updated = await store.updateContact(contact.id, { pinned: true, channels: [{ type: 'email', value: 'jane@acme.com', primary: true }] });
  assert.equal(updated.pinned, true);
  assert.equal(updated.channels.length, 1);
  const found = store.listContacts({ q: 'symphony jane' });
  assert.equal(found.total, 0, 'search reflects updated channels');
  const foundEmail = store.listContacts({ q: 'jane acme' });
  assert.equal(foundEmail.total, 1);
  await store.deleteContact(contact.id);
  assert.equal(store.listContacts({}).total, 0);
});

test('graph links notes, bookmarks, tasks, tags and folders', async () => {
  const n1 = await store.createNote({ title: 'Graph A', content: 'links to [[Graph B]]', tags: ['graph'] });
  const n2 = await store.createNote({ title: 'Graph B', content: 'no links' });
  const bm = await store.createBookmark({ url: 'https://graph.example.com', title: 'Graph Bookmark', linkedNoteIds: [n1.id] });
  const task = await store.createTask({ title: 'Graph task', parse: false, linkedNoteIds: [n2.id] });
  const graph = store.buildGraph();
  const idA = `note:${n1.id}`;
  const idB = `note:${n2.id}`;
  assert.ok(graph.edges.some((e) => e.source === idA && e.target === idB && e.type === 'wikilink'));
  assert.ok(graph.edges.some((e) => e.source === idA && e.target === `bookmark:${bm.id}`));
  assert.ok(graph.edges.some((e) => e.source === `task:${task.id}` && e.target === idB));
  assert.ok(graph.nodes.some((n) => n.id === 'tag:graph'));
  assert.ok(graph.nodes.every((n) => n.degree >= 0));
});

test('showcase privacy filter and workbench aggregate', async () => {
  const pub = await store.createNote({ title: 'Public Note', content: 'public body', isPublic: true });
  const priv = await store.createNote({ title: 'Private Note', content: 'private body' });
  await store.createSticky({ content: 'Public spark', isPublic: true });
  await store.createSticky({ content: 'Private spark' });
  const publicBm = await store.createBookmark({ url: 'https://featured.example.com', title: 'Featured', pinned: true });

  const showcase = store.buildShowcase();
  const titles = showcase.notes.map((n) => n.title);
  assert.ok(titles.includes('Public Note'));
  assert.ok(!titles.includes('Private Note'), 'private note must not leak');
  assert.ok(showcase.sparks.every((s) => s.isPublic));
  assert.ok(!('tasks' in showcase) && !('contacts' in showcase), 'tasks and contacts never exposed');
  assert.ok(showcase.featured.some((b) => b.id === publicBm.id));

  const privateView = store.buildShowcase({ includePrivate: true });
  assert.ok(privateView.notes.some((n) => n.id === priv.id));
  assert.equal(privateView.includePrivate, true);

  const wb = store.buildWorkbench({ full: true });
  assert.ok(wb.notes.length >= 2);
  assert.ok(wb.bookmarks.length >= 1);
  assert.ok(wb.insights.counts.notes >= 2);
  assert.equal(wb.noteFolders.length, store.readDataSync().notes.folders.length);
  assert.ok(pub.excerpt.length > 0);
});

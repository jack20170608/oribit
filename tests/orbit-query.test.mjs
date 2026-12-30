import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createTmpOrbit, todayLocal } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-query');
const store = await import('../lib/store.js');
const { parseOrbitQuery, executeOrbitQuery } = await import('../lib/orbit-query.js');

after(() => tmp.cleanup());

test('orbit-query parser: syntax errors, unknown fields, limit clamp and comma tags', () => {
  assert.throws(() => parseOrbitQuery('type: notes\nnot a pair'), /缺少冒号/);
  assert.throws(() => parseOrbitQuery('type: notes\nexplode: true'), /不支持的字段/);
  assert.throws(() => parseOrbitQuery('type: users'), /不支持的 type/);
  const q = parseOrbitQuery('type: notes\ntag: a, b\nlimit: 999\n# comment\n// another comment\npinned: true');
  assert.equal(q.type, 'notes');
  assert.deepEqual(q.tags, ['a', 'b']);
  assert.equal(q.limit, 50, 'limit is clamped to 50');
  assert.equal(q.pinned, true);
  const q2 = parseOrbitQuery('limit: 0');
  assert.equal(q2.limit, 1);
  assert.equal(q2.type, 'notes', 'type defaults to notes');
});

test('orbit-query notes: folder recursion, series, tag AND, public, q, sort and MOC exclusion', async () => {
  const parent = await store.createFolder({ name: 'Q Parent' });
  const child = await store.createFolder({ name: 'Q Child', parentId: parent.id });
  const n1 = await store.createNote({
    title: 'Query Alpha',
    folderId: parent.id,
    content: 'alpha body settlement',
    tags: ['qtag', 'second'],
    series: 'Q Series',
    isPublic: true,
    pinned: true,
  });
  const n2 = await store.createNote({ title: 'Query Beta', folderId: child.id, content: 'beta', tags: ['qtag'] });
  const trashed = await store.createNote({ title: 'Query Trashed', folderId: child.id, content: 'gone' });
  await store.deleteNote(trashed.id);

  const byParent = executeOrbitQuery('type: notes\nfolder: Q Parent');
  assert.ok(byParent.items.some((n) => n.id === n1.id), 'parent folder matches own notes');
  assert.ok(byParent.items.some((n) => n.id === n2.id), 'parent folder recursively matches children');
  assert.ok(!byParent.items.some((n) => n.id === trashed.id), 'trash excluded');
  assert.ok(!byParent.items.some((n) => String(n.title).includes('目录总览')), 'MOC notes excluded');

  const byTags = executeOrbitQuery('type: notes\ntags: qtag, second');
  assert.deepEqual(byTags.items.map((n) => n.id), [n1.id]);
  const bySeries = executeOrbitQuery('type: notes\nseries: Q Series');
  assert.equal(bySeries.total, 1);
  const pub = executeOrbitQuery('type: notes\npublic: true');
  assert.ok(pub.items.every((n) => n.isPublic));
  assert.ok(pub.items.some((n) => n.id === n1.id));
  const q = executeOrbitQuery('type: notes\nq: settlement');
  assert.ok(q.items.some((n) => n.id === n1.id));
  const titleSorted = executeOrbitQuery('type: notes\nsort: title\nlimit: 2');
  assert.equal(titleSorted.items.length, 2);
  const limited = executeOrbitQuery('type: notes\nlimit: 1');
  assert.equal(limited.items.length, 1);
  assert.equal(limited.total, byParent.total);
});

test('orbit-query tasks: status, overdue, priority, list and due sort', async () => {
  const list = await store.createTaskList({ name: 'Q List' });
  const today = await store.createTask({ title: 'Due today task', dueDate: todayLocal(), priority: 'high', listId: list.id, parse: false });
  const overdue = await store.createTask({ title: 'Overdue task', dueDate: '2000-01-01', priority: 'low', listId: list.id, parse: false });
  const done = await store.createTask({ title: 'Done task', parse: false });
  await store.updateTask(done.id, { status: 'done' });
  const open = executeOrbitQuery('type: tasks\nstatus: open');
  assert.ok(open.items.some((t) => t.id === today.id));
  assert.ok(!open.items.some((t) => t.id === done.id));
  const over = executeOrbitQuery('type: tasks\nstatus: overdue');
  assert.deepEqual(over.items.map((t) => t.id), [overdue.id]);
  const high = executeOrbitQuery('type: tasks\npriority: high\nstatus: open');
  assert.ok(high.items.every((t) => t.priority === 'high'));
  const byList = executeOrbitQuery('type: tasks\nlist: Q List');
  assert.equal(byList.total, 2);
  const sorted = executeOrbitQuery('type: tasks\nlist: Q List\nsort: due');
  assert.equal(sorted.items[0].id, overdue.id, 'earliest due date first');
  assert.throws(() => executeOrbitQuery('type: tasks\nstatus: nope'), /不支持的 status/);
});

test('orbit-query bookmarks: group recursion, tags, title and q', async () => {
  const g = await store.saveGroup({ name: 'Q Group' });
  const child = await store.saveGroup({ name: 'Q Sub', parentId: g.id });
  const b1 = await store.createBookmark({ url: 'https://q.example.com/a', title: 'Query Bookmark A', tags: ['qtool'], groupId: g.id, pinned: true });
  const b2 = await store.createBookmark({ url: 'https://q.example.com/b', title: 'Query Bookmark B', tags: ['qtool'], groupId: child.id });
  const byGroup = executeOrbitQuery('type: bookmarks\ngroup: Q Group');
  assert.ok(byGroup.items.some((b) => b.id === b1.id));
  assert.ok(byGroup.items.some((b) => b.id === b2.id), 'nested group included');
  const tag = executeOrbitQuery('type: bookmarks\ntag: qtool');
  assert.equal(tag.total, 2);
  const title = executeOrbitQuery('type: bookmarks\ntitle: Bookmark A');
  assert.deepEqual(title.items.map((b) => b.id), [b1.id]);
  const q = executeOrbitQuery('type: bookmarks\nq: q.example.com/b');
  assert.deepEqual(q.items.map((b) => b.id), [b2.id]);
  const pinned = executeOrbitQuery('type: bookmarks\npinned: true');
  assert.ok(pinned.items.every((b) => b.pinned));
});

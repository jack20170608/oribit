import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createTmpOrbit } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-search');
const store = await import('../lib/store.js');
const { parseQuery, searchNotes, searchBookmarks, searchAll } = await import('../lib/search-engine.js');
const { InvertedIndex, tokenize } = await import('../lib/search-index.js');

after(() => tmp.cleanup());

test('parseQuery understands AND terms, phrases, exclusions and field operators', () => {
  const q = parseQuery('redis 限流 -草稿 tag:架构 "token bucket" is:public is:pinned title:周报 folder:日记');
  assert.deepEqual(q.terms, ['redis', '限流']);
  assert.deepEqual(q.notTerms, ['草稿']);
  assert.deepEqual(q.include.tag, ['架构']);
  assert.deepEqual(q.phrases, ['token bucket']);
  assert.deepEqual(q.include.is, ['public', 'pinned']);
  assert.equal(q.fields.title.value, '周报');
  assert.equal(q.fields.folder.value, '日记');
  assert.deepEqual(parseQuery('#风控 -tag:归档').exclude.tag, ['归档']);
});

test('notes search: AND terms, phrase, exclusion, tag, title, is:public/pinned, folder', async () => {
  const folder = await store.createFolder({ name: 'Search Folder' });
  const a = await store.createNote({
    title: 'Redis 限流设计',
    folderId: folder.id,
    content: 'Token bucket 令牌桶实现，redis 限流方案。',
    tags: ['架构', 'redis'],
    isPublic: true,
    pinned: true,
  });
  const b = await store.createNote({ title: 'Redis 草稿', content: 'redis 限流 草稿内容 token bucket', tags: ['草稿'] });
  const c = await store.createNote({ title: '令牌桶笔记', content: '限流算法令牌桶', tags: ['架构'], series: 'SBL' });

  const and = await store.listNotes({ q: 'redis 限流' });
  assert.equal(and.total, 2);
  const excluded = await store.listNotes({ q: 'redis 限流 -草稿' });
  assert.deepEqual(excluded.notes.map((n) => n.id), [a.id]);
  const phrase = await store.listNotes({ q: '"token bucket"' });
  assert.equal(phrase.total, 2);
  const tag = await store.listNotes({ q: 'tag:架构 -redis' });
  assert.ok(tag.notes.some((n) => n.id === c.id));
  const publicOnly = await store.listNotes({ q: 'is:public' });
  assert.deepEqual(publicOnly.notes.map((n) => n.id), [a.id]);
  const pinned = await store.listNotes({ q: 'is:pinned redis' });
  assert.deepEqual(pinned.notes.map((n) => n.id), [a.id]);
  const titleOnly = await store.listNotes({ q: 'title:周报' });
  assert.equal(titleOnly.total, 0);
  const folderSearch = await store.listNotes({ q: `folder:"Search Folder" redis` });
  assert.deepEqual(folderSearch.notes.map((n) => n.id), [a.id]);
  const exact = await store.listNotes({ q: 'Redis 限流设计' });
  assert.equal(exact.notes[0].id, a.id, 'exact title match ranks first');
});

test('palette limit is applied after relevance, not recency or pinning', async () => {
  const target = await store.createNote({ title: '发布手册', content: '操作步骤' });
  for (let i = 0; i < 6; i++) {
    await store.createNote({ title: `进展 ${i}`, content: '参考发布手册', pinned: true });
  }
  const result = await store.listNotes({ q: '发布手册', limit: 6 });
  assert.equal(result.total, 7);
  assert.equal(result.notes[0].id, target.id);
});

test('bookmark search: tags, exclusions, pinned and group operators', async () => {
  const group = await store.saveGroup({ name: 'Dev Tools' });
  await store.createBookmark({ url: 'https://docker.example.com', title: 'Docker Docs', tags: ['工具', 'docker'], groupId: group.id, pinned: true });
  await store.createBookmark({ url: 'https://old.example.com', title: 'Docker 旧版', tags: ['工具'], groupId: group.id });
  await store.createBookmark({ url: 'https://other.example.com', title: 'Other', tags: ['life'] });
  const result = await store.listBookmarks({ q: 'docker -旧版 tag:工具' });
  assert.equal(result.total, 1);
  assert.equal(result.bookmarks[0].title, 'Docker Docs');
  const pinned = await store.listBookmarks({ q: 'is:pinned' });
  assert.equal(pinned.total, 1);
  const byGroup = await store.listBookmarks({ q: 'group:"Dev Tools" docker' });
  assert.ok(byGroup.total >= 1);
  const all = await store.listBookmarks({ q: '' });
  assert.ok(all.total >= 3);
});

test('unified searchAll returns cross-module results', async () => {
  await store.createTask({ title: 'Orbit launch planning', parse: false });
  await store.createSticky({ content: 'Orbit launch idea' });
  await store.createContact({ name: 'Orbit Admin', organization: 'Orbit Corp', channels: [{ type: 'email', value: 'orbit@corp.com' }] });
  const data = store.readDataSync();
  const results = searchAll('orbit', data, {
    contentById: (id) => {
      const note = data.notes.notes.find((n) => n.id === id);
      return note ? store.getNoteContentCached(note) : '';
    },
  });
  const types = new Set(results.map((r) => r.type));
  assert.ok(types.has('note') || types.has('task'));
  assert.ok(types.has('task'));
  assert.ok(types.has('sticky'));
  assert.ok(types.has('contact'));
  const parsed = parseQuery('tag:架构');
  const direct = searchNotes(parsed, data);
  assert.ok(Array.isArray(direct));
  assert.ok(Array.isArray(searchBookmarks(parseQuery('tag:工具'), data)));
});

test('inverted index: CJK bigrams + Latin trigrams + incremental update', () => {
  assert.ok(tokenize('令牌桶').has('b:令牌'));
  assert.ok(tokenize('token').has('t:tok'));
  const index = new InvertedIndex();
  index.add('1', '令牌桶限流 redis token bucket');
  index.add('2', 'Mongodb sharding');
  assert.deepEqual([...index.search(['redis'])], ['1']);
  assert.deepEqual([...index.search(['令牌'])], ['1']);
  assert.equal(index.search(['mongodb']).size, 1);
  index.add('1', 'updated content only');
  assert.equal(index.search(['token']).size, 0, 'old terms removed on re-add');
  index.remove('2');
  assert.equal(index.search(['mongodb']).size, 0);
});

test('1000-note inverted index stays sub-5ms per query (warm)', () => {
  const index = new InvertedIndex();
  const topics = ['redis', '限流', 'kafka', '结算', 'SBL', 'token bucket', '架构', 'observability', 'postgres', '缓存'];
  for (let i = 0; i < 1000; i += 1) {
    index.add(`n${i}`, `Note ${i} ${topics[i % topics.length]} ${topics[(i * 7) % topics.length]} body text ${i * 13}`);
  }
  const queries = ['redis', '限流', 'token', 'kafka 结算', 'observability'];
  for (const q of queries) index.search(q.split(' '));
  const times = [];
  for (let round = 0; round < 5; round += 1) {
    for (const q of queries) {
      const start = performance.now();
      const result = index.search(q.split(' '));
      times.push(performance.now() - start);
      assert.ok(result instanceof Set);
    }
  }
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  assert.ok(median < 5, `median inverted-index query ${median.toFixed(3)}ms should stay < 5ms`);
});

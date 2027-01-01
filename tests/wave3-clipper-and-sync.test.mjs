import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createTmpOrbit } from './helpers.mjs';

const tmp = createTmpOrbit('orbit-wave3');
const store = await import('../lib/store.js');
const { extractArticle, parseHtmlArticle } = await import('../lib/web-clipper.js');
const { htmlToMarkdown } = await import('../lib/html-to-markdown.js');

after(() => tmp.cleanup());

test('web clipper extracts title, meta description and article markdown from raw HTML', () => {
  const html = `<html><head><title>Fallback</title>
    <meta property="og:title" content="Settlement Deep Dive">
    <meta name="description" content="How clearing queues behave under load">
    <link rel="icon" href="/favicon.png"></head>
    <body><header>Site nav</header><nav>Menu</nav>
    <article><h1>Settlement Deep Dive</h1><p>Root cause was <strong>queue backlog</strong> and <a href="/sop">retry SOP</a>.</p><p>${'More detail. '.repeat(30)}</p></article>
    <footer>Footer noise</footer></body></html>`;
  const article = extractArticle(html, 'https://blog.example.com/post/1');
  assert.equal(article.title, 'Settlement Deep Dive');
  assert.equal(article.description, 'How clearing queues behave under load');
  assert.equal(article.siteName, 'blog.example.com');
  assert.equal(article.favicon, 'https://blog.example.com/favicon.png');
  assert.match(article.markdown, /##? Settlement Deep Dive|# Settlement Deep Dive/);
  assert.match(article.markdown, /\*\*queue backlog\*\*/);
  assert.match(article.markdown, /\[retry SOP\]\(https:\/\/blog\.example\.com\/sop\)/);
  assert.ok(!article.markdown.includes('Site nav'));
  assert.equal(typeof parseHtmlArticle, 'function');
  assert.match(htmlToMarkdown('<p>a<br>b</p>'), /a\nb/);
});

test('importing markdown files parses frontmatter and export returns full markdown', async () => {
  const result = await store.importMarkdown([
    {
      name: 'Imported.md',
      content: '---\ntitle: Imported FM\ntags: [imported, batch]\npublic: true\nseries: Imported Series\n---\n# Imported\n\nBody of the imported note.',
    },
    { name: 'Plain.md', content: 'Just plain content' },
  ]);
  assert.equal(result.count, 2);
  const fm = result.notes.find((n) => n.title === 'Imported FM');
  assert.ok(fm);
  assert.equal(fm.isPublic, true);
  assert.deepEqual(fm.tags.sort(), ['batch', 'imported']);
  assert.equal(fm.series, 'Imported Series');
  const plain = result.notes.find((n) => n.title === 'Plain');
  assert.ok(plain);
  const exported = await store.exportNote(fm.id);
  assert.match(exported.markdown, /^---\n/);
  assert.match(exported.markdown, /title: Imported FM/);
  assert.match(exported.markdown, /Body of the imported note\./);
  assert.ok(exported.filename.endsWith('.md'));
});

test('JSON export / replace-restore roundtrip keeps metadata and note contents', async () => {
  await store.createNote({ title: 'Snapshot Note', content: 'snapshot content', tags: ['snap'] });
  const payload = await store.exportJson();
  assert.equal(payload.app, 'orbit');
  assert.ok(payload.data.notes.notes.length >= 1);
  assert.ok(Object.keys(payload.noteContents).length >= 1);
  const snapshotCount = payload.data.notes.notes.length;

  const extra = await store.createNote({ title: 'Extra After Snapshot', content: 'extra' });
  assert.ok(extra.id);
  const restored = await store.importJson(payload, { mode: 'replace' });
  assert.equal(restored.mode, 'replace');
  const data = store.readDataSync();
  assert.equal(data.notes.notes.length, snapshotCount);
  assert.ok(!data.notes.notes.some((n) => n.id === extra.id));
  const snap = data.notes.notes.find((n) => n.title === 'Snapshot Note');
  assert.ok(snap);
  const got = await store.getNote(snap.id);
  assert.equal(got.content, 'snapshot content');
});

test('ZIP export / restore roundtrip is lossless and creates a rollback snapshot', async () => {
  const marker = await store.createNote({ title: 'Zip Marker', content: 'zip marker content' });
  await store.updateNote(marker.id, { content: 'zip marker content v2' });
  const zip = await store.exportZip();
  assert.ok(zip.buffer.length > 100);
  assert.match(zip.filename, /^orbit-backup-\d{4}-\d{2}-\d{2}\.zip$/);
  const countBefore = (await store.listNotes()).total;

  const extra = await store.createNote({ title: 'Will Vanish On Restore', content: 'temporary' });
  assert.ok(extra.id);
  const result = await store.restoreZip(zip.buffer);
  assert.ok(result.files > 0);
  assert.ok(fs.existsSync(result.rollbackDir), 'pre-restore rollback copy exists');
  const after = await store.listNotes();
  assert.equal(after.total, countBefore, 'notes restored to the snapshot state');
  assert.ok(!after.notes.some((n) => n.title === 'Will Vanish On Restore'));
  const markerNow = await store.getNote(marker.id);
  assert.equal(markerNow.content, 'zip marker content v2');
  const bundle = path.join(store.currentPaths().notesDir, ...markerNow.note.bundleDir.split('/'), 'index.md');
  assert.ok(fs.existsSync(bundle));
  assert.ok(fs.existsSync(path.join(store.currentPaths().dataRoot, 'tasks', 'tasks.yaml')));
  await assert.rejects(() => store.restoreZip(Buffer.from('not-a-zip')), /ZIP/);
});

test('an incomplete ZIP never replaces the existing vault', async () => {
  const { createZip, extractZip } = await import('../lib/zip.js');
  const marker = await store.createNote({ title: 'Keep original', content: 'still here' });
  const files = extractZip((await store.exportZip()).buffer);
  files.find((f) => f.path === 'tasks/tasks.yaml').path = 'tasks/not-tasks.yaml';
  await assert.rejects(store.restoreZip(createZip(files)), /备份缺少/);
  store.resetStoreCache();
  assert.equal((await store.getNote(marker.id)).content, 'still here');
  assert.equal(fs.readdirSync(tmp.dir).some((name) => name.startsWith('data.restore-')), false);
});

test('workbench payload and graph are generated from the restored store', async () => {
  const wb = store.buildWorkbench({ full: true });
  assert.ok(wb.storeVersion > 0);
  assert.ok(Array.isArray(wb.tasks) && Array.isArray(wb.stickies));
  assert.ok(wb.insights && wb.insights.trend.length === 14);
  const graph = store.buildGraph();
  assert.ok(graph.nodes.length > 0);
  assert.ok(graph.stats.nodes === graph.nodes.length);
});

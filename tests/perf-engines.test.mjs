import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, extractToc, headingSlug } from '../lib/markdown-render.js';
import { renderMarkdownCached, clearMarkdownCache, markdownCacheStats } from '../lib/markdown-lexer-cache.js';
import { compareLexAsc, buildTree } from '../lib/api.js';
import { makeExcerpt, extractKeywords, stripMarkdown } from '../lib/keywords.js';
import { InvertedIndex } from '../lib/search-index.js';
import { htmlToMarkdown, decodeEntities } from '../lib/html-to-markdown.js';
import { parseTaskInput, nextRecurrenceDate } from '../lib/task-parser.js';
import { parseEmailString, contactEmailString, primaryChannel, channelHref, localTimeFor, CHANNEL_TYPES } from '../lib/contact-utils.js';

test('markdown renderer: headings, wikilinks, KaTeX, callouts, code, mermaid, tables, sanitize', () => {
  const md = `# Orbit 指南

See [[Target Note]] and [[Target Note|alias]].

Inline math $E=mc^2$ and block:

$$
\\int_0^1 x^2 dx
$$

> [!NOTE] 提醒
> 这是 **callout** 内容

\`\`\`js
const x = 1;
\`\`\`

\`\`\`mermaid
flowchart LR
  A-->B
\`\`\`

\`\`\`orbit-query
type: notes
limit: 3
\`\`\`

| 列 | 值 |
| --- | --- |
| a | 1 |

- [ ] task item

<script>alert('xss')</script>

<img src=x onerror=alert(1)>
`;
  const html = renderMarkdown(md, { noteTitles: ['Target Note'] });
  assert.match(html, /<h1 id="orbit-指南">/);
  assert.match(html, /class="wikilink"/);
  assert.match(html, /data-wikilink="Target Note"/);
  assert.match(html, />alias</);
  assert.match(html, /class="katex"/);
  assert.match(html, /class="katex-display"/);
  assert.match(html, /class="callout" data-callout="note"/);
  assert.match(html, /<div class="callout-title">提醒<\/div>/);
  assert.match(html, /class="code-block"/);
  assert.match(html, /class="hljs-keyword"/);
  assert.match(html, /<pre class="mermaid"/);
  assert.match(html, /data-orbit-query="type: notes/);
  assert.match(html, /class="table-wrap"/);
  assert.match(html, /type="checkbox"/);
  assert.ok(!html.includes('<script'), 'script tags stripped');
  assert.ok(!/onerror=/i.test(html), 'event handler attributes stripped');
});

test('wikilinks inside code blocks are left untouched; missing links marked', () => {
  const html = renderMarkdown('`[[Not A Link]]`\n\n```\n[[Still Code]]\n```\n\n[[Ghost]]', { noteTitles: ['Real'] });
  assert.ok(html.includes('[[Not A Link]]'));
  assert.ok(html.includes('[[Still Code]]'));
  assert.match(html, /class="wikilink wikilink-missing"[^>]*data-wikilink="Ghost"/);
});

test('extractToc ids match rendered heading ids and skip code fences', () => {
  const md = '# Alpha\n\n## Beta `code`\n\n```\n# Not a heading\n```\n\n### Gamma\n\n# Alpha\n';
  const toc = extractToc(md);
  const html = renderMarkdown(md);
  assert.deepEqual(toc.map((t) => t.id), ['alpha', 'beta-code', 'gamma', 'alpha-2']);
  for (const h of toc) assert.ok(html.includes(`id="${h.id}"`), `rendered heading #${h.id}`);
  assert.equal(toc.length, 4);
  assert.equal(headingSlug('Hello, World! 你好'), 'hello-world-你好');
});

test('markdown render cache returns identical HTML and respects LRU bound', () => {
  clearMarkdownCache();
  const md = '# Cached\n\n' + 'token bucket '.repeat(50);
  const first = renderMarkdownCached(md);
  const stats1 = markdownCacheStats();
  const second = renderMarkdownCached(md);
  assert.equal(first, second);
  assert.equal(stats1.entries, 1);
  for (let i = 0; i < 80; i += 1) renderMarkdownCached(`# Doc ${i}\n\ncontent ${i}`);
  assert.ok(markdownCacheStats().entries <= 60, 'cache stays bounded');
});

test('keyword extraction, excerpts and natural ordering', () => {
  assert.equal(
    stripMarkdown('# Title\n\n**bold** [link](https://x) `code`').replace(/\s+/g, ' '),
    'Title bold link code',
  );
  assert.ok(makeExcerpt('A '.repeat(300), 80).length <= 80);
  const kws = extractKeywords('# 结算超时故障复盘\n\n下游清算队列积压导致 settlement timeout, kafka lag 与 settlement 重试。', 8);
  assert.ok(kws.includes('settlement') || kws.includes('结算'));
  assert.ok(kws.some((k) => /超时|复盘|故障|清算|settlement/.test(k)));

  assert.ok(compareLexAsc('01', '02') < 0);
  assert.ok(compareLexAsc('02', '10') < 0);
  assert.ok(compareLexAsc('10', '10') === 0);
  assert.ok(compareLexAsc('apple', 'banana') < 0);
  const tree = buildTree([
    { id: 'b', name: '02-B', parentId: null, order: 1 },
    { id: 'a', name: '01-A', parentId: null, order: 0 },
    { id: 'c', name: '10-C', parentId: null, order: 2 },
    { id: 'a1', name: 'child', parentId: 'a', order: 0 },
  ]);
  assert.deepEqual(tree.map((n) => n.id), ['a', 'b', 'c']);
  assert.equal(tree[0].children[0].id, 'a1');
});

test('HTML to Markdown + task parser + contact utilities', () => {
  const md = htmlToMarkdown(
    '<article><h1>Title</h1><p>Hello <strong>world</strong> &amp; <a href="/docs">docs</a></p><ul><li>One</li><li>Two</li></ul><pre><code class="language-js">const a = 1;</code></pre><img src="/x.png" alt="pic"></article>',
    { baseUrl: 'https://example.com/base/' },
  );
  assert.match(md, /# Title/);
  assert.match(md, /\*\*world\*\*/);
  assert.match(md, /\[docs\]\(https:\/\/example\.com\/docs\)/);
  assert.match(md, /- One/);
  assert.match(md, /```js\nconst a = 1;\n```/);
  assert.match(md, /!\[pic\]\(https:\/\/example\.com\/x\.png\)/);
  assert.equal(decodeEntities('&lt;tag&gt; &#35; &#x41; &amp;'), '<tag> # A &');

  const parsed = parseTaskInput('明天交周报 !high #工作 每天');
  assert.equal(parsed.title, '交周报');
  assert.equal(parsed.priority, 'high');
  assert.deepEqual(parsed.tags, ['工作']);
  assert.equal(parsed.recurrence, 'daily');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(parsed.dueDate));
  assert.equal(nextRecurrenceDate('2026-01-30', 'weekly'), '2026-02-06');
  assert.equal(nextRecurrenceDate('2026-01-31', 'monthly'), '2026-03-03');

  const emails = parseEmailString('张三 <zhang@corp.com>; li@corp.com, "Quoted" <q@corp.com>');
  assert.equal(emails.length, 3);
  assert.equal(emails[0].name, '张三');
  const contact = {
    name: 'Jane',
    channels: [
      { type: 'email', value: 'jane@corp.com' },
      { type: 'team_email', value: 'team@corp.com' },
      { type: 'symphony', value: 'jane.doe', primary: true },
    ],
  };
  assert.equal(contactEmailString(contact), 'jane@corp.com; team@corp.com');
  assert.equal(primaryChannel(contact).type, 'symphony');
  assert.equal(channelHref({ type: 'email', value: 'a@b.com' }), 'mailto:a@b.com');
  assert.ok(channelHref({ type: 'teams', value: 'a@b.com' }).startsWith('https://teams.microsoft.com/'));
  assert.equal(CHANNEL_TYPES.length, 10);
  assert.ok(localTimeFor('Asia/Shanghai').time);
});

test('incremental search index build for 1000 docs is fast', () => {
  const index = new InvertedIndex();
  const start = performance.now();
  for (let i = 0; i < 1000; i += 1) index.add(`n${i}`, `Doc ${i} redis token bucket 令牌桶 限流 ${i % 37}`);
  const buildMs = performance.now() - start;
  const qStart = performance.now();
  const hits = index.search(['redis', '限流']);
  const queryMs = performance.now() - qStart;
  assert.equal(hits.size, 1000);
  assert.ok(buildMs < 800, `index build took ${buildMs.toFixed(1)}ms`);
  assert.ok(queryMs < 10, `query took ${queryMs.toFixed(2)}ms`);
});

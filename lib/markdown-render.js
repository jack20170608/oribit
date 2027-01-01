import { Marked } from 'marked';
import katex from 'katex';
import hljs from 'highlight.js/lib/common';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import nginx from 'highlight.js/lib/languages/nginx';
import powershell from 'highlight.js/lib/languages/powershell';
import groovy from 'highlight.js/lib/languages/groovy';

hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('nginx', nginx);
hljs.registerLanguage('powershell', powershell);
hljs.registerLanguage('groovy', groovy);

/* ------------------------------ escaping -------------------------------- */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/\n/g, '&#10;');
}

function stripTags(html) {
  return String(html ?? '').replace(/<[^>]*>/g, '');
}

function decodeBasicEntities(text) {
  return String(text ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/* ------------------------------- headings ------------------------------- */

export function headingSlug(text) {
  const base = String(text ?? '')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return base || 'section';
}

function plainInline(md) {
  return decodeBasicEntities(
    stripTags(
      String(md ?? '')
        .replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, (_m, t, label) => label || t)
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/[*_~]/g, ''),
    ),
  ).trim();
}

/**
 * Extract headings (same ids the renderer produces). Scans line-by-line while
 * skipping fenced code blocks.
 */
export function extractToc(markdown, { maxDepth = 3 } = {}) {
  const lines = String(markdown ?? '').split('\n');
  let fence = null;
  const counts = new Map();
  const all = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].replace(/\r$/, '');
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) fence = marker;
      else if (marker === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = plainInline(m[2]);
    if (!text) continue;
    const base = headingSlug(text);
    const n = (counts.get(base) || 0) + 1;
    counts.set(base, n);
    const id = n === 1 ? base : `${base}-${n}`;
    all.push({ depth: m[1].length, text, id, line: i + 1 });
  }
  return all.filter((h) => h.depth <= maxDepth);
}

/* -------------------------- outside-code mapping ------------------------- */

/**
 * Apply fn to all markdown text except fenced code blocks and inline code.
 * Code is re-attached verbatim so marked can still tokenize it normally.
 */
function mapOutsideCode(markdown, fn) {
  const src = String(markdown ?? '');
  const fenceRe = /(^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\2[ \t]*$)/gm;
  const parts = [];
  let last = 0;
  let m;
  while ((m = fenceRe.exec(src))) {
    if (m.index > last) parts.push(processInline(src.slice(last, m.index), fn));
    parts.push(m[1]);
    last = fenceRe.lastIndex;
  }
  if (last < src.length) parts.push(processInline(src.slice(last), fn));
  return parts.join('');
}

function processInline(text, fn) {
  const inlineRe = /(`+[^`]*?`+)/g;
  const chunks = [];
  let last = 0;
  let m;
  while ((m = inlineRe.exec(text))) {
    if (m.index > last) chunks.push(fn(text.slice(last, m.index)));
    chunks.push(m[1]);
    last = inlineRe.lastIndex;
  }
  if (last < text.length) chunks.push(fn(text.slice(last)));
  return chunks.join('');
}

/* ------------------------------- sanitize -------------------------------- */

function sanitizeHtml(html) {
  return String(html ?? '')
    .replace(/<\s*(script|style|iframe|object|embed|form|meta|link|base)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|form|meta|link|base)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/href\s*=\s*("|')\s*javascript:[\s\S]*?\1/gi, 'href="#"')
    .replace(/src\s*=\s*("|')\s*javascript:[\s\S]*?\1/gi, 'src=""');
}

/* ----------------------------- code rendering ---------------------------- */

function renderCodeBlock({ text, lang }) {
  const language = String(lang || '')
    .split(/\s+/)[0]
    .toLowerCase();
  const code = String(text ?? '');
  if (language === 'mermaid') {
    const encoded = encodeURIComponent(code);
    return `<div class="mermaid-block"><pre class="mermaid" data-code="${encoded}">${escapeHtml(code)}</pre></div>`;
  }
  if (language === 'orbit-query' || language === 'query') {
    return `<div class="orbit-query-block" data-orbit-query="${escapeAttr(code)}"><div class="px-3 py-2 text-xs text-muted-foreground">正在执行 orbit-query…</div></div>`;
  }
  let highlighted;
  try {
    if (language && hljs.getLanguage(language)) {
      highlighted = hljs.highlight(code, { language, ignoreIllegals: true }).value;
    } else {
      highlighted = escapeHtml(code);
    }
  } catch {
    highlighted = escapeHtml(code);
  }
  const label = language || 'text';
  return `<div class="code-block"><div class="code-block-head"><span>${escapeHtml(label)}</span><button type="button" class="code-block-copy" data-copy-code="1" aria-label="复制代码">复制</button></div><pre><code class="hljs language-${escapeHtml(label)}">${highlighted}</code></pre></div>`;
}

/* ------------------------------ callouts --------------------------------- */

function transformCallouts(html) {
  return String(html).replace(/<blockquote>([\s\S]*?)<\/blockquote>/g, (whole, inner) => {
    const marker = /^\s*(?:<p>)?\s*\[!([a-zA-Z]+)\][+-]?\s*([^\n<]*)/.exec(inner);
    if (!marker) return whole;
    const type = marker[1].toLowerCase();
    const defaultTitles = {
      note: 'NOTE',
      tip: 'TIP',
      hint: 'HINT',
      important: 'IMPORTANT',
      warning: 'WARNING',
      caution: 'CAUTION',
      danger: 'DANGER',
      error: 'ERROR',
      question: 'QUESTION',
      faq: 'FAQ',
      example: 'EXAMPLE',
      quote: 'QUOTE',
      success: 'SUCCESS',
      todo: 'TODO',
      abstract: 'ABSTRACT',
      info: 'INFO',
    };
    const title = marker[2].trim() || defaultTitles[type] || type.toUpperCase();
    let body = inner.replace(/^\s*(?:<p>)?\s*\[!([a-zA-Z]+)\][+-]?\s*[^\n<]*/, (m0) => (m0.includes('<p>') ? '<p>' : ''));
    body = body.replace(/<p>\s*<\/p>/g, '');
    return `<div class="callout" data-callout="${escapeAttr(type)}"><div class="callout-title">${escapeHtml(title)}</div><div class="callout-body">${body}</div></div>`;
  });
}

/* ------------------------------- renderer -------------------------------- */

export function renderMarkdown(markdown, { noteTitles = null } = {}) {
  const src = String(markdown ?? '');
  const mathStore = [];
  const rawStore = [];
  const slugCounts = new Map();
  const noteTitleSet = noteTitles ? new Set(noteTitles.map((t) => String(t).toLowerCase())) : null;

  // 1) protect math + wikilinks outside code
  const preprocessed = mapOutsideCode(src, (chunk) => {
    let out = chunk;
    // display math first
    out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => {
      let html;
      try {
        html = katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false, strict: 'ignore', output: 'html' });
      } catch {
        html = `<code>${escapeHtml(expr)}</code>`;
      }
      const token = `ORBITMATHPLACEHOLDER${mathStore.length}END`;
      mathStore.push(html);
      return token;
    });
    // inline math ($...$) — skip escaped \$
    out = out.replace(/(^|[^\\$])\$([^\n$]+?)\$/g, (m, prefix, expr) => {
      if (/^\s|\s$/.test(expr) && !/^\S/.test(expr)) return m;
      let html;
      try {
        html = katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false, strict: 'ignore', output: 'html' });
      } catch {
        html = escapeHtml(m);
      }
      const token = `ORBITMATHPLACEHOLDER${mathStore.length}END`;
      mathStore.push(html);
      return `${prefix}${token}`;
    });
    // wikilinks
    out = out.replace(/\[\[([^\]|#\n]+)(?:#([^\]|\n]+))?(?:\|([^\]\n]+))?\]\]/g, (_m, target, heading, label) => {
      const title = String(target).trim();
      const missing = noteTitleSet && !noteTitleSet.has(title.toLowerCase());
      const anchor = `<a href="#" class="wikilink${missing ? ' wikilink-missing' : ''}" data-wikilink="${escapeAttr(title)}"${heading ? ` data-wikilink-heading="${escapeAttr(String(heading).trim())}"` : ''}>${escapeHtml(String(label || title).trim())}</a>`;
      const token = `ORBITRAWPLACEHOLDER${rawStore.length}END`;
      rawStore.push(anchor);
      return token;
    });
    return out;
  });

  const marked = new Marked({
    gfm: true,
    breaks: false,
    pedantic: false,
  });

  marked.use({
    renderer: {
      code(token) {
        return renderCodeBlock({ text: token.text, lang: token.lang });
      },
      heading(token) {
        const inner = this.parser.parseInline(token.tokens || []);
        const text = decodeBasicEntities(stripTags(inner)).replace(/\s+/g, ' ').trim();
        const base = headingSlug(text);
        const n = (slugCounts.get(base) || 0) + 1;
        slugCounts.set(base, n);
        const id = n === 1 ? base : `${base}-${n}`;
        return `<h${token.depth} id="${escapeAttr(id)}">${inner}</h${token.depth}>`;
      },
      link(token) {
        const href = String(token.href || '');
        const inner = this.parser.parseInline(token.tokens || []);
        const title = token.title ? ` title="${escapeAttr(token.title)}"` : '';
        const external = /^https?:\/\//i.test(href);
        return `<a href="${escapeAttr(href)}"${title}${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`;
      },
      image(token) {
        const title = token.title ? ` title="${escapeAttr(token.title)}"` : '';
        return `<img src="${escapeAttr(token.href || '')}" alt="${escapeAttr(token.text || '')}"${title} loading="lazy" />`;
      },
      table(token) {
        const header = (token.header || [])
          .map((cell) => `<th${cell.align ? ` style="text-align:${cell.align}"` : ''}>${this.parser.parseInline(cell.tokens || [])}</th>`)
          .join('');
        const rows = (token.rows || [])
          .map(
            (row) =>
              `<tr>${row
                .map((cell) => `<td${cell.align ? ` style="text-align:${cell.align}"` : ''}>${this.parser.parseInline(cell.tokens || [])}</td>`)
                .join('')}</tr>`,
          )
          .join('');
        return `<div class="table-wrap"><table><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table></div>`;
      },
      blockquote(token) {
        return `<blockquote>\n${this.parser.parse(token.tokens || [])}</blockquote>\n`;
      },
    },
  });

  let html = marked.parse(preprocessed);
  if (typeof html !== 'string') html = String(html ?? '');

  // 2) restore math + raw anchors
  html = html.replace(/ORBITMATHPLACEHOLDER(\d+)END/g, (_m, i) => mathStore[Number(i)] ?? '');
  html = html.replace(/ORBITRAWPLACEHOLDER(\d+)END/g, (_m, i) => rawStore[Number(i)] ?? '');

  // 3) callouts, safe links, sanitize
  html = transformCallouts(html);
  html = sanitizeHtml(html);
  return html;
}

/* ------------------------- dynamic blocks hydration ---------------------- */

function cellText(value) {
  if (value == null) return '';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

const QUERY_COLUMNS = {
  notes: [
    { key: 'title', label: '标题' },
    { key: 'series', label: '系列' },
    { key: 'tags', label: '标签', render: (v) => (Array.isArray(v) ? v.join(', ') : v) },
    { key: 'updatedAt', label: '更新时间', render: (v) => String(v || '').slice(0, 10) },
  ],
  tasks: [
    { key: 'title', label: '任务' },
    { key: 'status', label: '状态' },
    { key: 'priority', label: '优先级' },
    { key: 'dueDate', label: '截止' },
  ],
  bookmarks: [
    { key: 'title', label: '标题' },
    { key: 'url', label: '链接' },
    { key: 'tags', label: '标签', render: (v) => (Array.isArray(v) ? v.join(', ') : v) },
  ],
};

/** Fill every `[data-orbit-query]` placeholder inside a rendered markdown container. */
export async function hydrateOrbitQueryBlocks(container) {
  if (!container) return;
  const blocks = [...container.querySelectorAll('[data-orbit-query]')].filter((el) => !el.dataset.hydrated);
  for (const el of blocks) {
    el.dataset.hydrated = '1';
    const raw = el.getAttribute('data-orbit-query') || '';
    try {
      const res = await fetch('/api/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ raw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '查询失败');
      const cols = QUERY_COLUMNS[data.type] || QUERY_COLUMNS.notes;
      const rows = (data.items || [])
        .map(
          (item) =>
            `<tr>${cols
              .map((c) => `<td>${escapeHtml(cellText(c.render ? c.render(item[c.key]) : item[c.key]))}</td>`)
              .join('')}</tr>`,
        )
        .join('');
      el.innerHTML = `<div class="flex items-center justify-between border-b border-border px-3 py-2 text-[11px] text-muted-foreground"><span>orbit-query · ${escapeHtml(data.type)} · ${data.total} 条</span><span>limit ${escapeHtml(String(data.query?.limit || 20))}</span></div>${
        rows
          ? `<div class="table-wrap" style="margin:0;border:none;border-radius:0"><table><thead><tr>${cols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`
          : '<div class="px-3 py-4 text-center text-xs text-muted-foreground">没有匹配的结果</div>'
      }`;
    } catch (err) {
      el.innerHTML = `<div class="px-3 py-3 text-xs text-destructive">orbit-query 执行失败：${escapeHtml(String(err?.message || err))}</div>`;
    }
  }
}

export default renderMarkdown;

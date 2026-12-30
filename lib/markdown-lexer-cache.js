import { renderMarkdown } from './markdown-render.js';

/**
 * Rendered-HTML LRU cache. Keeps typing in long notes snappy: untouched
 * markdown strings are served without re-running marked + KaTeX + highlight.js.
 */
const CACHE_KEY = '__ORBIT_MD_RENDER_CACHE__';
const MAX_ENTRIES = 60;

function cache() {
  if (!globalThis[CACHE_KEY]) globalThis[CACHE_KEY] = new Map();
  return globalThis[CACHE_KEY];
}

export function renderMarkdownCached(markdown, { noteTitles = null } = {}) {
  const src = String(markdown ?? '');
  const titlesKey = noteTitles ? noteTitles.length : 0;
  const key = `${titlesKey}:${src}`;
  const map = cache();
  const hit = map.get(key);
  if (hit !== undefined) {
    // refresh LRU position
    map.delete(key);
    map.set(key, hit);
    return hit;
  }
  const html = renderMarkdown(src, { noteTitles });
  map.set(key, html);
  while (map.size > MAX_ENTRIES) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  return html;
}

export function clearMarkdownCache() {
  cache().clear();
}

export function markdownCacheStats() {
  return { entries: cache().size, max: MAX_ENTRIES };
}

export { renderMarkdown };

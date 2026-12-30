'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Serial Mermaid v11 renderer with IntersectionObserver lazy rendering and a
 * 120-entry global SVG LRU. Mermaid's global DOM state makes parallel renders
 * unsafe, so every batch goes through one promise chain.
 */
const CACHE_KEY = '__ORBIT_MERMAID_LRU__';
const QUEUE_KEY = '__ORBIT_MERMAID_QUEUE__';
const COUNTER_KEY = '__ORBIT_MERMAID_COUNTER__';

function svgCache() {
  if (!globalThis[CACHE_KEY]) globalThis[CACHE_KEY] = new Map();
  return globalThis[CACHE_KEY];
}
function nextId() {
  globalThis[COUNTER_KEY] = (globalThis[COUNTER_KEY] || 0) + 1;
  return `orbit-mermaid-${globalThis[COUNTER_KEY]}`;
}
function enqueue(task) {
  const prev = globalThis[QUEUE_KEY] || Promise.resolve();
  const next = prev.then(task, task);
  globalThis[QUEUE_KEY] = next.catch(() => {});
  return next;
}

function palette(theme) {
  if (typeof document === 'undefined') return {};
  const css = getComputedStyle(document.documentElement);
  const v = (name, fallback = '') => (css.getPropertyValue(name) || fallback).trim();
  return {
    darkMode: theme !== 'light',
    background: 'transparent',
    primaryColor: v('--surface-elevated'),
    primaryTextColor: v('--foreground'),
    primaryBorderColor: v('--brand'),
    lineColor: v('--border'),
    secondaryColor: v('--muted'),
    tertiaryColor: v('--card'),
    clusterBkg: v('--card'),
    clusterBorder: v('--border'),
    edgeLabelBackground: v('--card'),
    fontFamily: 'inherit',
    fontSize: '13px',
  };
}

async function processNodes(nodes, theme) {
  if (!nodes.length) return;
  let mermaid;
  try {
    mermaid = (await import('mermaid')).default;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: 'base',
      themeVariables: palette(theme),
      fontFamily: 'inherit',
      flowchart: { useMaxWidth: true, padding: 14, curve: 'basis' },
      sequence: { useMaxWidth: true, wrap: true },
      gantt: { useMaxWidth: true },
    });
  } catch (err) {
    for (const node of nodes) {
      node.innerHTML = `<pre class="mermaid-error">Mermaid 加载失败：${escapeText(String(err?.message || err))}</pre>`;
      node.dataset.rendered = '1';
    }
    return;
  }
  const cache = svgCache();
  for (const node of nodes) {
    if (node.dataset.rendered === '1') continue;
    let code = '';
    try {
      code = node.dataset.code ? decodeURIComponent(node.dataset.code) : node.textContent || '';
    } catch {
      code = node.textContent || '';
    }
    code = code.trim();
    if (!code) {
      node.dataset.rendered = '1';
      continue;
    }
    const key = `${theme}::${code}`;
    if (cache.has(key)) {
      node.innerHTML = cache.get(key);
      node.dataset.rendered = '1';
      continue;
    }
    try {
      const id = nextId();
      const result = await mermaid.render(id, code);
      const svg = result?.svg || '';
      node.innerHTML = svg;
      cache.set(key, svg);
      while (cache.size > 120) {
        const oldest = cache.keys().next().value;
        cache.delete(oldest);
      }
      // Mermaid leaves an off-screen container behind in some versions.
      try {
        document.getElementById(`d${id}`)?.remove();
      } catch {
        /* ignore */
      }
    } catch (err) {
      node.innerHTML = `<pre class="mermaid-error">Mermaid 渲染失败：${escapeText(String(err?.message || err))}</pre>`;
    }
    node.dataset.rendered = '1';
  }
}

function escapeText(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Render all not-yet-rendered mermaid nodes inside `container`. */
export function renderMermaidIn(container, { theme = 'dark' } = {}) {
  if (!container || typeof document === 'undefined') return Promise.resolve();
  const nodes = [...container.querySelectorAll('pre.mermaid, div.mermaid')].filter((n) => n.dataset.rendered !== '1');
  if (!nodes.length) return Promise.resolve();
  return enqueue(() => processNodes(nodes, theme)).catch(() => {});
}

/** Lazy: only render mermaid diagrams once they scroll near the viewport. */
export function observeMermaidIn(container, { theme = 'dark' } = {}) {
  if (!container || typeof document === 'undefined' || typeof IntersectionObserver === 'undefined') {
    return renderMermaidIn(container, { theme });
  }
  const nodes = [...container.querySelectorAll('pre.mermaid, div.mermaid')].filter((n) => n.dataset.rendered !== '1');
  if (!nodes.length) return Promise.resolve();
  const pending = new Set(nodes);
  const observer = new IntersectionObserver(
    (entries) => {
      const visible = [];
      for (const entry of entries) {
        if (entry.isIntersecting && pending.has(entry.target)) {
          visible.push(entry.target);
          pending.delete(entry.target);
        }
      }
      if (visible.length) {
        const spot = visible[0];
        const batch = visible;
        // Render each node directly (serial queue inside renderMermaidIn).
        enqueue(async () => {
          const mermaid = (await import('mermaid')).default;
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            suppressErrorRendering: true,
            theme: 'base',
            themeVariables: palette(theme),
            fontFamily: 'inherit',
          });
          const cache = svgCache();
          for (const node of batch) {
            let code = node.textContent || '';
            try {
              code = node.dataset.code ? decodeURIComponent(node.dataset.code) : code;
            } catch {
              /* ignore */
            }
            code = code.trim();
            if (!code) {
              node.dataset.rendered = '1';
              continue;
            }
            const key = `${theme}::${code}`;
            if (cache.has(key)) {
              node.innerHTML = cache.get(key);
              node.dataset.rendered = '1';
              continue;
            }
            try {
              const id = nextId();
              const result = await mermaid.render(id, code);
              node.innerHTML = result.svg || '';
              cache.set(key, result.svg || '');
              document.getElementById(`d${id}`)?.remove();
            } catch (err) {
              node.innerHTML = `<pre class="mermaid-error">Mermaid 渲染失败：${escapeText(String(err?.message || err))}</pre>`;
            }
            node.dataset.rendered = '1';
          }
        }).catch(() => {});
        observer.unobserve(spot);
      }
      for (const entry of entries) {
        if (entry.isIntersecting) observer.unobserve(entry.target);
      }
    },
    { rootMargin: '240px 0px' },
  );
  for (const n of nodes) observer.observe(n);
  return () => observer.disconnect();
}

/** Standalone React wrapper for a single mermaid diagram. */
export function MermaidDiagram({ code, theme = 'dark', className }) {
  const ref = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    el.dataset.code = encodeURIComponent(code || '');
    el.dataset.rendered = '';
    el.innerHTML = '';
    setError('');
    renderMermaidIn(el.parentElement || el, { theme }).catch((err) => setError(String(err?.message || err)));
    return undefined;
  }, [code, theme]);
  return (
    <div className={className}>
      <pre className="mermaid" ref={ref} data-code={encodeURIComponent(code || '')}>
        {code}
      </pre>
      {error ? <div className="mermaid-error">{error}</div> : null}
    </div>
  );
}

export default MermaidDiagram;

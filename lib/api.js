'use client';

const cache = new Map();

export function clearApiCache(prefix) {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of [...cache.keys()]) if (key.startsWith(prefix)) cache.delete(key);
}

export class ApiError extends Error {
  constructor(message, status = 0, code = 'ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request(url, { method = 'GET', body, headers = {}, signal, etag = null, throwOnError = true } = {}) {
  const opts = { method, headers: { ...headers }, signal, cache: 'no-store', credentials: 'same-origin' };
  if (etag) opts.headers['if-none-match'] = etag;
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, opts);
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    const e = new ApiError('无法连接到本地 Orbit 服务', 0, 'NETWORK');
    throw e;
  }
  if (res.status === 304) {
    const hit = cache.get(url);
    return { data: hit?.data ?? null, etag: res.headers.get('etag') || hit?.etag || etag, notModified: true, status: 304 };
  }
  const ct = res.headers.get('content-type') || '';
  let data = null;
  if (ct.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else if (res.status !== 204) {
    data = await res.text();
  }
  if (!res.ok) {
    const message = (data && typeof data === 'object' && data.error) || (typeof data === 'string' && data.slice(0, 200)) || `请求失败（HTTP ${res.status}）`;
    if (throwOnError) throw new ApiError(message, res.status, data?.code || 'ERROR');
    return { data, status: res.status, error: message, etag: res.headers.get('etag') };
  }
  const out = { data, status: res.status, etag: res.headers.get('etag'), notModified: false };
  if (method === 'GET' && res.headers.get('etag')) {
    cache.set(url, { data, etag: out.etag });
  }
  return out;
}

export const api = {
  get: (url, opts = {}) => request(url, { ...opts, method: 'GET' }),
  post: (url, body, opts = {}) => request(url, { ...opts, method: 'POST', body }),
  put: (url, body, opts = {}) => request(url, { ...opts, method: 'PUT', body }),
  patch: (url, body, opts = {}) => request(url, { ...opts, method: 'PATCH', body }),
  del: (url, body, opts = {}) => request(url, { ...opts, method: 'DELETE', body }),
  raw: request,
};

/** Cached GET: transparently reuses the ETag 304 body. */
export async function apiGetCached(url, opts = {}) {
  const hit = cache.get(url);
  const res = await request(url, { ...opts, method: 'GET', etag: hit?.etag || null });
  if (res.notModified && res.data == null && hit) return { ...res, data: hit.data };
  return res;
}

export function wsUrl(path) {
  if (typeof window === 'undefined') return path;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

const LEX_COLLATOR = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

/** Natural ordering: 01 -> 02 -> 10, A-Z then Chinese pinyin. */
export function compareLexAsc(a, b) {
  return LEX_COLLATOR.compare(String(a ?? ''), String(b ?? ''));
}

/**
 * Build an ordered tree from a flat list (folders, groups, lists...).
 * nodes get `children`; siblings are sorted by order then natural name order.
 */
export function buildTree(items, { idKey = 'id', parentKey = 'parentId', nameKey = 'name', rootId = null } = {}) {
  const byId = new Map();
  const nodes = (items || []).map((item) => {
    const node = { ...item, children: [] };
    byId.set(item[idKey], node);
    return node;
  });
  const roots = [];
  for (const node of nodes) {
    const parentId = node[parentKey] ?? null;
    if (parentId && parentId !== rootId && byId.has(parentId)) byId.get(parentId).children.push(node);
    else roots.push(node);
  }
  const sortRec = (list) => {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || compareLexAsc(a[nameKey], b[nameKey]));
    for (const n of list) sortRec(n.children);
  };
  sortRec(roots);
  return roots;
}

/** "3 分钟前" style relative time. */
export function relativeTime(input, now = Date.now()) {
  const ts = typeof input === 'number' ? input : Date.parse(input || '');
  if (!Number.isFinite(ts)) return '';
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days === 1) return '昨天';
  if (days < 30) return `${days} 天前`;
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatDate(input, withTime = false) {
  const ts = typeof input === 'number' ? input : Date.parse(input || '');
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const base = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!withTime) return base;
  return `${base} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function downloadBlob(data, filename, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

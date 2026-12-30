import net from 'node:net';
import path from 'node:path';

const BLOCKED_METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata',
  'instance-data',
  'metadata.goog',
  '100.100.100.200',
  '169.254.169.254',
  'fd00:ec2::254',
]);

export function isLoopbackHostname(hostname) {
  if (!hostname) return false;
  const h = String(hostname).toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
  if (h === '0.0.0.0') return true;
  if (net.isIPv4(h)) {
    const [a] = h.split('.').map(Number);
    return a === 127;
  }
  const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isLoopbackHostname(mapped[1]);
  return false;
}

/** SSRF guard: loopback, link-local, cloud metadata and multicast are denied. */
export function isBlockedRemoteHost(hostname) {
  if (!hostname) return true;
  const h = String(hostname).toLowerCase().replace(/^\[|\]$/g, '');
  if (BLOCKED_METADATA_HOSTS.has(h)) return true;
  if (isLoopbackHostname(h)) return true;
  if (net.isIPv4(h)) {
    const parts = h.split('.').map(Number);
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(h)) {
    if (h.startsWith('fe80') || h.startsWith('ff')) return true;
    if (h.startsWith('::ffff:')) return isBlockedRemoteHost(h.slice(7));
    return false;
  }
  // Hostnames are allowed here; literal loopback/metadata names are already
  // denied above. (Enterprise intranet domains must remain reachable.)
  return false;
}

export function validateRemoteUrl(raw, { allowHttp = true } = {}) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return { ok: false, error: '无效的 URL' };
  }
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) {
    return { ok: false, error: '仅支持 http/https 链接' };
  }
  if (url.username || url.password) return { ok: false, error: 'URL 不允许携带凭据' };
  if (isBlockedRemoteHost(url.hostname)) return { ok: false, error: '目标主机被安全策略拦截' };
  return { ok: true, url };
}

export async function readResponseBufferCapped(response, maxBytes = 2 * 1024 * 1024) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('响应体超出大小限制');
    return buf;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      throw new Error('响应体超出大小限制');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

export async function readResponseTextCapped(response, maxBytes = 2 * 1024 * 1024) {
  const buf = await readResponseBufferCapped(response, maxBytes);
  return buf.toString('utf8');
}

/**
 * Safe fetch used by every server-side scraper. Redirects are verified hop by hop.
 */
export async function safeFetchExternal(rawUrl, { maxBytes = 2 * 1024 * 1024, timeoutMs = 12000, headers = {} } = {}) {
  let current = String(rawUrl);
  for (let hop = 0; hop < 5; hop++) {
    const check = validateRemoteUrl(current);
    if (!check.ok) throw new Error(check.error);
    const res = await fetch(check.url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; Orbit/4.1; +local-first)',
        accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        ...headers,
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const locate = res.headers.get('location');
      if (!locate) throw new Error('重定向缺少 Location');
      current = new URL(locate, check.url).toString();
      continue;
    }
    const buf = await readResponseBufferCapped(res, maxBytes);
    return {
      ok: res.ok,
      status: res.status,
      url: check.url.toString(),
      headers: res.headers,
      buffer: buf,
      text: buf.toString('utf8'),
    };
  }
  throw new Error('重定向次数过多');
}

export function isLoopbackHostHeader(hostHeader) {
  if (process.env.ORBIT_LAN_MODE === '1') return false;
  const host = String(hostHeader || '').toLowerCase();
  if (!host) return false;
  const hostname = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.split(':')[0];
  return isLoopbackHostname(hostname);
}

/** Headers for serving untrusted inline assets (images / SVG / PDF). */
export function inlineAssetSecurityHeaders(mimeType = 'application/octet-stream') {
  const mime = String(mimeType).toLowerCase();
  const isPdf = mime === 'application/pdf';
  const isImage = mime.startsWith('image/');
  const csp = isPdf
    ? "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'"
    : isImage
      ? "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox"
      : "default-src 'none'; sandbox";
  return {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': csp,
    'Cache-Control': 'private, max-age=300',
  };
}

export function safeAssetRelPath(relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) return { ok: false, error: '缺少资源路径' };
  if (relPath.includes('%')) return { ok: false, error: '路径包含非法字符 %' };
  if (/[:\u0000-\u001f]/.test(relPath)) return { ok: false, error: '路径包含非法控制字符' };
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized.split('/').some((seg) => seg === '..' || seg === '.')) {
    return { ok: false, error: '路径逃逸被拒绝' };
  }
  return { ok: true, relPath: normalized };
}

export function resolveInside(baseDir, relPath) {
  const base = path.resolve(baseDir);
  const target = path.resolve(base, relPath);
  if (target !== base && !target.startsWith(base + path.sep)) return null;
  return target;
}

export function contentTypeFor(filename) {
  const ext = path.extname(String(filename)).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.pdf': 'application/pdf',
    '.json': 'application/json',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.zip': 'application/zip',
    '.mp4': 'video/mp4',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.html': 'text/html; charset=utf-8',
  };
  return map[ext] || 'application/octet-stream';
}

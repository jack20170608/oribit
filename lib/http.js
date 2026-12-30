import crypto from 'node:crypto';
import { errorPayload, HttpError } from './errors.js';
import { isLoopbackHostHeader } from './net-safety.js';

export function json(data, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

export function noContent(headers = {}) {
  return new Response(null, { status: 204, headers });
}

export async function readJson(request) {
  try {
    const text = await request.text();
    if (!text || !text.trim()) return {};
    return JSON.parse(text);
  } catch {
    throw new HttpError('请求体不是有效的 JSON', 400, 'BAD_JSON');
  }
}

export async function readBody(request) {
  const ct = request.headers.get('content-type') || '';
  if (ct.includes('application/json')) return readJson(request);
  if (ct.includes('multipart/form-data')) {
    const form = await request.formData();
    return Object.fromEntries(form.entries());
  }
  if (ct.includes('application/x-www-form-urlencoded')) {
    const form = await request.formData();
    return Object.fromEntries(form.entries());
  }
  return {};
}

export function handle(handler) {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (err) {
      const { status, body } = errorPayload(err);
      if (status >= 500) {
        console.error('[orbit api]', request?.method, request?.url, err);
      }
      return json(body, { status });
    }
  };
}

export function hashEtag(value) {
  return `"${crypto.createHash('sha1').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex')}"`;
}

/** JSON response with ETag / If-None-Match transparent 304 reuse. */
export function etagJson(request, data, { headers = {} } = {}) {
  const etag = hashEtag(data);
  const inm = request.headers.get('if-none-match');
  if (inm && inm.split(',').map((s) => s.trim()).includes(etag)) {
    return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-cache', ...headers } });
  }
  return json(data, { headers: { etag, 'cache-control': 'no-cache', ...headers } });
}

export function requireLoopback(request) {
  if (!isLoopbackHostHeader(request.headers.get('host'))) {
    throw new HttpError('该操作仅限本机环回访问', 403, 'LOOPBACK_ONLY');
  }
}

export function fileBufferFromForm(value) {
  return value && typeof value === 'object' && typeof value.arrayBuffer === 'function' ? value : null;
}

export { HttpError };

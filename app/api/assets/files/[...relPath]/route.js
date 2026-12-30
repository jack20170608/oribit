import fs from 'node:fs';
import { handle, HttpError } from '@/lib/http.js';
import { resolveAssetFile } from '@/lib/store/assets.js';
import { inlineAssetSecurityHeaders } from '@/lib/net-safety.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const params = await context.params;
  const rel = Array.isArray(params.relPath) ? params.relPath.join('/') : String(params.relPath || '');
  if (!rel) throw new HttpError('缺少资源路径', 400);
  const resolved = resolveAssetFile(rel);
  if (resolved.error) {
    if (resolved.notFound) return new Response('资源不存在', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    throw new HttpError(resolved.error, 400);
  }
  const buffer = fs.readFileSync(resolved.abs);
  const headers = inlineAssetSecurityHeaders(resolved.mimeType);
  headers['Content-Length'] = String(buffer.length);
  return new Response(buffer, { status: 200, headers });
});

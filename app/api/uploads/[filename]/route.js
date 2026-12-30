import fs from 'node:fs';
import path from 'node:path';
import { handle, HttpError } from '@/lib/http.js';
import { currentPaths } from '@/lib/store/core.js';
import { inlineAssetSecurityHeaders, contentTypeFor, resolveInside } from '@/lib/net-safety.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { filename } = await context.params;
  if (!filename || String(filename).includes('/') || String(filename).includes('\\') || /[:\u0000-\u001f]/.test(filename) || String(filename).includes('%')) {
    throw new HttpError('文件名非法', 400);
  }
  const paths = currentPaths();
  const dir = path.join(paths.assetsDir, 'uploads');
  const abs = resolveInside(dir, String(filename));
  if (!abs || !fs.existsSync(abs)) return new Response('文件不存在', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const buffer = fs.readFileSync(abs);
  const headers = inlineAssetSecurityHeaders(contentTypeFor(filename));
  headers['Content-Length'] = String(buffer.length);
  return new Response(buffer, { status: 200, headers });
});

import { handle, HttpError } from '@/lib/http.js';
import { getFavicon, fetchAndCacheFavicon } from '@/lib/store/bookmarks.js';
import { inlineAssetSecurityHeaders } from '@/lib/net-safety.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const url = new URL(request.url).searchParams.get('url');
  if (!url) throw new HttpError('缺少 url 参数', 400);
  let icon = getFavicon(url);
  if (!icon) icon = await fetchAndCacheFavicon(url);
  if (!icon) {
    // Never surface a broken image / 404 noise: fall back to a neutral glyph.
    const fallback = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><rect width="32" height="32" rx="8" fill="#1b1d21"/><circle cx="16" cy="16" r="7.2" fill="none" stroke="#8d919b" stroke-width="2"/><path d="M16 10.5c3.4 3.2 3.4 7.8 0 11M16 10.5c-3.4 3.2-3.4 7.8 0 11M9.2 16h13.6" fill="none" stroke="#8d919b" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    const headers = inlineAssetSecurityHeaders('image/svg+xml');
    headers['Cache-Control'] = 'private, max-age=3600';
    headers['Content-Length'] = String(Buffer.byteLength(fallback));
    return new Response(fallback, { status: 200, headers });
  }
  const headers = inlineAssetSecurityHeaders(icon.mimeType || 'image/x-icon');
  headers['Content-Length'] = String(icon.buffer.length);
  headers['Cache-Control'] = icon.cached ? 'private, max-age=86400' : 'private, max-age=3600';
  return new Response(icon.buffer, { status: 200, headers });
});

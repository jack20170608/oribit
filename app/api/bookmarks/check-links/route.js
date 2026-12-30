import { handle, json, readJson } from '@/lib/http.js';
import { checkLinks } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await checkLinks(Array.isArray(body?.ids) ? body.ids : []));
});

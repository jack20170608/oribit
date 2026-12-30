import { handle, json, readJson } from '@/lib/http.js';
import { fetchBookmarkMetadata } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await fetchBookmarkMetadata(body.url));
});

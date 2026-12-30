import { handle, json, readJson } from '@/lib/http.js';
import { listBookmarks, saveGroup } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => json({ groups: listBookmarks({ pageSize: 1 }).groups }));

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json({ group: await saveGroup(body) }, { status: 201 });
});

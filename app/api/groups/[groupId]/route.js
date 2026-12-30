import { handle, json, readJson } from '@/lib/http.js';
import { updateGroup, deleteGroup } from '@/lib/store/bookmarks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = handle(async (request, context) => {
  const { groupId } = await context.params;
  const body = await readJson(request);
  return json({ group: await updateGroup(groupId, body) });
});

export const DELETE = handle(async (request, context) => {
  const { groupId } = await context.params;
  return json(await deleteGroup(groupId));
});

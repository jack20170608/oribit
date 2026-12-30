import { handle, json, readJson } from '@/lib/http.js';
import { updateSticky, deleteSticky } from '@/lib/store/stickies.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = handle(async (request, context) => {
  const { stickyId } = await context.params;
  const body = await readJson(request);
  return json({ sticky: await updateSticky(stickyId, body) });
});

export const DELETE = handle(async (request, context) => {
  const { stickyId } = await context.params;
  return json(await deleteSticky(stickyId));
});

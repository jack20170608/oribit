import { handle, json, readJson } from '@/lib/http.js';
import { convertSticky } from '@/lib/store/stickies.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request, context) => {
  const { stickyId } = await context.params;
  const body = await readJson(request);
  return json(await convertSticky(stickyId, { to: body?.to === 'task' ? 'task' : 'note', folderId: body?.folderId || null }), { status: 201 });
});

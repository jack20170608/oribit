import { handle, json, readJson } from '@/lib/http.js';
import { batchTasks } from '@/lib/store/tasks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await batchTasks({ ids: body.ids || [], action: body.action, listId: body.listId, priority: body.priority }));
});

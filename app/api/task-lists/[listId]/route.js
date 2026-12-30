import { handle, json, readJson } from '@/lib/http.js';
import { updateTaskList, deleteTaskList } from '@/lib/store/tasks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = handle(async (request, context) => {
  const { listId } = await context.params;
  const body = await readJson(request);
  return json({ list: await updateTaskList(listId, body) });
});

export const DELETE = handle(async (request, context) => {
  const { listId } = await context.params;
  return json(await deleteTaskList(listId));
});

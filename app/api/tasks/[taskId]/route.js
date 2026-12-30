import { handle, json, readJson } from '@/lib/http.js';
import { getTask, updateTask, deleteTask } from '@/lib/store/tasks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { taskId } = await context.params;
  return json({ task: getTask(taskId) });
});

export const PUT = handle(async (request, context) => {
  const { taskId } = await context.params;
  const body = await readJson(request);
  const patch = {};
  for (const k of ['title', 'notes', 'status', 'priority', 'dueDate', 'recurrence', 'listId', 'tags', 'subtasks', 'linkedNoteIds', 'linkedBookmarkIds']) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  return json(await updateTask(taskId, patch));
});

export const DELETE = handle(async (request, context) => {
  const { taskId } = await context.params;
  return json(await deleteTask(taskId));
});

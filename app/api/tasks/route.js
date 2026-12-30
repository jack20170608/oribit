import { handle, json, readJson } from '@/lib/http.js';
import { listTasks, createTask } from '@/lib/store/tasks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const p = new URL(request.url).searchParams;
  return json(
    listTasks({
      q: p.get('q') || '',
      listId: p.get('listId') || '',
      status: p.get('status') || '',
      tag: p.get('tag') || '',
      includeDone: p.get('includeDone') !== '0',
    }),
  );
});

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const task = await createTask({
    title: body.title,
    notes: body.notes,
    listId: body.listId,
    priority: body.priority,
    dueDate: body.dueDate,
    recurrence: body.recurrence,
    tags: body.tags,
    subtasks: body.subtasks,
    status: body.status,
    linkedNoteIds: body.linkedNoteIds,
    linkedBookmarkIds: body.linkedBookmarkIds,
    parse: body.parse !== false,
  });
  return json({ task }, { status: 201 });
});

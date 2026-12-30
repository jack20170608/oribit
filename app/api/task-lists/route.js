import { handle, json, readJson } from '@/lib/http.js';
import { listTaskLists, createTaskList } from '@/lib/store/tasks.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => json(listTaskLists()));

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json({ list: await createTaskList(body) }, { status: 201 });
});

import { handle, json, readJson } from '@/lib/http.js';
import { dailyNote } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  return json(await dailyNote(body?.date));
});

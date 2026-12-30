import { handle, json } from '@/lib/http.js';
import { restoreNote } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request, context) => {
  const { noteId } = await context.params;
  return json(await restoreNote(noteId));
});

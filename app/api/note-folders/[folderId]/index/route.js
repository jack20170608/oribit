import { handle, json } from '@/lib/http.js';
import { ensureFolderIndex } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = handle(async (request, context) => {
  const { folderId } = await context.params;
  return json(await ensureFolderIndex(folderId));
});

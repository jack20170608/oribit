import { handle, json, readJson } from '@/lib/http.js';
import { listFolders, createFolder } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => json(listFolders()));

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const folder = await createFolder({ name: body.name, parentId: body.parentId, color: body.color });
  return json({ folder }, { status: 201 });
});

import { handle, json, readJson } from '@/lib/http.js';
import { updateFolder, deleteFolder } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = handle(async (request, context) => {
  const { folderId } = await context.params;
  const body = await readJson(request);
  const folder = await updateFolder(folderId, {
    name: body.name,
    parentId: body.parentId,
    color: body.color,
    icon: body.icon,
    order: body.order,
  });
  return json({ folder });
});

export const DELETE = handle(async (request, context) => {
  const { folderId } = await context.params;
  return json(await deleteFolder(folderId));
});

import { handle, json, readJson } from '@/lib/http.js';
import { updateContact, deleteContact } from '@/lib/store/contacts.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = handle(async (request, context) => {
  const { contactId } = await context.params;
  const body = await readJson(request);
  return json({ contact: await updateContact(contactId, body) });
});

export const DELETE = handle(async (request, context) => {
  const { contactId } = await context.params;
  return json(await deleteContact(contactId));
});

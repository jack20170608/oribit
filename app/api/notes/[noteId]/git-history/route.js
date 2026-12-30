import { handle, json } from '@/lib/http.js';
import { getNoteGitHistory } from '@/lib/git-vault.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { noteId } = await context.params;
  const commit = new URL(request.url).searchParams.get('commit') || undefined;
  return json(await getNoteGitHistory(noteId, { commit }));
});

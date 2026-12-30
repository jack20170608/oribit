import fs from 'node:fs';
import { handle } from '@/lib/http.js';
import { resolveNoteAssetFile } from '@/lib/store/notes.js';
import { inlineAssetSecurityHeaders, contentTypeFor } from '@/lib/net-safety.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { noteId, filename } = await context.params;
  const abs = resolveNoteAssetFile(noteId, filename);
  if (!abs) return new Response('附件不存在', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const buffer = fs.readFileSync(abs);
  const headers = inlineAssetSecurityHeaders(contentTypeFor(filename));
  headers['Content-Length'] = String(buffer.length);
  return new Response(buffer, { status: 200, headers });
});

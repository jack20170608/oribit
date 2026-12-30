import { handle } from '@/lib/http.js';
import { exportNoteZip } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (request, context) => {
  const { noteId } = await context.params;
  const { filename, buffer } = await exportNoteZip(noteId);
  return new Response(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Content-Length': String(buffer.length),
      'Cache-Control': 'no-store',
    },
  });
});

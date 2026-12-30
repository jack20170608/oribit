import { handle, json } from '@/lib/http.js';
import { emptyTrash } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = handle(async () => json(await emptyTrash()));

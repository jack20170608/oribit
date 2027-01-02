import { handle, json } from '@/lib/http.js';
import { emptyDrafts } from '@/lib/store/notes.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = handle(async () => json(await emptyDrafts()));

import { handle, json } from '@/lib/http.js';
import { getGitStatus } from '@/lib/git-vault.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => json(await getGitStatus()));

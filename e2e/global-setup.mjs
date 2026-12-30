import fs from 'node:fs';
import path from 'node:path';

/**
 * Seeds a clean, isolated E2E data set before Playwright starts the tests.
 * Never touches the real `data/` directory or `orbit.config.yaml`.
 */
export default async function globalSetup() {
  const e2eDir = path.join(process.cwd(), '.orbit-e2e');
  const dataRoot = path.join(e2eDir, 'data');
  const configFile = process.env.ORBIT_E2E_CONFIG || path.join(e2eDir, 'orbit.config.yaml');
  fs.rmSync(dataRoot, { recursive: true, force: true });
  process.env.ORBIT_CONFIG_FILE = configFile;

  const store = await import('../lib/store.js');

  const folder = await store.createFolder({ name: 'E2E Folder', color: '#38bdf8' });
  const publicNote = await store.createNote({
    title: 'E2E Public Note',
    folderId: folder.id,
    content: '# E2E Public Note\n\nThis note is public and appears in the digital garden.\n\n[[E2E Scratch Note]]\n',
    tags: ['e2e', 'public'],
    isPublic: true,
    pinned: true,
  });
  const privateNote = await store.createNote({
    title: 'E2E Private Note',
    folderId: folder.id,
    content: '# E2E Private Note\n\nThis must never leak into the public showcase payload.\n',
    tags: ['e2e', 'private'],
    isPublic: false,
  });
  await store.createNote({ title: 'E2E Scratch Note', content: 'scratch' });
  await store.createBookmark({
    url: 'https://example.com/e2e',
    title: 'E2E Bookmark',
    description: 'seeded bookmark',
    tags: ['e2e'],
    pinned: true,
  });
  await store.createTask({ title: 'E2E Task tomorrow !high #e2e', dueDate: '', parse: true });
  await store.createSticky({ content: 'E2E public spark', isPublic: true, color: 'emerald' });
  await store.createSticky({ content: 'E2E private spark', isPublic: false });
  await store.createContact({
    name: 'E2E Contact',
    organization: 'Orbit QA',
    channels: [{ type: 'email', value: 'qa@example.com' }],
  });
  await store.flushPendingDiskWrites();
  // keep the ids available to specs through a small file (no secrets)
  fs.writeFileSync(
    path.join(e2eDir, 'seed.json'),
    JSON.stringify(
      {
        folderId: folder.id,
        publicNoteId: publicNote.id,
        privateNoteId: privateNote.id,
      },
      null,
      2,
    ),
    'utf8',
  );
}

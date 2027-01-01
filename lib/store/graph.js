import { readDataSync, getStoreVersion, currentPaths } from './core.js';
import { getNoteContentCached } from './notes.js';

const WIKILINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;

function extractWikiTargets(body) {
  const out = new Set();
  let m;
  WIKILINK_RE.lastIndex = 0;
  while ((m = WIKILINK_RE.exec(String(body || '')))) {
    const target = m[1].trim();
    if (target) out.add(target.toLowerCase());
  }
  return out;
}

const GRAPH_CACHE_KEY = '__ORBIT_GRAPH_CACHE__';

/**
 * Build the global knowledge graph: notes, bookmarks, tasks, tags, folders and
 * every wiki-link / cross-module / hierarchy edge between them.
 */
export function buildGraph({ includeTags = true, includeFolders = true } = {}) {
  const version = getStoreVersion();
  const key = `${version}:${includeTags}:${includeFolders}`;
  const cache = globalThis[GRAPH_CACHE_KEY];
  if (cache && cache.key === key) return cache.value;

  const data = readDataSync();
  const paths = currentPaths();
  const nodes = [];
  const edges = [];
  const nodeIds = new Set();

  const addNode = (node) => {
    if (nodeIds.has(node.id)) return;
    nodeIds.add(node.id);
    nodes.push(node);
  };
  const addEdge = (source, target, type) => {
    if (!nodeIds.has(source) || !nodeIds.has(target)) return;
    if (source === target) return;
    const id = `${source}->${target}:${type}`;
    if (edges.some((e) => e.id === id)) return;
    edges.push({ id, source, target, type });
  };

  // Folders
  const folderById = new Map();
  for (const f of data.notes.folders) {
    folderById.set(f.id, f);
    if (includeFolders) {
      addNode({
        id: `folder:${f.id}`,
        kind: 'folder',
        label: f.name,
        color: f.color || '',
        weight: 1,
        meta: { parentId: f.parentId, indexNoteId: f.indexNoteId },
      });
    }
  }

  // Notes
  const noteByTitle = new Map();
  for (const n of data.notes.notes) {
    if (n.trashedAt || n.folderIndex) continue;
    addNode({
      id: `note:${n.id}`,
      kind: 'note',
      label: n.title,
      weight: 2,
      meta: {
        noteId: n.id,
        folderId: n.folderId,
        tags: n.tags || [],
        series: n.series || '',
        isPublic: !!n.isPublic,
        updatedAt: n.updatedAt,
      },
    });
    noteByTitle.set(String(n.title).toLowerCase(), n.id);
    if (includeFolders && n.folderId) addEdge(`note:${n.id}`, `folder:${n.folderId}`, 'folder');
    for (const tag of n.tags || []) {
      if (!includeTags) break;
      addNode({ id: `tag:${tag}`, kind: 'tag', label: `#${tag}`, weight: 1, meta: { tag } });
      addEdge(`note:${n.id}`, `tag:${tag}`, 'tag');
    }
  }

  // Wiki links
  for (const n of data.notes.notes) {
    if (n.trashedAt || n.folderIndex) continue;
    const body = getNoteContentCached(n, paths);
    for (const target of extractWikiTargets(body)) {
      const targetId = noteByTitle.get(target);
      if (targetId && targetId !== n.id) addEdge(`note:${n.id}`, `note:${targetId}`, 'wikilink');
    }
  }

  // Bookmarks
  for (const b of data.bookmarks.bookmarks) {
    addNode({
      id: `bookmark:${b.id}`,
      kind: 'bookmark',
      label: b.title,
      weight: 1,
      meta: { bookmarkId: b.id, url: b.url, groupId: b.groupId, tags: b.tags || [], pinned: !!b.pinned },
    });
    for (const nid of b.linkedNoteIds || []) addEdge(`bookmark:${b.id}`, `note:${nid}`, 'linked');
    for (const tid of b.linkedTaskIds || []) addEdge(`bookmark:${b.id}`, `task:${tid}`, 'linked');
  }

  // Tasks
  for (const t of data.tasks.tasks) {
    addNode({
      id: `task:${t.id}`,
      kind: 'task',
      label: t.title,
      weight: 1,
      meta: { taskId: t.id, status: t.status, priority: t.priority, listId: t.listId, tags: t.tags || [] },
    });
    for (const nid of t.linkedNoteIds || []) addEdge(`task:${t.id}`, `note:${nid}`, 'linked');
    for (const bid of t.linkedBookmarkIds || []) addEdge(`task:${t.id}`, `bookmark:${bid}`, 'linked');
  }

  // Notes referencing bookmarks/tasks directly
  for (const n of data.notes.notes) {
    if (n.trashedAt || n.folderIndex) continue;
    for (const bid of n.linkedBookmarkIds || []) addEdge(`note:${n.id}`, `bookmark:${bid}`, 'linked');
    for (const tid of n.linkedTaskIds || []) addEdge(`note:${n.id}`, `task:${tid}`, 'linked');
  }

  // Folder hierarchy
  if (includeFolders) {
    for (const f of data.notes.folders) {
      if (f.parentId) addEdge(`folder:${f.id}`, `folder:${f.parentId}`, 'folder');
    }
  }

  const degree = new Map();
  for (const e of edges) {
    degree.set(e.source, (degree.get(e.source) || 0) + 1);
    degree.set(e.target, (degree.get(e.target) || 0) + 1);
  }
  for (const n of nodes) n.degree = degree.get(n.id) || 0;

  const value = {
    nodes,
    edges,
    stats: {
      nodes: nodes.length,
      edges: edges.length,
      notes: nodes.filter((n) => n.kind === 'note').length,
      bookmarks: nodes.filter((n) => n.kind === 'bookmark').length,
      tasks: nodes.filter((n) => n.kind === 'task').length,
      tags: nodes.filter((n) => n.kind === 'tag').length,
      folders: nodes.filter((n) => n.kind === 'folder').length,
      storeVersion: version,
    },
  };
  globalThis[GRAPH_CACHE_KEY] = { key, value };
  return value;
}

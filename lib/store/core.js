import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, resolvePaths, ensureLayout } from '../config.js';
import { loadYamlSync, writeYamlSync, uid } from '../fs-safe.js';

const FLUSH_DELAY_MS = 350;

const DOMAIN_DEFS = {
  notes: { fileKey: 'notesMetadata', keys: ['folders', 'notes'] },
  bookmarks: { fileKey: 'bookmarks', keys: ['groups', 'bookmarks'] },
  tasks: { fileKey: 'tasks', keys: ['lists', 'tasks'] },
  stickies: { fileKey: 'stickies', keys: ['stickies'] },
  contacts: { fileKey: 'contacts', keys: ['contacts'] },
  assets: { fileKey: 'assetsMetadata', keys: ['assets'] },
};

export const DOMAINS = Object.keys(DOMAIN_DEFS);

/**
 * Process-wide singleton. Next.js compiles each route into its own chunk, so
 * the lock / cache / version must live on globalThis to stay shared.
 */
const SYNC =
  globalThis.__ORBIT_STORE_SYNC__ ||
  (globalThis.__ORBIT_STORE_SYNC__ = {
    data: null,
    mtimes: {},
    pendingDomains: new Set(),
    writeQueue: Promise.resolve(),
    writeLockDepth: 0,
    activeWriteCount: 0,
    version: 0,
    lastInternalNotesWriteMs: 0,
    flushTimer: null,
    pathsKey: '',
    initialized: false,
  });

export function getStoreVersion() {
  return SYNC.version;
}

export function bumpStoreVersion() {
  SYNC.version += 1;
  return SYNC.version;
}

export function markInternalWrite() {
  SYNC.lastInternalNotesWriteMs = Date.now();
}

export function isInternalWriteActive() {
  return SYNC.writeLockDepth > 0 || Date.now() - SYNC.lastInternalNotesWriteMs < 2000;
}

export function getWriteQueue() {
  return SYNC.writeQueue;
}

export function currentConfig() {
  return loadConfig();
}

export function currentPaths(config = loadConfig()) {
  ensureLayout(resolvePaths(config));
  return resolvePaths(config);
}

export function pathsKey(paths) {
  return `${paths.notesDir}|${paths.bookmarksDir}|${paths.tasksDir}|${paths.stickiesDir}|${paths.contactsDir}|${paths.assetsDir}`;
}

function seedData() {
  const now = new Date().toISOString();
  const mkFolder = (id, name, order) => ({
    id,
    name,
    parentId: null,
    color: '',
    indexNoteId: null,
    order,
    createdAt: now,
  });
  return {
    notes: {
      folders: [
        mkFolder('folder-inbox', '00-Inbox', 0),
        mkFolder('folder-projects', '01-Projects', 1),
        mkFolder('folder-daily', '06-Daily', 2),
      ],
      notes: [],
    },
    bookmarks: { groups: [], bookmarks: [] },
    tasks: {
      lists: [{ id: 'list-inbox', name: '收件箱', color: 'sky', icon: 'inbox', order: 0, createdAt: now }],
      tasks: [],
    },
    stickies: { stickies: [] },
    contacts: { contacts: [] },
    assets: { assets: [] },
  };
}

function emptyDomain(domain) {
  const d = DOMAIN_DEFS[domain];
  const out = {};
  for (const k of d.keys) out[k] = [];
  return out;
}

function normalizeDomain(domain, raw) {
  const out = emptyDomain(domain);
  if (!raw || typeof raw !== 'object') return out;
  for (const k of DOMAIN_DEFS[domain].keys) {
    if (Array.isArray(raw[k])) out[k] = raw[k];
  }
  return out;
}

function statePaths(sync) {
  const paths = currentPaths();
  const key = pathsKey(paths);
  if (sync.pathsKey !== key) {
    sync.pathsKey = key;
    sync.data = null;
    sync.mtimes = {};
    sync.pendingDomains.clear();
    sync.initialized = false;
  }
  return paths;
}

function loadDomainFromDisk(domain, paths, seedIfMissing) {
  const def = DOMAIN_DEFS[domain];
  const file = paths.files[def.fileKey];
  const exists = fs.existsSync(file);
  const { data } = loadYamlSync(file, null);
  if (!exists && seedIfMissing) {
    const seeded = seedData()[domain];
    try {
      writeYamlSync(file, seeded, { backup: false });
    } catch {
      /* ignore */
    }
    return { data: normalizeDomain(domain, seeded), mtime: statMtime(file) };
  }
  return { data: normalizeDomain(domain, data), mtime: statMtime(file) };
}

function statMtime(file) {
  try {
    const st = fs.statSync(file);
    // mtime + size fingerprint: mtime alone can be too coarse on some filesystems
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return '0:0';
  }
}

function initialize(sync, paths) {
  const data = {};
  for (const domain of DOMAINS) {
    const loaded = loadDomainFromDisk(domain, paths, true);
    data[domain] = loaded.data;
    sync.mtimes[domain] = loaded.mtime;
  }
  sync.data = data;
  sync.initialized = true;
}

function refreshFromDisk(sync, paths) {
  for (const domain of DOMAINS) {
    if (sync.pendingDomains.has(domain)) continue;
    const def = DOMAIN_DEFS[domain];
    const file = paths.files[def.fileKey];
    const mtime = statMtime(file);
    if (mtime !== sync.mtimes[domain]) {
      const loaded = loadDomainFromDisk(domain, paths, false);
      sync.data[domain] = loaded.data;
      sync.mtimes[domain] = loaded.mtime;
    }
  }
}

/** Read the authoritative in-memory state (refreshing from disk when needed). */
export function readDataSync({ fresh = false } = {}) {
  const paths = statePaths(SYNC);
  if (!SYNC.initialized || !SYNC.data) initialize(SYNC, paths);
  else if (!fresh && SYNC.pendingDomains.size === 0) refreshFromDisk(SYNC, paths);
  return SYNC.data;
}

export async function readData(opts) {
  return readDataSync(opts);
}

export function resetStoreCache() {
  SYNC.data = null;
  SYNC.mtimes = {};
  SYNC.pendingDomains.clear();
  SYNC.initialized = false;
  SYNC.pathsKey = '';
  if (SYNC.flushTimer) {
    clearTimeout(SYNC.flushTimer);
    SYNC.flushTimer = null;
  }
}

/** Layer 4: refuse an accidental 10+ -> 0 wipe unless explicitly allowed. */
export function assertNotAccidentalWipe(domain, prevList, nextList, allowEmptyWipe = false) {
  if (allowEmptyWipe) return;
  if (!Array.isArray(prevList) || !Array.isArray(nextList)) return;
  if (prevList.length >= 10 && nextList.length === 0) {
    throw new Error(`安全断路器已触发：拒绝将 ${domain} 从 ${prevList.length} 条清空为 0 条`);
  }
}

function sortById(list) {
  return [...(Array.isArray(list) ? list : [])].sort((a, b) => {
    const ka = String(a?.id ?? '');
    const kb = String(b?.id ?? '');
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

function sortDomainForWrite(domain, value) {
  const out = {};
  for (const k of DOMAIN_DEFS[domain].keys) out[k] = sortById(value?.[k]);
  return out;
}

function persistDomainSync(domain, value, prevValue, opts = {}) {
  const paths = currentPaths();
  const def = DOMAIN_DEFS[domain];
  for (const k of def.keys) {
    const prev = prevValue?.[k] || [];
    const next = value?.[k] || [];
    assertNotAccidentalWipe(`${domain}.${k}`, prev, next, opts.allowEmptyWipe === true);
  }
  const file = paths.files[def.fileKey];
  writeYamlSync(file, sortDomainForWrite(domain, value), { backup: true });
  SYNC.mtimes[domain] = statMtime(file);
  if (domain === 'notes' && !opts.skipEchoShield) markInternalWrite();
}

function scheduleFlush() {
  if (SYNC.flushTimer) return;
  SYNC.flushTimer = setTimeout(() => {
    SYNC.flushTimer = null;
    flushPendingDiskWrites().catch(() => {});
  }, FLUSH_DELAY_MS);
  if (typeof SYNC.flushTimer.unref === 'function') SYNC.flushTimer.unref();
}

/** Serialize every mutation through one promise chain. */
export function withWriteLock(fn, opts = {}) {
  const run = SYNC.writeQueue.then(async () => {
    SYNC.writeLockDepth += 1;
    SYNC.activeWriteCount += 1;
    try {
      return await fn();
    } finally {
      SYNC.writeLockDepth -= 1;
      SYNC.activeWriteCount -= 1;
      if (SYNC.writeLockDepth === 0 && !opts.skipEchoShield) markInternalWrite();
    }
  });
  SYNC.writeQueue = run.catch(() => {});
  return run;
}

/**
 * Apply a mutation to one or more domains. The callback receives cloned domain
 * slices, changes are persisted atomically (or batched with deferFlush).
 */
export async function updateDomains(domains, mutator, opts = {}) {
  const unique = [...new Set(domains)];
  return withWriteLock(async () => {
    const paths = statePaths(SYNC);
    if (!SYNC.initialized || !SYNC.data) initialize(SYNC, paths);
    else refreshFromDisk(SYNC, paths);
    const prev = {};
    const draft = {};
    for (const domain of unique) {
      prev[domain] = SYNC.data[domain];
      draft[domain] = structuredClone(SYNC.data[domain]);
    }
    const result = await mutator(draft, prev);
    if (opts.deferFlush) {
      for (const domain of unique) {
        SYNC.data = { ...SYNC.data, [domain]: draft[domain] };
        SYNC.pendingDomains.add(domain);
      }
      bumpStoreVersion();
      scheduleFlush();
    } else {
      // Persist BEFORE publishing to the in-memory cache so a rejected write
      // (e.g. the accidental-wipe circuit breaker) never poisons the cache.
      for (const domain of unique) {
        persistDomainSync(domain, draft[domain], prev[domain], opts);
      }
      for (const domain of unique) {
        SYNC.data = { ...SYNC.data, [domain]: draft[domain] };
        SYNC.pendingDomains.delete(domain);
      }
      bumpStoreVersion();
    }
    return result;
  }, opts);
}

export async function updateDomain(domain, mutator, opts = {}) {
  // The callback receives the whole draft domain map so cross-domain helpers
  // (MOC sync, link sync) can read sibling domains consistently.
  return updateDomains([domain], async (draft, prev) => mutator(draft, prev), opts);
}

/** Force all deferred domain writes to disk (called before ZIP / git / exit). */
export async function flushPendingDiskWrites() {
  if (SYNC.flushTimer) {
    clearTimeout(SYNC.flushTimer);
    SYNC.flushTimer = null;
  }
  if (SYNC.pendingDomains.size === 0) return { flushed: [] };
  return withWriteLock(
    async () => {
      const domains = [...SYNC.pendingDomains];
      for (const domain of domains) {
        persistDomainSync(domain, SYNC.data[domain], SYNC.data[domain], { skipEchoShield: true });
        SYNC.pendingDomains.delete(domain);
      }
      return { flushed: domains };
    },
    { skipEchoShield: true },
  );
}

if (typeof process !== 'undefined' && !globalThis.__ORBIT_BEFORE_EXIT_HOOKED__) {
  globalThis.__ORBIT_BEFORE_EXIT_HOOKED__ = true;
  process.on('beforeExit', () => {
    if (SYNC.pendingDomains.size > 0) {
      try {
        for (const domain of [...SYNC.pendingDomains]) {
          persistDomainSync(domain, SYNC.data[domain], SYNC.data[domain]);
          SYNC.pendingDomains.delete(domain);
        }
      } catch {
        /* best effort on exit */
      }
    }
  });
}

export function newId() {
  return uid();
}

export function findNote(data, id) {
  return data.notes.notes.find((n) => n.id === id);
}

export function findFolder(data, id) {
  return data.notes.folders.find((f) => f.id === id);
}

export function collectDescendantFolderIds(data, folderId) {
  const out = new Set([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of data.notes.folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        changed = true;
      }
    }
  }
  return out;
}

/** Ordered folder chain from root down to the given folder. */
export function folderChain(data, folderId) {
  const chain = [];
  const seen = new Set();
  let cur = folderId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const f = findFolder(data, cur);
    if (!f) break;
    chain.unshift(f);
    cur = f.parentId;
  }
  return chain;
}

export function folderPathNames(data, folderId) {
  return folderChain(data, folderId).map((f) => f.name);
}

export function getDomainShape(domain) {
  return DOMAIN_DEFS[domain];
}

/** Rebuild every domain file from current memory (used by import/restore). */
export async function writeAllDomainsNow(data, opts = {}) {
  return withWriteLock(async () => {
    for (const domain of DOMAINS) {
      if (data[domain]) {
        SYNC.data[domain] = normalizeDomain(domain, data[domain]);
        persistDomainSync(domain, SYNC.data[domain], opts.allowEmptyWipe ? SYNC.data[domain] : SYNC.data[domain], {
          allowEmptyWipe: opts.allowEmptyWipe === true,
        });
        SYNC.pendingDomains.delete(domain);
      }
    }
    bumpStoreVersion();
    return SYNC.data;
  });
}

export function directorySizeBytes(dir) {
  let total = 0;
  const walk = (d) => {
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      try {
        if (e.isDirectory()) walk(p);
        else total += fs.statSync(p).size;
      } catch {
        /* ignore */
      }
    }
  };
  walk(dir);
  return total;
}

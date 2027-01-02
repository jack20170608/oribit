import fs from 'node:fs';
import { currentPaths, isInternalWriteActive, getStoreVersion } from './store/core.js';
import { rebuildNotesIndexFromDisk } from './store/notes.js';

const WATCH_STATE_KEY = '__ORBIT_EVENTS_STATE__';

const state =
  globalThis[WATCH_STATE_KEY] ||
  (globalThis[WATCH_STATE_KEY] = {
    subscribers: new Set(),
    watcher: null,
    watchedDir: '',
    pollTimer: null,
    heartbeat: null,
    debounceTimer: null,
    rescanning: false,
    lastSignature: '',
    startedAt: 0,
    published: 0,
  });

const IGNORED_PATH_RE = /(\.tmp|\.bak|\.corrupt|(^|[\\/])\.history([\\/]|$)|(^|[\\/])\.trash([\\/]|$)|(^|[\\/])\.git([\\/]|$)|(^|[\\/])metadata\.yaml|(^|[\\/])assets([\\/]|$))/i;

function writeSse(subscriber, event, data) {
  try {
    subscriber.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    state.subscribers.delete(subscriber);
  }
}

export function publishEvent(event, data) {
  state.published += 1;
  for (const sub of state.subscribers) writeSse(sub, event, data);
  return state.subscribers.size;
}

export function subscribeSse(req, res) {
  res.status = 200;
  const headers = {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  };
  if (typeof res.writeHead === 'function') {
    res.writeHead(200, headers);
  } else {
    for (const [k, v] of Object.entries(headers)) res.setHeader?.(k, v);
  }
  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, storeVersion: getStoreVersion(), at: new Date().toISOString() })}\n\n`);
  state.subscribers.add(res);
  ensureWatcher();
  ensureHeartbeat();
  const cleanup = () => {
    state.subscribers.delete(res);
  };
  req.on?.('close', cleanup);
  req.on?.('aborted', cleanup);
  res.on?.('close', cleanup);
  res.on?.('error', cleanup);
  return cleanup;
}

export function ensureHeartbeat() {
  if (state.heartbeat) return;
  state.heartbeat = setInterval(() => {
    for (const sub of state.subscribers) {
      try {
        sub.write(`: heartbeat ${Date.now()}\n\n`); // SSE comment keeps proxies alive
      } catch {
        state.subscribers.delete(sub);
      }
    }
  }, 25000);
  state.heartbeat.unref?.();
}

function directorySignature(dir) {
  const parts = [];
  const walk = (d, depth) => {
    if (depth > 8) return;
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'assets' || IGNORED_PATH_RE.test(e.name)) continue;
      const p = `${d}/${e.name}`;
      try {
        const st = fs.statSync(p);
        parts.push(`${p}:${Math.floor(st.mtimeMs)}:${st.size}`);
      } catch {
        /* ignore */
      }
      if (e.isDirectory()) walk(p, depth + 1);
    }
  };
  walk(dir, 0);
  return parts.join('|');
}

async function handleExternalChange(source = 'fs.watch') {
  if (isInternalWriteActive()) {
    state.lastSignature = directorySignature(currentPaths().notesDir);
    return;
  }
  if (state.rescanning) return;
  state.rescanning = true;
  try {
    const stats = await rebuildNotesIndexFromDisk();
    state.lastSignature = directorySignature(currentPaths().notesDir);
    const hasChanges =
      source === 'manual' ||
      (stats?.added || 0) > 0 ||
      (stats?.updated || 0) > 0 ||
      (stats?.removed || 0) > 0 ||
      (stats?.repaired || 0) > 0 ||
      (stats?.barePromoted || 0) > 0 ||
      (stats?.foldersChanged || 0) > 0 ||
      (stats?.mocsSynced || 0) > 0 ||
      (stats?.changedNoteIds?.length || 0) > 0;
    if (hasChanges) {
      publishEvent('notes-synced', {
        source,
        stats,
        storeVersion: getStoreVersion(),
        at: new Date().toISOString(),
      });
    }
  } catch (err) {
    publishEvent('notes-sync-error', { source, error: String(err?.message || err), at: new Date().toISOString() });
  } finally {
    state.rescanning = false;
  }
}

function scheduleRescan(pathHint = '', source = 'fs.watch') {
  if (pathHint && IGNORED_PATH_RE.test(String(pathHint))) return;
  if (state.debounceTimer) clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(() => {
    state.debounceTimer = null;
    handleExternalChange(source).catch(() => {});
  }, 550);
  state.debounceTimer.unref?.();
}

export function ensureWatcher() {
  const paths = currentPaths();
  if ((state.watcher || state.pollTimer) && state.watchedDir === paths.notesDir) {
    return { started: false, reason: 'already-running' };
  }
  if (state.watcher || state.pollTimer) {
    stopWatchingFiles();
  }
  state.startedAt = Date.now();
  state.watchedDir = paths.notesDir;
  state.lastSignature = directorySignature(paths.notesDir);
  let mode = 'polling';
  try {
    const watcher = fs.watch(paths.notesDir, { recursive: true }, (_event, filename) => {
      if (isInternalWriteActive()) return;
      const hint = filename ? String(filename) : '';
      if (hint && IGNORED_PATH_RE.test(hint)) return;
      scheduleRescan(hint, 'fs.watch');
    });
    watcher.on('error', () => {
      try {
        watcher.close();
      } catch {
        /* ignore */
      }
      state.watcher = null;
    });
    state.watcher = watcher;
    mode = 'fs.watch';
  } catch {
    state.watcher = null;
  }
  // Always pair with a lightweight signature poll while subscribers are connected:
  // catches WSL/DrvFs, Docker bind mounts, and atomic editor renames missed by fs.watch.
  startPollingFallback();
  return { started: true, mode };
}

function startPollingFallback() {
  if (state.pollTimer) return { started: false, mode: 'polling' };
  state.lastSignature = directorySignature(currentPaths().notesDir);
  state.pollTimer = setInterval(() => {
    if (state.subscribers.size === 0 || state.rescanning) return;
    const notesDir = currentPaths().notesDir;
    if (isInternalWriteActive()) {
      state.lastSignature = directorySignature(notesDir);
      return;
    }
    const signature = directorySignature(notesDir);
    if (signature !== state.lastSignature) {
      state.lastSignature = signature;
      scheduleRescan('', 'poll');
    }
  }, 1500);
  state.pollTimer.unref?.();
  return { started: true, mode: 'polling' };
}

export function restartWatcher() {
  if (!state.watcher && !state.pollTimer) return;
  stopWatchingFiles();
  ensureWatcher();
}

function stopWatchingFiles() {
  if (state.watcher) {
    try {
      state.watcher.close();
    } catch {
      /* ignore */
    }
    state.watcher = null;
  }
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
  }
  state.watchedDir = '';
}

export function closeWatcher() {
  stopWatchingFiles();
  if (state.heartbeat) {
    clearInterval(state.heartbeat);
    state.heartbeat = null;
  }
  state.subscribers.clear();
}

export function watcherStatus() {
  return {
    running: !!state.watcher || !!state.pollTimer,
    mode: state.watcher ? 'fs.watch' : state.pollTimer ? 'polling' : 'stopped',
    subscribers: state.subscribers.size,
    eventsPublished: state.published,
    startedAt: state.startedAt,
  };
}

/** Only used by tests / manual triggers. */
export async function triggerRescan() {
  await handleExternalChange('manual');
}

/** Register a writer ({ write(chunk) }) and return an unsubscribe function. */
export function addSubscriber(writer) {
  state.subscribers.add(writer);
  ensureWatcher();
  ensureHeartbeat();
  return () => state.subscribers.delete(writer);
}

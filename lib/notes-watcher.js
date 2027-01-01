import fs from 'node:fs';
import { currentPaths, isInternalWriteActive, getStoreVersion } from './store/core.js';
import { rebuildNotesIndexFromDisk } from './store/notes.js';

const WATCH_STATE_KEY = '__ORBIT_EVENTS_STATE__';

const state =
  globalThis[WATCH_STATE_KEY] ||
  (globalThis[WATCH_STATE_KEY] = {
    subscribers: new Set(),
    watcher: null,
    pollTimer: null,
    heartbeat: null,
    debounceTimer: null,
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
    if (depth > 4) return;
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'metadata.yaml' || e.name === 'assets') continue;
      const p = `${d}/${e.name}`;
      try {
        const st = fs.statSync(p);
        parts.push(`${p}:${st.mtimeMs}:${st.size}`);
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
  if (isInternalWriteActive()) return;
  try {
    const stats = await rebuildNotesIndexFromDisk();
    publishEvent('notes-synced', {
      source,
      stats,
      storeVersion: getStoreVersion(),
      at: new Date().toISOString(),
    });
  } catch (err) {
    publishEvent('notes-sync-error', { source, error: String(err?.message || err), at: new Date().toISOString() });
  }
}

function scheduleRescan(pathHint = '') {
  if (pathHint && IGNORED_PATH_RE.test(String(pathHint))) return;
  if (debounceTimerActive()) return;
  if (state.debounceTimer) clearTimeout(state.debounceTimer);
  state.debounceTimer = setTimeout(() => {
    state.debounceTimer = null;
    handleExternalChange('fs.watch').catch(() => {});
  }, 650);
  state.debounceTimer.unref?.();
}

function debounceTimerActive() {
  return false;
}

export function ensureWatcher() {
  const paths = currentPaths();
  if (state.watcher || state.pollTimer) return { started: false, reason: 'already-running' };
  state.startedAt = Date.now();
  try {
    const watcher = fs.watch(paths.notesDir, { recursive: true }, (_event, filename) => {
      if (isInternalWriteActive()) return;
      const hint = filename ? String(filename) : '';
      if (hint && IGNORED_PATH_RE.test(hint)) return;
      scheduleRescan(hint);
    });
    watcher.on('error', () => {
      try {
        watcher.close();
      } catch {
        /* ignore */
      }
      state.watcher = null;
      startPollingFallback();
    });
    state.watcher = watcher;
    state.lastSignature = directorySignature(paths.notesDir);
    return { started: true, mode: 'fs.watch' };
  } catch {
    return startPollingFallback();
  }
}

function startPollingFallback() {
  if (state.pollTimer) return { started: false, mode: 'polling' };
  state.lastSignature = directorySignature(currentPaths().notesDir);
  state.pollTimer = setInterval(() => {
    if (isInternalWriteActive()) return;
    const signature = directorySignature(currentPaths().notesDir);
    if (signature !== state.lastSignature) {
      state.lastSignature = signature;
      scheduleRescan();
    }
  }, 2000);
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

import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

/** Convert Date instances produced by YAML timestamps back into ISO strings. */
export function jsonSafe(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = jsonSafe(v);
    return out;
  }
  return value;
}

export function dumpYaml(obj) {
  return yaml.dump(jsonSafe(obj), {
    schema: yaml.JSON_SCHEMA,
    lineWidth: -1,
    noRefs: true,
    sortKeys: false,
  });
}

export function parseYaml(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  // JSON_SCHEMA keeps ISO dates as plain strings (DEFAULT_SCHEMA would turn
  // `2026-12-29` into a Date and corrupt date-only fields such as dueDate).
  const parsed = yaml.load(text, { schema: yaml.JSON_SCHEMA });
  return parsed == null ? null : jsonSafe(parsed);
}

export function backupFileSync(file) {
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 0) {
      fs.copyFileSync(file, `${file}.bak`);
    }
  } catch {
    /* backup is best effort */
  }
}

/**
 * Layer 1 of the reliability contract: tmp file -> fsync -> rename.
 * Falls back to a direct write when Windows antivirus locks the target.
 */
export function writeFileAtomicSync(file, data, { backup = false } = {}) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  if (backup) backupFileSync(file);
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w');
    fs.writeFileSync(fd, data, 'utf8');
    try {
      fs.fsyncSync(fd);
    } catch {
      /* fsync unsupported on some filesystems */
    }
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      if (fd !== null) fs.closeSync(fd);
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* ignore */
    }
    if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
      fs.writeFileSync(file, data, 'utf8');
      try {
        const f = fs.openSync(file, 'r+');
        fs.fsyncSync(f);
        fs.closeSync(f);
      } catch {
        /* ignore */
      }
      return;
    }
    throw err;
  }
}

export function writeYamlSync(file, obj, opts = { backup: true }) {
  writeFileAtomicSync(file, dumpYaml(obj), opts);
}

/**
 * Layer 2 + 3: read with automatic corruption quarantine and .bak self-healing.
 * Returns { data, recovered, corruptPath }.
 */
export function loadYamlSync(file, fallback = null) {
  const bak = `${file}.bak`;
  const tryRead = (target) => {
    if (!fs.existsSync(target)) return { ok: false, missing: true };
    let text;
    try {
      text = fs.readFileSync(target, 'utf8');
    } catch {
      return { ok: false };
    }
    if (!text.trim()) return { ok: false, missing: false };
    try {
      const parsed = parseYaml(text);
      if (parsed === null || typeof parsed !== 'object') return { ok: false, missing: false };
      return { ok: true, data: parsed };
    } catch {
      return { ok: false, missing: false };
    }
  };

  const main = tryRead(file);
  if (main.ok) return { data: main.data, recovered: false, corruptPath: null };

  if (main.missing && !fs.existsSync(bak)) {
    return { data: fallback, recovered: false, corruptPath: null };
  }

  let corruptPath = null;
  if (!main.missing && fs.existsSync(file)) {
    corruptPath = `${file}.corrupt.${Date.now()}`;
    try {
      fs.copyFileSync(file, corruptPath);
    } catch {
      /* ignore */
    }
  }

  const backup = tryRead(bak);
  if (backup.ok) {
    try {
      writeFileAtomicSync(file, dumpYaml(backup.data));
    } catch {
      /* ignore */
    }
    return { data: backup.data, recovered: true, corruptPath };
  }

  if (!main.missing) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      /* ignore */
    }
  }
  return { data: fallback, recovered: false, corruptPath };
}

export function timestamp() {
  return new Date().toISOString();
}

export function uid() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

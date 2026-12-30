/**
 * CJK bigram + Latin trigram inverted index with O(1) incremental updates.
 * Built per domain and cached by storeVersion so repeated queries stay < 2ms.
 */

const CJK_RE = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
const CJK_RUN_RE = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g;
const WORD_RE = /[a-z0-9_]+/g;

export function tokenize(text) {
  const s = String(text ?? '').toLowerCase();
  const terms = new Set();
  const words = s.match(WORD_RE) || [];
  for (const w of words) {
    terms.add(`w:${w}`);
    if (w.length >= 3) {
      for (let i = 0; i < w.length - 2; i += 1) terms.add(`t:${w.slice(i, i + 3)}`);
    }
  }
  const runs = s.match(CJK_RUN_RE) || [];
  for (const run of runs) {
    terms.add(`w:${run}`);
    for (let i = 0; i < run.length - 1; i += 1) terms.add(`b:${run.slice(i, i + 2)}`);
  }
  return terms;
}

export class InvertedIndex {
  constructor() {
    this.postings = new Map();
    this.docs = new Map();
  }

  add(id, text) {
    if (this.docs.has(id)) this.remove(id);
    const terms = tokenize(text);
    this.docs.set(id, terms);
    for (const t of terms) {
      let set = this.postings.get(t);
      if (!set) {
        set = new Set();
        this.postings.set(t, set);
      }
      set.add(id);
    }
  }

  remove(id) {
    const terms = this.docs.get(id);
    if (!terms) return;
    for (const t of terms) {
      const set = this.postings.get(t);
      if (!set) continue;
      set.delete(id);
      if (set.size === 0) this.postings.delete(t);
    }
    this.docs.delete(id);
  }

  has(id) {
    return this.docs.has(id);
  }

  /** Candidate ids for one query term; null means "cannot narrow, scan all". */
  candidateIds(term) {
    const s = String(term).toLowerCase();
    let ids = null;
    const intersect = (set) => {
      ids = ids === null ? new Set(set) : new Set([...ids].filter((x) => set.has(x)));
    };

    if (CJK_RE.test(s)) {
      const runs = s.match(CJK_RUN_RE) || [];
      const nonCjk = s.replace(CJK_RUN_RE, ' ').trim();
      if (s.length === 1) return null;
      for (const run of runs) {
        if (run.length === 1) return null;
        for (let i = 0; i < run.length - 1; i += 1) {
          const set = this.postings.get(`b:${run.slice(i, i + 2)}`);
          if (!set) return new Set();
          intersect(set);
        }
      }
      if (nonCjk) {
        for (const w of nonCjk.match(WORD_RE) || []) {
          const set = this.lookupLatin(w);
          if (!set) return null;
          intersect(set);
        }
      }
      return ids || new Set();
    }

    if (!/[a-z0-9_]/.test(s)) return null;
    for (const w of s.match(WORD_RE) || []) {
      const set = this.lookupLatin(w);
      if (!set) return null;
      intersect(set);
    }
    return ids;
  }

  lookupLatin(word) {
    if (word.length < 3) {
      // Union of all words starting with the short fragment.
      let out = null;
      for (const [term, set] of this.postings) {
        if (term.startsWith(`w:${word}`)) {
          out = out ? new Set([...out, ...set]) : new Set(set);
        }
      }
      return out;
    }
    let out = null;
    for (let i = 0; i < word.length - 2; i += 1) {
      const set = this.postings.get(`t:${word.slice(i, i + 3)}`);
      if (!set) return new Set();
      out = out ? new Set([...out].filter((x) => set.has(x))) : new Set(set);
    }
    return out;
  }

  search(terms) {
    let result = null;
    for (const term of terms) {
      const ids = this.candidateIds(term);
      if (ids === null) continue;
      result = result === null ? new Set(ids) : new Set([...result].filter((x) => ids.has(x)));
      if (result.size === 0) return result;
    }
    return result;
  }
}

const CACHE_KEY = '__ORBIT_SEARCH_INDEX_CACHE__';
function cache() {
  if (!globalThis[CACHE_KEY]) globalThis[CACHE_KEY] = new Map();
  return globalThis[CACHE_KEY];
}

export function invalidateIndexes() {
  cache().clear();
}

/**
 * Get a cached index built from docs. Rebuilt whenever version changes.
 * docs: Array<{ id, text }>
 */
export function getCachedIndex(kind, version, buildDocs) {
  const entry = cache().get(kind);
  if (entry && entry.version === version) return entry.index;
  const index = new InvertedIndex();
  for (const doc of buildDocs()) index.add(doc.id, doc.text);
  cache().set(kind, { version, index });
  return index;
}

export function perfNow() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

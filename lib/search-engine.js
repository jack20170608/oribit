/**
 * Orbit advanced search: multi-term AND, quoted phrases, -exclusions and
 * tag:/title:/folder:/group:/list:/is:/series:/status:/priority: operators.
 * Shared by notes, bookmarks, tasks, stickies, contacts and the command palette.
 */

const FIELD_NAMES = new Set([
  'tag',
  'tags',
  'title',
  'folder',
  'group',
  'list',
  'series',
  'status',
  'priority',
  'is',
  'due',
]);

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = haystack.indexOf(needle, idx)) !== -1) {
    count += 1;
    idx += needle.length;
  }
  return count;
}

export function parseQuery(raw) {
  const out = {
    terms: [],
    phrases: [],
    notTerms: [],
    notPhrases: [],
    include: { tag: [], is: [] },
    exclude: { tag: [], is: [] },
    fields: {},
  };
  const s = String(raw ?? '');
  let i = 0;

  const skipSpace = () => {
    while (i < s.length && /\s/.test(s[i])) i += 1;
  };
  const readValue = () => {
    if (s[i] === '"') {
      const end = s.indexOf('"', i + 1);
      const v = end === -1 ? s.slice(i + 1) : s.slice(i + 1, end);
      i = end === -1 ? s.length : end + 1;
      return v;
    }
    const start = i;
    while (i < s.length && !/\s/.test(s[i])) i += 1;
    return s.slice(start, i);
  };

  while (i < s.length) {
    skipSpace();
    if (i >= s.length) break;
    let neg = false;
    if (s[i] === '-' && i + 1 < s.length && !/\s/.test(s[i + 1])) {
      neg = true;
      i += 1;
    }
    if (s[i] === '#') {
      i += 1;
      const v = readValue();
      if (v) (neg ? out.exclude.tag : out.include.tag).push(v.toLowerCase());
      continue;
    }
    const fieldMatch = /^([a-zA-Z]+):/.exec(s.slice(i));
    if (fieldMatch && FIELD_NAMES.has(fieldMatch[1].toLowerCase())) {
      const field = fieldMatch[1].toLowerCase();
      i += fieldMatch[0].length;
      const v = readValue();
      if (!v) continue;
      if (field === 'tag' || field === 'tags') {
        (neg ? out.exclude.tag : out.include.tag).push(v.toLowerCase());
      } else if (field === 'is') {
        (neg ? out.exclude.is : out.include.is).push(v.toLowerCase());
      } else {
        out.fields[field] = { value: v.toLowerCase(), neg };
      }
      continue;
    }
    if (s[i] === '"') {
      const end = s.indexOf('"', i + 1);
      const v = end === -1 ? s.slice(i + 1) : s.slice(i + 1, end);
      i = end === -1 ? s.length : end + 1;
      if (v) (neg ? out.notPhrases : out.phrases).push(v.toLowerCase());
      continue;
    }
    const start = i;
    while (i < s.length && !/\s/.test(s[i])) i += 1;
    const v = s.slice(start, i).toLowerCase();
    if (v) (neg ? out.notTerms : out.terms).push(v);
  }
  return out;
}

export function allQueryTerms(q) {
  return [...q.terms, ...q.phrases];
}

function negateMatch(q, haystack) {
  for (const t of [...q.notTerms, ...q.notPhrases]) if (haystack.includes(t)) return false;
  return true;
}

function textScore({ q, title, body, tags, extra = '', url = '', dateBoost = 0 }) {
  let score = dateBoost;
  const titleL = title.toLowerCase();
  const bodyL = body.toLowerCase();
  const extraL = extra.toLowerCase();
  const urlL = url.toLowerCase();
  const tagsL = tags.map((t) => String(t).toLowerCase());
  const terms = allQueryTerms(q);
  for (const t of terms) {
    const isPhrase = q.phrases.includes(t);
    if (titleL === t) score += 1000;
    else if (titleL.includes(t)) score += 400;
    if (tagsL.some((tag) => tag === t)) score += 250;
    else if (tagsL.some((tag) => tag.includes(t))) score += 120;
    if (extraL.includes(t)) score += 80;
    if (bodyL) {
      const c = countOccurrences(bodyL, t);
      if (c) score += Math.min(c, 6) * (isPhrase ? 60 : 40);
    }
    if (urlL && urlL.includes(t)) score += 60;
    if (isPhrase) score += 80;
  }
  return score;
}


function matchesIsFlags(q, { publicFlag = false, pinnedFlag = false }) {
  for (const f of q.include.is) {
    if (f === 'public' && !publicFlag) return false;
    if (f === 'private' && publicFlag) return false;
    if (f === 'pinned' && !pinnedFlag) return false;
  }
  for (const f of q.exclude.is) {
    if (f === 'public' && publicFlag) return false;
    if (f === 'private' && !publicFlag) return false;
    if (f === 'pinned' && pinnedFlag) return false;
  }
  return true;
}

function commonTagsFilter(q, tags) {
  const tagsL = (tags || []).map((t) => String(t).toLowerCase());
  for (const t of q.include.tag) if (!tagsL.includes(t)) return false;
  for (const t of q.exclude.tag) if (tagsL.includes(t)) return false;
  return true;
}

function recentBoost(updatedAt) {
  const ts = Date.parse(updatedAt || '');
  if (!Number.isFinite(ts)) return 0;
  const days = (Date.now() - ts) / 86400000;
  if (days <= 2) return 30;
  if (days <= 14) return 20;
  return 0;
}

function finisWithSort(results) {
  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ta = Date.parse(a.updatedAt || '') || 0;
    const tb = Date.parse(b.updatedAt || '') || 0;
    return tb - ta;
  });
}

function folderMatches(data, note, value) {
  if (!value) return true;
  const seen = new Set();
  let cur = note.folderId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const f = data.notes.folders.find((x) => x.id === cur);
    if (!f) break;
    if (String(f.name).toLowerCase().includes(value)) return true;
    cur = f.parentId;
  }
  return false;
}

/**
 * Shared evaluator. Each note/bookmark/task is scored; `q` parsed once.
 * contentById optional map (id -> full body) for full-text search.
 */
export function searchNotes(q, data, contentById = null) {
  const results = [];
  for (const note of data.notes.notes) {
    const wantTrash = q.include.is.includes('trash');
    if (wantTrash !== !!note.trashedAt) continue;
    if (note.folderIndex && !q.include.is.includes('moc')) continue;
    const tags = note.tags || [];
    if (!commonTagsFilter(q, tags)) continue;
    if (!matchesIsFlags(q, { publicFlag: !!note.isPublic, pinnedFlag: !!note.pinned })) continue;
    if (q.fields.title) {
      const ok = String(note.title).toLowerCase().includes(q.fields.title.value);
      if (q.fields.title.neg ? ok : !ok) continue;
    }
    if (q.fields.folder) {
      const ok = folderMatches(data, note, q.fields.folder.value);
      if (q.fields.folder.neg ? ok : !ok) continue;
    }
    if (q.fields.series) {
      const ok = String(note.series || '').toLowerCase() === q.fields.series.value;
      if (q.fields.series.neg ? ok : !ok) continue;
    }
    const body = contentById ? contentById(note.id) || '' : '';
    const haystack = `${note.title}\n${tags.join(' ')}\n${(note.keywords || []).join(' ')}\n${note.excerpt || ''}\n${note.series || ''}\n${body}`.toLowerCase();
    if (!allQueryTerms(q).every((t) => haystack.includes(t))) continue;
    if (!negateMatch(q, haystack)) continue;
    const score = textScore({
      q,
      title: note.title,
      body: `${note.excerpt || ''} ${body}`,
      tags,
      extra: `${(note.keywords || []).join(' ')} ${note.series || ''}`,
      dateBoost: recentBoost(note.updatedAt),
    });
    results.push({ id: note.id, score, updatedAt: note.updatedAt, item: note });
  }
  return finisWithSort(results);
}

export function searchBookmarks(q, data) {
  const results = [];
  for (const bm of data.bookmarks.bookmarks) {
    if (!commonTagsFilter(q, bm.tags)) continue;
    if (!matchesIsFlags(q, { pinnedFlag: !!bm.pinned })) continue;
    if (q.fields.title) {
      const ok = String(bm.title).toLowerCase().includes(q.fields.title.value);
      if (q.fields.title.neg ? ok : !ok) continue;
    }
    const groupIds = [...new Set([...(bm.groupId ? [bm.groupId] : []), ...(Array.isArray(bm.groupIds) ? bm.groupIds : [])])];
    const groupsOf = groupIds.map((id) => data.bookmarks.groups.find((x) => x.id === id)).filter(Boolean);
    if (q.fields.group) {
      const ok = groupsOf.length
        ? groupsOf.some((g) => String(g.name).toLowerCase().includes(q.fields.group.value))
        : q.fields.group.value === '未分组';
      if (q.fields.group.neg ? ok : !ok) continue;
    }
    const groupName = groupsOf.map((g) => g.name).join(' ');
    const haystack = `${bm.title}\n${bm.url}\n${bm.description || ''}\n${(bm.tags || []).join(' ')}\n${groupName}`.toLowerCase();
    if (!allQueryTerms(q).every((t) => haystack.includes(t))) continue;
    if (!negateMatch(q, haystack)) continue;
    const score = textScore({
      q,
      title: bm.title,
      body: bm.description || '',
      tags: bm.tags || [],
      extra: groupName,
      url: bm.url,
      dateBoost: recentBoost(bm.updatedAt),
    });
    results.push({ id: bm.id, score, updatedAt: bm.updatedAt, item: bm });
  }
  return finisWithSort(results);
}

export function searchTasks(q, data) {
  const results = [];
  for (const task of data.tasks.tasks) {
    if (!commonTagsFilter(q, task.tags)) continue;
    if (q.fields.title) {
      const ok = String(task.title).toLowerCase().includes(q.fields.title.value);
      if (q.fields.title.neg ? ok : !ok) continue;
    }
    if (q.fields.status) {
      const v = q.fields.status.value;
      const isOverdue = v === 'overdue';
      const overdue = isOverdue && task.status !== 'done' && task.dueDate && task.dueDate < new Date().toISOString().slice(0, 10);
      const ok = isOverdue ? overdue : task.status === v || (v === 'open' && task.status !== 'done');
      if (q.fields.status.neg ? ok : !ok) continue;
    }
    if (q.fields.priority) {
      const ok = task.priority === q.fields.priority.value;
      if (q.fields.priority.neg ? ok : !ok) continue;
    }
    if (q.fields.list) {
      const l = data.tasks.lists.find((x) => x.id === task.listId);
      const ok = l ? String(l.name).toLowerCase().includes(q.fields.list.value) : false;
      if (q.fields.list.neg ? ok : !ok) continue;
    }
    if (!matchesIsFlags(q, { pinnedFlag: !!task.pinned })) continue;
    const list = data.tasks.lists.find((x) => x.id === task.listId);
    const haystack = `${task.title}\n${task.notes || ''}\n${(task.tags || []).join(' ')}\n${list?.name || ''}`.toLowerCase();
    if (!allQueryTerms(q).every((t) => haystack.includes(t))) continue;
    if (!negateMatch(q, haystack)) continue;
    const score = textScore({
      q,
      title: task.title,
      body: task.notes || '',
      tags: task.tags || [],
      extra: list?.name || '',
      dateBoost: recentBoost(task.updatedAt),
    });
    results.push({ id: task.id, score, updatedAt: task.updatedAt, item: task });
  }
  return finisWithSort(results);
}

export function searchStickies(q, data) {
  const results = [];
  for (const sticky of data.stickies.stickies) {
    if (!commonTagsFilter(q, sticky.tags)) continue;
    if (!matchesIsFlags(q, { publicFlag: !!sticky.isPublic, pinnedFlag: !!sticky.pinned })) continue;
    const haystack = `${sticky.content}\n${(sticky.tags || []).join(' ')}`.toLowerCase();
    if (!allQueryTerms(q).every((t) => haystack.includes(t))) continue;
    if (!negateMatch(q, haystack)) continue;
    const score = textScore({
      q,
      title: '',
      body: sticky.content,
      tags: sticky.tags || [],
      dateBoost: recentBoost(sticky.updatedAt),
    });
    results.push({ id: sticky.id, score, updatedAt: sticky.updatedAt, item: sticky });
  }
  return finisWithSort(results);
}

export function searchContacts(q, data) {
  const results = [];
  for (const c of data.contacts.contacts) {
    if (!commonTagsFilter(q, c.tags)) continue;
    const channelText = (c.channels || []).map((ch) => `${ch.label || ''} ${ch.value || ''} ${ch.type || ''}`).join('\n');
    const haystack = `${c.name}\n${c.role || ''}\n${c.team || ''}\n${c.organization || ''}\n${c.location || ''}\n${(c.tags || []).join(' ')}\n${c.notes || ''}\n${channelText}`.toLowerCase();
    if (!allQueryTerms(q).every((t) => haystack.includes(t))) continue;
    if (!negateMatch(q, haystack)) continue;
    const score = textScore({
      q,
      title: c.name,
      body: `${c.notes || ''}\n${c.role || ''}\n${c.organization || ''}\n${channelText}`,
      tags: c.tags || [],
      extra: `${c.team || ''} ${c.location || ''}`,
    });
    results.push({ id: c.id, score, updatedAt: c.updatedAt, item: c });
  }
  return finisWithSort(results);
}

/** Unified cross-module search for the command palette. */
export function searchAll(raw, data, { contentById = null, limits = {} } = {}) {
  const q = parseQuery(raw);
  const out = [];
  const a = searchNotes(q, data, contentById).slice(0, limits.notes ?? 8);
  const b = searchBookmarks(q, data).slice(0, limits.bookmarks ?? 6);
  const c = searchTasks(q, data).slice(0, limits.tasks ?? 6);
  const d = searchStickies(q, data).slice(0, limits.stickies ?? 5);
  const e = searchContacts(q, data).slice(0, limits.contacts ?? 5);
  for (const r of a) out.push({ type: 'note', ...r });
  for (const r of b) out.push({ type: 'bookmark', ...r });
  for (const r of c) out.push({ type: 'task', ...r });
  for (const r of d) out.push({ type: 'sticky', ...r });
  for (const r of e) out.push({ type: 'contact', ...r });
  return out;
}

import { readDataSync, updateDomain, newId } from './core.js';
import { HttpError } from '../errors.js';
import { parseQuery, searchContacts } from '../search-engine.js';
import { normalizeTags } from './notes.js';
import { CHANNEL_TYPES } from '../contact-utils.js';

function normalizeChannels(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const ch of input) {
    if (!ch) continue;
    const type = String(ch.type ?? '').toLowerCase();
    if (!CHANNEL_TYPES.includes(type)) {
      throw new HttpError(`不支持的渠道类型：${ch.type}`, 400);
    }
    const value = String(ch.value ?? '').trim();
    if (!value) continue;
    out.push({
      id: ch.id || newId(),
      type,
      label: String(ch.label ?? '').trim() || type,
      value,
      primary: ch.primary === true,
    });
  }
  if (out.length && !out.some((c) => c.primary)) out[0].primary = true;
  if (out.filter((c) => c.primary).length > 1) {
    let seen = false;
    for (const c of out) {
      if (c.primary) {
        if (seen) c.primary = false;
        seen = true;
      }
    }
  }
  return out;
}

export function listContacts(opts = {}) {
  const { q = '', organization = '', team = '', pinned = false } = opts;
  const data = readDataSync();
  let contacts;
  if (String(q || '').trim()) contacts = searchContacts(parseQuery(q), data).map((r) => r.item);
  else contacts = [...data.contacts.contacts];
  if (organization) contacts = contacts.filter((c) => String(c.organization || '').toLowerCase() === String(organization).toLowerCase());
  if (team) contacts = contacts.filter((c) => String(c.team || '').toLowerCase() === String(team).toLowerCase());
  if (pinned) contacts = contacts.filter((c) => c.pinned);
  contacts.sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
    return String(a.name).localeCompare(String(b.name), 'zh-CN');
  });
  return { contacts, total: contacts.length };
}

export function getContact(id) {
  const data = readDataSync();
  const contact = data.contacts.contacts.find((c) => c.id === id);
  if (!contact) throw new HttpError('联系人不存在', 404, 'NOT_FOUND');
  return contact;
}

export async function createContact(input = {}) {
  return updateDomain('contacts', (d) => {
    const name = String(input.name ?? '').trim();
    if (!name) throw new HttpError('联系人姓名不能为空', 400);
    const now = new Date().toISOString();
    const contact = {
      id: newId(),
      name,
      role: String(input.role ?? '').trim(),
      team: String(input.team ?? '').trim(),
      organization: String(input.organization ?? '').trim(),
      location: String(input.location ?? '').trim(),
      timezone: String(input.timezone ?? '').trim(),
      tags: normalizeTags(input.tags),
      notes: String(input.notes ?? '').trim(),
      pinned: input.pinned === true,
      relation: ['upstream', 'downstream', 'peer'].includes(input.relation) ? input.relation : 'peer',
      scope: ['internal', 'external'].includes(input.scope) ? input.scope : 'internal',
      kind: ['team', 'person'].includes(input.kind) ? input.kind : 'person',
      channels: normalizeChannels(input.channels),
      createdAt: now,
      updatedAt: now,
    };
    d.contacts.contacts.push(contact);
    return contact;
  });
}

export async function updateContact(id, patch = {}) {
  return updateDomain('contacts', (d) => {
    const contact = d.contacts.contacts.find((c) => c.id === id);
    if (!contact) throw new HttpError('联系人不存在', 404, 'NOT_FOUND');
    for (const field of ['name', 'role', 'team', 'organization', 'location', 'timezone', 'notes']) {
      if (patch[field] !== undefined) {
        const value = String(patch[field] ?? '').trim();
        if (field === 'name' && !value) throw new HttpError('联系人姓名不能为空', 400);
        contact[field] = value;
      }
    }
    if (patch.tags !== undefined) contact.tags = normalizeTags(patch.tags);
    if (patch.pinned !== undefined) contact.pinned = patch.pinned === true;
    if (patch.channels !== undefined) contact.channels = normalizeChannels(patch.channels);
    if (patch.relation !== undefined && ['upstream', 'downstream', 'peer'].includes(patch.relation)) contact.relation = patch.relation;
    if (patch.scope !== undefined && ['internal', 'external'].includes(patch.scope)) contact.scope = patch.scope;
    if (patch.kind !== undefined && ['team', 'person'].includes(patch.kind)) contact.kind = patch.kind;
    contact.updatedAt = new Date().toISOString();
    return contact;
  });
}

export async function deleteContact(id) {
  return updateDomain('contacts', (d) => {
    const contact = d.contacts.contacts.find((c) => c.id === id);
    if (!contact) throw new HttpError('联系人不存在', 404, 'NOT_FOUND');
    d.contacts.contacts = d.contacts.contacts.filter((c) => c.id !== id);
    return { id };
  });
}

/** Resolve a contact's preferred channel value for quick copy. */
export function contactPreferredChannel(id) {
  const contact = getContact(id);
  const channels = contact.channels || [];
  const primary = channels.find((c) => c.primary) || channels[0];
  return { contact, channel: primary || null };
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  X,
  UsersRound,
  Users,
  UserRound,
  Mail,
  Phone,
  Link2,
  Hash,
  Video,
  MessageSquare,
  Ticket,
  SquareKanban,
  Copy,
  Check,
  ExternalLink,
  Clock,
  Star,
  LayoutGrid,
  Table2,
  Pencil,
  Trash2,
  Loader2,
  Lock,
  RefreshCw,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Building2,
  Tag,
  MailOpen,
  UserPlus,
  Sparkles,
  Pin,
} from 'lucide-react';
import { useWorkbench } from './workbench-context.jsx';
import {
  Button,
  IconButton,
  Input,
  Textarea,
  Badge,
  Switch,
  Modal,
  Drawer,
  ConfirmDialog,
  EmptyState,
  ToggleChip,
  Segmented,
  Label,
} from '@/components/ui/index.js';
import { api, formatDate } from '@/lib/api.js';
import {
  CHANNEL_TYPES,
  channelHref,
  primaryChannel,
  contactEmailString,
  localTimeFor,
} from '@/lib/contact-utils.js';
import { cn } from '@/lib/utils.js';

/* ------------------------------------------------------------------ meta --- */

const CHANNEL_META = {
  email: { label: '邮箱', icon: Mail },
  team_email: { label: '团队邮箱', icon: Users },
  symphony: { label: 'Symphony', icon: MessageSquare },
  teams: { label: 'Teams', icon: UsersRound },
  zoom: { label: 'Zoom', icon: Video },
  slack: { label: 'Slack', icon: Hash },
  servicenow: { label: 'ServiceNow', icon: Ticket },
  jira: { label: 'Jira', icon: SquareKanban },
  phone: { label: '电话', icon: Phone },
  url: { label: '链接', icon: Link2 },
};

const RELATION_META = {
  upstream: { label: '上游', tone: 'brand' },
  downstream: { label: '下游', tone: 'warning' },
  peer: { label: '同级', tone: 'neutral' },
};

const SCOPE_META = {
  internal: { label: '内部', tone: 'success' },
  external: { label: '外部', tone: 'neutral' },
};

const KIND_META = {
  team: { label: '团队', tone: 'neutral', icon: Users },
  person: { label: '个人', tone: 'neutral', icon: UserRound },
};

const TIMEZONES = [
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
  'America/Chicago',
  'Australia/Sydney',
  'UTC',
];

let channelSeq = 0;
function nextChannelKey() {
  channelSeq += 1;
  return `ch-${Date.now().toString(36)}-${channelSeq}`;
}

function channelMeta(type) {
  return CHANNEL_META[type] || { label: type || '渠道', icon: Link2 };
}

function splitTags(raw) {
  const seen = new Set();
  const out = [];
  for (const part of String(raw || '').split(/[,，]+/)) {
    const t = part.trim().replace(/^#/, '');
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t.slice(0, 40));
  }
  return out;
}

/* Deterministic avatar palette derived from the name. */
function hashName(str) {
  let h = 0;
  const s = String(str || '?');
  for (let i = 0; i < s.length; i += 1) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  return h;
}

function avatarStyle(name) {
  const hue = hashName(name) % 360;
  return {
    background: `hsl(${hue} 58% 48% / 0.16)`,
    borderColor: `hsl(${hue} 58% 48% / 0.42)`,
    color: `hsl(${hue} 64% 56%)`,
  };
}

function initialsOf(name) {
  const s = String(name || '').trim();
  if (!s) return '?';
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0][0] || '';
    const last = parts[parts.length - 1][0] || '';
    if (/[A-Za-z]/.test(first)) return `${first}${last}`.toUpperCase();
  }
  const cjk = [...s].filter((ch) => /[\u3400-\u9fff]/.test(ch));
  if (cjk.length) return cjk.slice(0, Math.min(2, cjk.length)).join('');
  return s.slice(0, 2).toUpperCase();
}

function makeEmptyChannel(type = 'email', primary = false) {
  return { key: nextChannelKey(), type, label: '', value: '', primary };
}

function makeEmptyForm() {
  return {
    name: '',
    role: '',
    team: '',
    organization: '',
    location: '',
    timezone: '',
    relation: 'peer',
    scope: 'internal',
    kind: 'person',
    tags: '',
    notes: '',
    pinned: false,
    channels: [],
  };
}

/* ----------------------------------------------------------- primitives --- */

function Avatar({ name, size = 40, className }) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex shrink-0 select-none items-center justify-center rounded-[13px] border font-semibold', className)}
      style={{
        ...avatarStyle(name),
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.32)),
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

function CheckBox({ checked, indeterminate = false, onChange, label, className }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate && !checked;
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={!!checked}
      onChange={(e) => onChange?.(e.target.checked)}
      aria-label={label}
      className={cn('h-4 w-4 shrink-0 cursor-pointer rounded border-border', className)}
      style={{ accentColor: 'var(--brand)' }}
    />
  );
}

function SearchField({ value, onChange, placeholder, ariaLabel, className }) {
  return (
    <div
      className={cn(
        'flex h-9 min-w-0 items-center gap-2 rounded-[10px] border border-border bg-card/60 px-3 transition-[border-color,box-shadow] duration-150 focus-within:border-brand/60 focus-within:ring-2 focus-within:ring-brand/15',
        className,
      )}
    >
      <Search size={14} className="shrink-0 text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="min-w-0 flex-1 bg-transparent text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground/80 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="清空搜索"
          className="rounded-md p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X size={13} />
        </button>
      ) : null}
    </div>
  );
}

function NativeSelect({ wrapperClassName, children, ...props }) {
  return (
    <div className={cn('relative min-w-0', wrapperClassName)}>
      <select
        {...props}
        className="orbit-input h-9 w-full cursor-pointer appearance-none"
        style={{ paddingRight: 28 }}
      >
        {children}
      </select>
      <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

function RelationBadge({ relation }) {
  const meta = RELATION_META[relation] || RELATION_META.peer;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

function ScopeBadge({ scope }) {
  const meta = SCOPE_META[scope] || SCOPE_META.internal;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

function KindBadge({ kind }) {
  const meta = KIND_META[kind] || KIND_META.person;
  const Icon = meta.icon;
  return (
    <Badge tone={meta.tone}>
      <Icon size={9} /> {meta.label}
    </Badge>
  );
}

/* -------------------------------------------------------------- component --- */

export default function ContactsView() {
  const { contacts, notes, folders, navigate, nav, refresh, toast, language } = useWorkbench();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [relationFilter, setRelationFilter] = useState('');
  const [scopeFilter, setScopeFilter] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [viewMode, setViewMode] = useState('cards');
  const [showLocalTime, setShowLocalTime] = useState(true);

  const [items, setItems] = useState(() => contacts || []);
  const [total, setTotal] = useState((contacts || []).length);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [now, setNow] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);

  const [detailId, setDetailId] = useState(null);

  /* create / edit form */
  const [formOpen, setFormOpen] = useState(false);
  const [formContactId, setFormContactId] = useState(null);
  const [form, setForm] = useState(() => makeEmptyForm());
  const [savingForm, setSavingForm] = useState(false);

  /* parse emails */
  const [parseOpen, setParseOpen] = useState(false);
  const [parseText, setParseText] = useState('');
  const [parseBusy, setParseBusy] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parsed, setParsed] = useState([]);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [primaryBusy, setPrimaryBusy] = useState('');

  const nameInputRef = useRef(null);

  /* ------------------------------------------------------------- helpers --- */

  const reloadList = useCallback(() => setReloadKey((k) => k + 1), []);

  const copyText = async (text, what, opts = {}) => {
    const value = String(text ?? '').trim();
    if (!value) {
      toast.message(`没有可复制的${what || '内容'}`);
      return false;
    }
    try {
      if (!navigator?.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(value);
      toast.success(opts.success || `已复制${what || ''}`);
      return true;
    } catch {
      toast.message('浏览器未授权剪贴板，请手动复制', { description: value });
      return false;
    }
  };

  /* --------------------------------------------------------- data loading --- */

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 260);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoadingList(true);
      setListError('');
      try {
        const params = new URLSearchParams();
        if (debouncedQuery) params.set('q', debouncedQuery);
        if (orgFilter) params.set('organization', orgFilter);
        if (teamFilter) params.set('team', teamFilter);
        if (pinnedOnly) params.set('pinned', '1');
        const suffix = params.toString();
        const res = await api.get(`/api/contacts${suffix ? `?${suffix}` : ''}`);
        if (cancelled) return;
        const list = Array.isArray(res?.data?.contacts) ? res.data.contacts : [];
        setItems(list);
        setTotal(Number.isFinite(Number(res?.data?.total)) ? Number(res.data.total) : list.length);
      } catch (err) {
        if (!cancelled) setListError(err?.message || '加载联系人失败');
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, orgFilter, teamFilter, pinnedOnly, reloadKey]);

  /* Local clock: refresh every 30s. */
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  /* Navigation: open a contact from the command palette. */
  useEffect(() => {
    if (nav?.contactId) setDetailId(nav.contactId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav?.contactId, nav?._nonce]);

  /* Keep selection in sync with existing contacts. */
  useEffect(() => {
    setSelectedIds((prev) => {
      if (!prev.length) return prev;
      const ids = new Set((contacts || []).map((c) => c.id));
      const next = prev.filter((id) => ids.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [contacts]);

  /* Keyboard: plain "i" toggles local-time labels (never while typing / in dialogs). */
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (e.key.toLowerCase() !== 'i') return;
      const t = e.target;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
      if (formOpen || parseOpen || deleteTarget || detailId) return;
      setShowLocalTime((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [formOpen, parseOpen, deleteTarget, detailId]);

  useEffect(() => {
    if (!showLocalTime) return undefined;
    // Keep the "now" fresh when regaining visibility.
    const onVis = () => {
      if (!document.hidden) setNow(new Date());
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [showLocalTime]);

  /* --------------------------------------------------------------- derived --- */

  const orgOptions = useMemo(() => {
    const set = new Set();
    for (const c of contacts || []) if (c.organization) set.add(c.organization);
    return [...set].sort((a, b) => String(a).localeCompare(String(b), 'zh-CN'));
  }, [contacts]);

  const teamOptions = useMemo(() => {
    const set = new Set();
    for (const c of contacts || []) {
      if (!c.team) continue;
      if (orgFilter && c.organization !== orgFilter) continue;
      set.add(c.team);
    }
    return [...set].sort((a, b) => String(a).localeCompare(String(b), 'zh-CN'));
  }, [contacts, orgFilter]);

  useEffect(() => {
    if (orgFilter && !orgOptions.includes(orgFilter)) setOrgFilter('');
  }, [orgFilter, orgOptions]);

  useEffect(() => {
    if (teamFilter && !teamOptions.includes(teamFilter)) setTeamFilter('');
  }, [teamFilter, teamOptions]);

  const visible = useMemo(() => {
    return (items || []).filter((c) => {
      if (relationFilter && c.relation !== relationFilter) return false;
      if (scopeFilter && c.scope !== scopeFilter) return false;
      return true;
    });
  }, [items, relationFilter, scopeFilter]);

  const allCount = (contacts || []).length;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedContacts = useMemo(
    () => (contacts || []).filter((c) => selectedSet.has(c.id)),
    [contacts, selectedSet],
  );

  const visibleIds = useMemo(() => visible.map((c) => c.id), [visible]);
  const selectedVisibleCount = useMemo(() => visibleIds.filter((id) => selectedSet.has(id)).length, [visibleIds, selectedSet]);
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;

  const hasFilters = Boolean(query.trim() || relationFilter || scopeFilter || orgFilter || teamFilter || pinnedOnly);

  const detailContact = detailId
    ? (items || []).find((c) => c.id === detailId) || (contacts || []).find((c) => c.id === detailId) || null
    : null;

  const toggleSelectAllVisible = (checked) => {
    setSelectedIds((prev) => {
      if (checked) return Array.from(new Set([...prev, ...visibleIds]));
      const drop = new Set(visibleIds);
      return prev.filter((id) => !drop.has(id));
    });
  };

  const clearFilters = () => {
    setQuery('');
    setRelationFilter('');
    setScopeFilter('');
    setOrgFilter('');
    setTeamFilter('');
    setPinnedOnly(false);
  };

  /* -------------------------------------------------------------- copying --- */

  const copyPreferredChannel = (contact) => {
    const pc = primaryChannel(contact);
    if (!pc?.value) {
      toast.message(`${contact.name} 还没有可复制的渠道`);
      return;
    }
    copyText(pc.value, `「${contact.name}」的首选渠道`);
  };

  const copyEmailString = (contact) => {
    const text = contactEmailString(contact);
    if (!text) {
      toast.message(`${contact.name} 还没有邮箱渠道`);
      return;
    }
    copyText(text, `「${contact.name}」的邮箱串`);
  };

  const copySelectedEmails = () => {
    const parts = selectedContacts.map((c) => contactEmailString(c)).filter(Boolean);
    if (!parts.length) {
      toast.message('所选联系人没有邮箱渠道');
      return;
    }
    copyText(parts.join('; '), '', { success: `已复制 ${parts.length} 位联系人的分号群发邮箱串` });
  };

  const copySelectedPrimary = () => {
    const values = selectedContacts.map((c) => primaryChannel(c)?.value).filter(Boolean);
    if (!values.length) {
      toast.message('所选联系人没有可复制的首选渠道');
      return;
    }
    copyText(values.join('; '), '', { success: `已复制 ${values.length} 位联系人的首选渠道（分号分隔）` });
  };

  /* ------------------------------------------------------------ mutations --- */

  const patchContact = async (contact, patch, message) => {
    if (primaryBusy) return;
    setPrimaryBusy(contact.id);
    try {
      await api.put(`/api/contacts/${contact.id}`, patch);
      await refresh();
      reloadList();
      if (message) toast.success(message);
    } catch (err) {
      toast.error(err?.message || '更新联系人失败');
    } finally {
      setPrimaryBusy('');
    }
  };

  const makePrimary = (contact, index) => {
    const channels = (contact.channels || []).map((ch, i) => ({ ...ch, primary: i === index }));
    return patchContact(contact, { channels }, '已设为首选渠道');
  };

  const openCreateModal = useCallback((prefill = {}) => {
    setFormContactId(null);
    setForm({ ...makeEmptyForm(), ...prefill });
    setFormOpen(true);
  }, []);

  const openEditContact = (contact) => {
    if (!contact) return;
    const chs = (contact.channels || []).map((ch, i) => ({
      key: ch.id || nextChannelKey(),
      id: ch.id || undefined,
      type: CHANNEL_TYPES.includes(ch.type) ? ch.type : 'email',
      label: ch.label || '',
      value: ch.value || '',
      primary: !!ch.primary,
    }));
    if (chs.length && !chs.some((c) => c.primary)) chs[0].primary = true;
    setFormContactId(contact.id);
    setForm({
      name: contact.name || '',
      role: contact.role || '',
      team: contact.team || '',
      organization: contact.organization || '',
      location: contact.location || '',
      timezone: contact.timezone || '',
      relation: contact.relation || 'peer',
      scope: contact.scope || 'internal',
      kind: contact.kind || 'person',
      tags: (contact.tags || []).join(', '),
      notes: contact.notes || '',
      pinned: !!contact.pinned,
      channels: chs,
    });
    setFormOpen(true);
  };

  /* Channel editor helpers */
  const addChannel = () => {
    setForm((f) => ({
      ...f,
      channels: [...f.channels, makeEmptyChannel('email', f.channels.length === 0)],
    }));
  };

  const updateChannel = (key, patch) => {
    setForm((f) => ({ ...f, channels: f.channels.map((ch) => (ch.key === key ? { ...ch, ...patch } : ch)) }));
  };

  const removeChannel = (key) => {
    setForm((f) => {
      const next = f.channels.filter((ch) => ch.key !== key);
      if (next.length && !next.some((ch) => ch.primary)) next[0] = { ...next[0], primary: true };
      return { ...f, channels: next };
    });
  };

  const setPrimaryChannelKey = (key) => {
    setForm((f) => ({ ...f, channels: f.channels.map((ch) => ({ ...ch, primary: ch.key === key })) }));
  };

  const saveForm = async () => {
    if (savingForm) return;
    const name = form.name.trim();
    if (!name) {
      toast.error('请填写联系人姓名');
      nameInputRef.current?.focus();
      return;
    }
    setSavingForm(true);
    try {
      const valid = form.channels.filter((ch) => String(ch.value || '').trim());
      const channels = valid.map((ch) => ({
        ...(ch.id ? { id: ch.id } : {}),
        type: CHANNEL_TYPES.includes(ch.type) ? ch.type : 'email',
        label: String(ch.label || '').trim(),
        value: String(ch.value || '').trim(),
        primary: !!ch.primary,
      }));
      let hasPrimary = false;
      for (const ch of channels) {
        if (ch.primary) {
          if (hasPrimary) ch.primary = false;
          else hasPrimary = true;
        }
      }
      if (channels.length && !hasPrimary) channels[0].primary = true;

      const payload = {
        name,
        role: form.role.trim(),
        team: form.team.trim(),
        organization: form.organization.trim(),
        location: form.location.trim(),
        timezone: form.timezone.trim(),
        relation: form.relation,
        scope: form.scope,
        kind: form.kind,
        tags: splitTags(form.tags),
        notes: form.notes.trim(),
        pinned: !!form.pinned,
        channels,
      };

      if (formContactId) {
        await api.put(`/api/contacts/${formContactId}`, payload);
      } else {
        await api.post('/api/contacts', payload);
        // Do not let the current filters hide the contact that was just created.
        if (relationFilter && relationFilter !== payload.relation) setRelationFilter('');
        if (scopeFilter && scopeFilter !== payload.scope) setScopeFilter('');
        if (orgFilter && orgFilter !== payload.organization) setOrgFilter('');
        if (teamFilter && teamFilter !== payload.team) setTeamFilter('');
        if (pinnedOnly && !payload.pinned) setPinnedOnly(false);
        if (query) setQuery('');
      }
      await refresh();
      reloadList();
      setFormOpen(false);
      toast.success(formContactId ? '联系人已更新' : '联系人已添加');
    } catch (err) {
      toast.error(err?.message || '保存联系人失败');
    } finally {
      setSavingForm(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const id = deleteTarget.id;
      await api.del(`/api/contacts/${id}`);
      await refresh();
      reloadList();
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      if (formContactId === id) setFormContactId(null);
      if (detailId === id) setDetailId(null);
      setDeleteTarget(null);
      toast.success('联系人已删除');
    } catch (err) {
      toast.error(err?.message || '删除联系人失败');
    } finally {
      setDeleting(false);
    }
  };

  /* ------------------------------------------------------------ email parse --- */

  const openParseModal = () => {
    setParseOpen(true);
    setParseError('');
    setParsed([]);
  };

  const runParse = async () => {
    if (parseBusy) return;
    if (!parseText.trim()) {
      toast.error('先粘贴收件人字符串');
      return;
    }
    setParseBusy(true);
    setParseError('');
    try {
      const res = await api.post('/api/contacts/parse-emails', { text: parseText });
      const emails = Array.isArray(res?.data?.emails) ? res.data.emails : [];
      const seen = new Set();
      const rows = [];
      for (const e of emails) {
        const email = String(e?.email || '').trim();
        if (!email) continue;
        const key = email.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({ key: `${key}-${rows.length}`, name: String(e?.name || '').trim(), email, checked: true });
      }
      setParsed(rows);
      if (!rows.length) setParseError('没有识别出有效的邮箱地址，请检查粘贴内容。');
    } catch (err) {
      setParsed([]);
      setParseError(err?.message || '解析邮箱串失败');
    } finally {
      setParseBusy(false);
    }
  };

  const pickedParse = parsed.filter((p) => p.checked);
  const allParseChecked = parsed.length > 0 && pickedParse.length === parsed.length;
  const someParseChecked = pickedParse.length > 0 && !allParseChecked;

  const toggleAllParse = (checked) => setParsed((list) => list.map((p) => ({ ...p, checked })));

  const copyParsedEmails = () => {
    if (!pickedParse.length) return;
    copyText(pickedParse.map((p) => p.email).join('; '), '', {
      success: `已复制 ${pickedParse.length} 个邮箱（分号分隔）`,
    });
  };

  const copyParsedNames = () => {
    if (!pickedParse.length) return;
    copyText(pickedParse.map((p) => p.name || p.email).join('; '), '', {
      success: `已复制 ${pickedParse.length} 个显示名（分号分隔）`,
    });
  };

  const addParsedAsContact = () => {
    if (!pickedParse.length) return;
    const channels = pickedParse.map((p, i) => ({
      key: nextChannelKey(),
      type: 'email',
      label: p.name ? `${p.name} 的邮箱` : '邮箱',
      value: p.email,
      primary: i === 0,
    }));
    const singleName = pickedParse.length === 1 ? pickedParse[0].name || '' : '';
    setParseOpen(false);
    openCreateModal({ name: singleName, channels });
  };

  /* ----------------------------------------------------------------- render --- */

  return (
    <div className="orbit-scroll h-full">
      <div className={cn('mx-auto w-full max-w-[1420px] px-4 pt-5 sm:px-6 lg:px-8 lg:pt-7', selectedIds.length > 0 ? 'pb-40' : 'pb-16')}>
        {/* Header */}
        <div className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-3">
          <div className="min-w-0 flex-1 basis-[230px]">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[11px] font-medium text-success">
                <Lock size={11} /> 绝对私密 · 永不进入数字花园
              </span>
            </div>
            <h2 className="text-balance text-[22px] font-semibold tracking-tight text-foreground sm:text-[26px]">联络矩阵</h2>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted-foreground">
              上下游协作的私密通讯录：10 种渠道一键拉起或复制，支持 Outlook 邮箱串批量解析与分号群发。
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="搜索姓名、组织、团队、渠道…"
              ariaLabel="搜索联系人"
              className="min-w-0 flex-1 basis-[170px] sm:w-[240px] sm:flex-none"
            />
            <Segmented
              value={viewMode}
              onChange={setViewMode}
              ariaLabel="切换联系人视图"
              options={[
                { value: 'cards', label: '卡片', icon: <LayoutGrid size={13} /> },
                { value: 'table', label: '表格', icon: <Table2 size={13} /> },
              ]}
            />
            <Button variant="outline" size="md" onClick={openParseModal}>
              <MailOpen size={14} /> 邮箱串解析
            </Button>
            <Button variant="primary" size="md" onClick={() => openCreateModal()}>
              <Plus size={15} strokeWidth={2.3} /> 新建联系人
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/50 px-3 py-1 text-[11px] text-muted-foreground">
            <UsersRound size={12} className="text-brand" />
            <span className="font-medium text-foreground/85">
              {visible.length} 位{hasFilters ? '匹配' : '联系人'}
            </span>
            {hasFilters ? <span className="opacity-70">/ 共 {allCount} 位</span> : null}
            {selectedIds.length > 0 ? (
              <>
                <span className="h-3 w-px bg-border" />
                <span className="font-medium text-brand">已选 {selectedIds.length}</span>
              </>
            ) : null}
          </span>
          {visibleIds.length > 0 ? (
            <label className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border border-border/70 bg-card/50 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground">
              <CheckBox
                checked={allVisibleSelected}
                indeterminate={selectedVisibleCount > 0 && !allVisibleSelected}
                onChange={toggleSelectAllVisible}
                label="选择当前筛选出的全部联系人"
              />
              选择全部
            </label>
          ) : null}
          {loadingList && items.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 size={12} className="animate-spin-slow" /> 正在刷新…
            </span>
          ) : null}
        </div>

        {/* Filters */}
        <div className="orbit-panel mb-4 flex flex-col gap-2.5 p-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
              关系
            </span>
            <ToggleChip active={!relationFilter} onClick={() => setRelationFilter('')}>
              全部
            </ToggleChip>
            {Object.keys(RELATION_META).map((key) => (
              <ToggleChip key={key} active={relationFilter === key} onClick={() => setRelationFilter(relationFilter === key ? '' : key)}>
                {RELATION_META[key].label}
              </ToggleChip>
            ))}
            <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" />
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
              范围
            </span>
            <ToggleChip active={!scopeFilter} onClick={() => setScopeFilter('')}>
              全部
            </ToggleChip>
            {Object.keys(SCOPE_META).map((key) => (
              <ToggleChip key={key} active={scopeFilter === key} onClick={() => setScopeFilter(scopeFilter === key ? '' : key)}>
                {SCOPE_META[key].label}
              </ToggleChip>
            ))}
            <span className="mx-0.5 hidden h-4 w-px bg-border sm:block" />
            <ToggleChip active={pinnedOnly} onClick={() => setPinnedOnly((v) => !v)}>
              <Pin size={11} /> 仅置顶
            </ToggleChip>
            <span title="按 i 键切换（输入框内不生效）">
              <ToggleChip active={showLocalTime} onClick={() => setShowLocalTime((v) => !v)}>
                <Clock size={11} /> 当地时间
              </ToggleChip>
            </span>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X size={11} /> 清除筛选
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect
              wrapperClassName="min-w-0 flex-1 basis-[140px] max-w-[220px]"
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              aria-label="按组织筛选"
            >
              <option value="">全部组织</option>
              {orgOptions.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              wrapperClassName="min-w-0 flex-1 basis-[140px] max-w-[220px]"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              aria-label="按团队筛选"
            >
              <option value="">全部团队</option>
              {teamOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </NativeSelect>
            <span className="text-[10.5px] text-muted-foreground">
              首选渠道可在卡片、表格或详情中一键复制
            </span>
          </div>
        </div>

        {/* Content */}
        {listError ? (
          <div className="orbit-panel flex flex-col items-center gap-3 px-5 py-12 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10 text-destructive">
              <AlertTriangle size={18} />
            </span>
            <div>
              <div className="text-[13.5px] font-semibold text-foreground">联系人加载失败</div>
              <p className="mx-auto mt-1 max-w-md break-words text-xs leading-relaxed text-muted-foreground">{listError}</p>
            </div>
            <Button variant="outline" size="sm" onClick={reloadList}>
              <RefreshCw size={13} /> 重试
            </Button>
          </div>
        ) : loadingList && items.length === 0 ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 2xl:grid-cols-3" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="orbit-skeleton h-[188px] w-full rounded-[18px]" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="orbit-panel">
            <EmptyState
              icon={<UsersRound size={18} />}
              title={hasFilters ? '没有匹配的联系人' : '还没有联系人'}
              description={
                hasFilters
                  ? '换个关键词或筛选条件试试，所有联系人始终只保存在本机。'
                  : '把常用上下游联系人收进来：记录渠道、时区与备注，需要时一键复制首选渠道或整串邮箱。'
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    <X size={13} /> 清除筛选
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => openCreateModal()}>
                    <Plus size={13} /> 新建第一位联系人
                  </Button>
                )
              }
            />
          </div>
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
            {visible.map((c) => {
              const local = showLocalTime && now && c.timezone ? localTimeFor(c.timezone, now) : null;
              const pc = primaryChannel(c);
              const emails = contactEmailString(c);
              const selected = selectedSet.has(c.id);
              const rel = RELATION_META[c.relation] || RELATION_META.peer;
              return (
                <article
                  key={c.id}
                  className={cn(
                    'orbit-panel relative flex min-w-0 flex-col p-3.5 transition-[border-color,box-shadow] duration-200 hover:shadow-lg',
                    selected ? 'border-brand/40 ring-1 ring-brand/25' : '',
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <CheckBox
                      checked={selected}
                      onChange={() =>
                        setSelectedIds((prev) => (prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]))
                      }
                      label={`选择 ${c.name}`}
                      className="mt-1"
                    />
                    <button
                      type="button"
                      onClick={() => setDetailId(c.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px] text-left"
                      aria-label={`查看 ${c.name} 的详情`}
                      title="查看详情"
                    >
                      <Avatar name={c.name} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-foreground">{c.name}</span>
                          {c.pinned ? <Pin size={11} className="shrink-0 text-brand" aria-label="已置顶" /> : null}
                        </span>
                        <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                          {c.role || '未填写角色'}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
                          <Building2 size={11} className="shrink-0" />
                          <span className="truncate">
                            {c.organization || '未填写组织'}
                            {c.team ? ` · ${c.team}` : ''}
                          </span>
                        </span>
                      </span>
                    </button>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {c.pinned ? (
                        <Badge tone="brand" className="gap-0.5">
                          <Pin size={9} /> 置顶
                        </Badge>
                      ) : null}
                      <IconButton
                        size="icon-sm"
                        onClick={() => setDetailId(c.id)}
                        title="查看详情"
                        aria-label={`查看 ${c.name} 的详情`}
                        className="hidden sm:inline-flex"
                      >
                        <ChevronRight size={15} />
                      </IconButton>
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <Badge tone={rel.tone}>{rel.label}</Badge>
                    <ScopeBadge scope={c.scope} />
                    <KindBadge kind={c.kind} />
                    {local ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/50 px-2 py-[2px] text-[10.5px] text-muted-foreground"
                        title={`时区：${c.timezone}`}
                      >
                        <Clock size={10} /> 对方 {local.time}
                        {local.offset ? ` · ${local.offset}` : ''}
                      </span>
                    ) : null}
                  </div>

                  {(c.tags || []).length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(c.tags || []).map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/40 px-2 py-[2px] text-[10.5px] text-muted-foreground"
                        >
                          <Tag size={9} /> {t}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {(c.channels || []).length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {(c.channels || []).map((ch) => {
                        const meta = channelMeta(ch.type);
                        const Icon = meta.icon;
                        const isPrimary = ch === pc;
                        return (
                          <button
                            key={ch.id || `${ch.type}-${ch.value}`}
                            type="button"
                            onClick={() => copyText(ch.value, `「${c.name}」的${meta.label}`)}
                            title={`点击复制 ${meta.label}：${ch.value}`}
                            aria-label={`复制「${c.name}」的${meta.label}：${ch.value}`}
                            className={cn(
                              'group inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] transition-colors',
                              isPrimary
                                ? 'border-brand/35 bg-brand/12 text-foreground'
                                : 'border-border bg-card/50 text-muted-foreground hover:border-foreground/20 hover:text-foreground',
                            )}
                          >
                            <Icon size={11} className={cn('shrink-0', isPrimary ? 'text-brand' : '')} />
                            <span className="max-w-[150px] truncate">{ch.value}</span>
                            {isPrimary ? (
                              <Star size={9} className="shrink-0 fill-current text-brand" aria-hidden="true" />
                            ) : (
                              <Copy size={10} className="shrink-0 opacity-0 transition-opacity group-hover:opacity-70" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-2.5 rounded-[10px] border border-dashed border-border px-2.5 py-1.5 text-[11px] text-muted-foreground">
                      还没有添加渠道
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-border/60 pt-2">
                    {emails ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => copyEmailString(c)}
                        title="复制该联系人的全部邮箱（分号分隔）"
                      >
                        <Mail size={12} /> 复制邮箱串
                      </Button>
                    ) : null}
                    <Button variant="ghost" size="xs" onClick={() => copyPreferredChannel(c)} title="复制首选渠道的值">
                      <Star size={12} /> 复制首选渠道
                    </Button>
                    <span className="ml-auto flex shrink-0 items-center gap-0.5">
                      <IconButton
                        size="icon-sm"
                        onClick={() => openEditContact(c)}
                        title="编辑"
                        aria-label={`编辑 ${c.name}`}
                      >
                        <Pencil size={13} />
                      </IconButton>
                      <IconButton
                        size="icon-sm"
                        onClick={() => setDeleteTarget(c)}
                        title="删除"
                        aria-label={`删除 ${c.name}`}
                        className="hover:bg-destructive/12 hover:text-destructive"
                      >
                        <Trash2 size={13} />
                      </IconButton>
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="orbit-panel overflow-hidden">
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-border/70 text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">
                    <th scope="col" className="w-9 px-3 py-2.5">
                      <CheckBox
                        checked={allVisibleSelected}
                        indeterminate={selectedVisibleCount > 0 && !allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        label="选择当前列表中的全部联系人"
                      />
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-medium">姓名</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">角色</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">团队</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">组织</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">关系</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">时区 / 当地时间</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">首选渠道</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((c) => {
                    const selected = selectedSet.has(c.id);
                    const local = showLocalTime && now && c.timezone ? localTimeFor(c.timezone, now) : null;
                    const pc = primaryChannel(c);
                    const pcMeta = pc ? channelMeta(pc.type) : null;
                    const PcIcon = pcMeta?.icon || Link2;
                    const rel = RELATION_META[c.relation] || RELATION_META.peer;
                    return (
                      <tr
                        key={c.id}
                        className={cn(
                          'border-b border-border/50 transition-colors last:border-b-0 hover:bg-muted/35',
                          selected ? 'bg-brand/[0.05]' : '',
                        )}
                      >
                        <td className="px-3 py-2.5 align-middle">
                          <CheckBox
                            checked={selected}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                              )
                            }
                            label={`选择 ${c.name}`}
                          />
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <button
                            type="button"
                            onClick={() => setDetailId(c.id)}
                            className="flex min-w-0 items-center gap-2 text-left"
                            aria-label={`查看 ${c.name} 的详情`}
                          >
                            <Avatar name={c.name} size={28} className="rounded-[9px]" />
                            <span className="min-w-0">
                              <span className="flex items-center gap-1 text-[12.5px] font-medium text-foreground">
                                <span className="max-w-[150px] truncate">{c.name}</span>
                                {c.pinned ? <Pin size={10} className="shrink-0 text-brand" /> : null}
                              </span>
                              <span className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                                <span>{rel.label}</span>
                                <span>·</span>
                                <span>{SCOPE_META[c.scope]?.label || '内部'}</span>
                                <span>·</span>
                                <span>{KIND_META[c.kind]?.label || '个人'}</span>
                              </span>
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <span className="block max-w-[150px] truncate text-muted-foreground" title={c.role || ''}>
                            {c.role || '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <span className="block max-w-[130px] truncate text-muted-foreground" title={c.team || ''}>
                            {c.team || '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <span className="block max-w-[160px] truncate text-muted-foreground" title={c.organization || ''}>
                            {c.organization || '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <Badge tone={rel.tone}>{rel.label}</Badge>
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <div className="text-[11.5px] text-foreground/85">
                            {showLocalTime && local ? (
                              <span className="inline-flex items-center gap-1">
                                <Clock size={11} className="text-muted-foreground" /> {local.time}
                                {local.offset ? <span className="text-muted-foreground">· {local.offset}</span> : null}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">{c.timezone || '—'}</span>
                            )}
                          </div>
                          {c.timezone ? (
                            <div className="mt-0.5 max-w-[150px] truncate text-[10px] text-muted-foreground" title={c.timezone}>
                              {c.timezone}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          {pc?.value ? (
                            <button
                              type="button"
                              onClick={() => copyPreferredChannel(c)}
                              title={`点击复制首选渠道（${pcMeta?.label || pc.type}）：${pc.value}`}
                              aria-label={`复制 ${c.name} 的首选渠道：${pc.value}`}
                              className="group inline-flex max-w-[200px] items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2 py-1 text-[11px] text-foreground transition-colors hover:border-brand/50 hover:bg-brand/15"
                            >
                              <PcIcon size={11} className="shrink-0 text-brand" />
                              <span className="truncate">{pc.value}</span>
                              <Copy size={10} className="shrink-0 text-brand/70 transition-opacity group-hover:opacity-100" />
                            </button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <div className="flex items-center justify-end gap-0.5">
                            <IconButton
                              size="icon-sm"
                              onClick={() => openEditContact(c)}
                              title="编辑"
                              aria-label={`编辑 ${c.name}`}
                            >
                              <Pencil size={13} />
                            </IconButton>
                            <IconButton
                              size="icon-sm"
                              onClick={() => setDeleteTarget(c)}
                              title="删除"
                              aria-label={`删除 ${c.name}`}
                              className="hover:bg-destructive/12 hover:text-destructive"
                            >
                              <Trash2 size={13} />
                            </IconButton>
                            <IconButton
                              size="icon-sm"
                              onClick={() => setDetailId(c.id)}
                              title="查看详情"
                              aria-label={`查看 ${c.name} 的详情`}
                            >
                              <ChevronRight size={14} />
                            </IconButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Floating selection bar */}
      {selectedIds.length > 0 ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-3">
          <div
            role="region"
            aria-label="批量复制操作"
            className="pointer-events-auto flex max-w-[calc(100vw-24px)] flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-border bg-[var(--surface-elevated)] px-3 py-2 shadow-[0_24px_60px_-20px_var(--shadow-color)]"
          >
            <span className="inline-flex items-center gap-1.5 px-1 text-[12px] font-semibold text-foreground">
              <Check size={13} className="text-brand" /> 已选 {selectedIds.length}
            </span>
            <Button variant="primary" size="xs" onClick={copySelectedEmails} title="把所有已选联系人的邮箱用分号拼接">
              <Mail size={12} /> 复制分号群发邮箱串
            </Button>
            <Button variant="outline" size="xs" onClick={copySelectedPrimary} title="把所有已选联系人的首选渠道值用分号拼接">
              <Star size={12} /> 复制首选渠道
            </Button>
            <IconButton size="icon-sm" onClick={() => setSelectedIds([])} title="清空选择" aria-label="清空选择">
              <X size={14} />
            </IconButton>
          </div>
        </div>
      ) : null}

      {/* Detail drawer */}
      <Drawer
        open={!!detailContact}
        onClose={() => setDetailId(null)}
        title={detailContact?.name || '联系人详情'}
        description={
          detailContact
            ? [detailContact.role, detailContact.organization, detailContact.team].filter(Boolean).join(' · ') || '联系人详情'
            : ''
        }
        width={540}
        footer={
          detailContact ? (
            <>
              <Button variant="destructive" size="sm" onClick={() => setDeleteTarget(detailContact)}>
                <Trash2 size={13} /> 删除
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const target = detailContact;
                  setDetailId(null);
                  openEditContact(target);
                }}
              >
                <Pencil size={13} /> 编辑
              </Button>
            </>
          ) : null
        }
      >
        {detailContact ? (
          <div className="space-y-4">
            {/* Identity */}
            <div className="flex flex-wrap items-start gap-3 rounded-[16px] border border-border/70 bg-card/40 p-3.5">
              <Avatar name={detailContact.name} size={48} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="break-words text-[16px] font-semibold tracking-tight text-foreground">{detailContact.name}</h3>
                  {detailContact.pinned ? (
                    <Badge tone="brand" className="gap-0.5">
                      <Pin size={9} /> 置顶
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-1 text-[12px] text-muted-foreground">{detailContact.role || '未填写角色'}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <Building2 size={11} className="shrink-0" />
                    <span className="break-words">{detailContact.organization || '未填写组织'}</span>
                  </span>
                  {detailContact.team ? <span>· {detailContact.team}</span> : null}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <RelationBadge relation={detailContact.relation} />
              <ScopeBadge scope={detailContact.scope} />
              <KindBadge kind={detailContact.kind} />
            </div>

            <div className="flex items-start gap-2 rounded-[12px] border border-success/20 bg-success/[0.06] px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
              <Lock size={13} className="mt-0.5 shrink-0 text-success" />
              <span>
                绝对私密：联系人只保存在本机，永远不会出现在数字花园、公开分享或导出给第三方的展示数据中。
              </span>
            </div>

            {/* Time */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[12px] border border-border/70 bg-card/40 px-3 py-2.5 text-[11.5px]">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Clock size={13} /> 当地时间
              </span>
              {detailContact.timezone ? (
                (() => {
                  const lt = now ? localTimeFor(detailContact.timezone, now) : null;
                  return lt ? (
                    <span className="font-medium text-foreground">
                      对方 {lt.time}
                      {lt.offset ? ` · ${lt.offset}` : ''}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">时区无法识别</span>
                  );
                })()
              ) : (
                <span className="text-muted-foreground">未设置时区</span>
              )}
              {detailContact.timezone ? (
                <span className="rounded-full border border-border/70 bg-card/60 px-2 py-[2px] text-[10.5px] text-muted-foreground">
                  {detailContact.timezone}
                </span>
              ) : null}
            </div>

            {/* Channels */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-[12px] font-semibold tracking-tight text-foreground">
                  通信渠道 <span className="font-normal text-muted-foreground">（{(detailContact.channels || []).length}）</span>
                </h4>
                <span className="text-[10.5px] text-muted-foreground">点击值即可复制</span>
              </div>
              {(detailContact.channels || []).length === 0 ? (
                <div className="rounded-[12px] border border-dashed border-border px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                  还没有渠道。编辑联系人即可添加邮箱、Teams、电话等。
                </div>
              ) : (
                <div className="space-y-2">
                  {(detailContact.channels || []).map((ch, idx) => {
                    const meta = channelMeta(ch.type);
                    const Icon = meta.icon;
                    const href = channelHref(ch);
                    const isPrimary = ch === primaryChannel(detailContact);
                    const busy = primaryBusy === detailContact.id;
                    return (
                      <div
                        key={ch.id || `${ch.type}-${ch.value}-${idx}`}
                        className={cn(
                          'rounded-[12px] border p-2.5',
                          isPrimary ? 'border-brand/30 bg-brand/[0.06]' : 'border-border/70 bg-card/40',
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border bg-card',
                              isPrimary ? 'border-brand/30 text-brand' : 'border-border text-muted-foreground',
                            )}
                          >
                            <Icon size={13} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted-foreground">
                              <span className="font-medium uppercase tracking-[0.06em]">{meta.label}</span>
                              {ch.label ? <span>· {ch.label}</span> : null}
                              {isPrimary ? (
                                <Badge tone="brand" className="gap-0.5">
                                  <Star size={9} /> 首选
                                </Badge>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(ch.value, `「${detailContact.name}」的${meta.label}`)}
                              title={`点击复制：${ch.value}`}
                              className="mt-1 block w-full break-all text-left text-[12.5px] leading-relaxed text-foreground transition-colors hover:text-brand"
                            >
                              {ch.value}
                            </button>
                          </div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1">
                          {href ? (
                            <a
                              href={href}
                              target={href.startsWith('http') ? '_blank' : undefined}
                              rel={href.startsWith('http') ? 'noreferrer' : undefined}
                              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              title={`直接打开：${href}`}
                            >
                              <ExternalLink size={12} /> 打开
                            </a>
                          ) : null}
                          <Button variant="ghost" size="xs" onClick={() => copyText(ch.value, `「${detailContact.name}」的${meta.label}`)}>
                            <Copy size={12} /> 复制
                          </Button>
                          {!isPrimary ? (
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => makePrimary(detailContact, idx)}
                              disabled={busy}
                              title="把该渠道设为这个联系人的首选渠道"
                            >
                              {busy ? <Loader2 size={12} className="animate-spin-slow" /> : <Star size={12} />} 设为首选
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Email string */}
            {contactEmailString(detailContact) ? (
              <div className="rounded-[12px] border border-border/70 bg-card/40 p-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h4 className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
                    <Mail size={12} className="text-brand" /> 邮箱串（分号分隔）
                  </h4>
                  <Button variant="outline" size="xs" onClick={() => copyEmailString(detailContact)}>
                    <Copy size={12} /> 复制邮箱串
                  </Button>
                </div>
                <p className="break-all rounded-lg border border-border/60 bg-background/40 px-2.5 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
                  {contactEmailString(detailContact)}
                </p>
              </div>
            ) : null}

            {/* Notes */}
            <div>
              <h4 className="mb-1.5 text-[11.5px] font-semibold text-foreground">备注</h4>
              {detailContact.notes ? (
                <p className="whitespace-pre-wrap break-words rounded-[12px] border border-border/70 bg-card/40 px-3 py-2.5 text-[12px] leading-relaxed text-foreground/85">
                  {detailContact.notes}
                </p>
              ) : (
                <p className="rounded-[12px] border border-dashed border-border px-3 py-2.5 text-[11.5px] text-muted-foreground">
                  暂无备注
                </p>
              )}
            </div>

            {/* Tags */}
            {(detailContact.tags || []).length > 0 ? (
              <div>
                <h4 className="mb-1.5 text-[11.5px] font-semibold text-foreground">标签</h4>
                <div className="flex flex-wrap gap-1.5">
                  {(detailContact.tags || []).map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/50 px-2 py-0.5 text-[11px] text-muted-foreground"
                    >
                      <Tag size={10} /> {t}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Location & metadata */}
            <div className="space-y-1 border-t border-border/60 pt-3 text-[10.5px] text-muted-foreground">
              {detailContact.location ? <div>所在地：{detailContact.location}</div> : null}
              <div>创建于 {formatDate(detailContact.createdAt, true) || '—'}</div>
              <div>最近更新 {formatDate(detailContact.updatedAt, true) || '—'}</div>
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* Create / Edit modal */}
      <Modal
        open={formOpen}
        onClose={savingForm ? undefined : () => setFormOpen(false)}
        title={formContactId ? '编辑联系人' : '新建联系人'}
        description={formContactId ? '更新资料、渠道与首选方式。' : '所有字段只保存在本机，联系人永远不会进入数字花园。'}
        size="lg"
        headerIcon={formContactId ? <Pencil size={16} /> : <UserPlus size={16} />}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={savingForm}>
              取消
            </Button>
            <Button variant="primary" onClick={saveForm} disabled={savingForm || !form.name.trim()}>
              {savingForm ? <Loader2 size={14} className="animate-spin-slow" /> : <Check size={14} />}
              {formContactId ? '保存修改' : '添加联系人'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="contact-name" hint="必填">
                姓名 / 团队名
              </Label>
              <Input
                id="contact-name"
                ref={nameInputRef}
                data-autofocus
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="例如：张三 / 核心交易团队"
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="contact-role">角色</Label>
              <Input
                id="contact-role"
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                placeholder="例如：技术负责人"
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="contact-team">团队</Label>
              <Input
                id="contact-team"
                value={form.team}
                onChange={(e) => setForm((f) => ({ ...f, team: e.target.value }))}
                placeholder="例如：清算平台组"
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="contact-org">组织</Label>
              <Input
                id="contact-org"
                value={form.organization}
                onChange={(e) => setForm((f) => ({ ...f, organization: e.target.value }))}
                placeholder="例如：集团科技部"
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="contact-location">所在地</Label>
              <Input
                id="contact-location"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                placeholder="例如：上海 / 伦敦"
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="contact-timezone" hint="IANA 时区">
                时区
              </Label>
              <Input
                id="contact-timezone"
                list="contact-timezone-options"
                value={form.timezone}
                onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
                placeholder="Asia/Shanghai"
                autoComplete="off"
              />
              <datalist id="contact-timezone-options">
                {TIMEZONES.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </div>
            <div>
              <Label htmlFor="contact-relation">关系</Label>
              <NativeSelect
                id="contact-relation"
                value={form.relation}
                onChange={(e) => setForm((f) => ({ ...f, relation: e.target.value }))}
              >
                {Object.keys(RELATION_META).map((key) => (
                  <option key={key} value={key}>
                    {RELATION_META[key].label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="contact-scope">范围</Label>
              <NativeSelect
                id="contact-scope"
                value={form.scope}
                onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value }))}
              >
                {Object.keys(SCOPE_META).map((key) => (
                  <option key={key} value={key}>
                    {SCOPE_META[key].label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="contact-kind">类型</Label>
              <NativeSelect
                id="contact-kind"
                value={form.kind}
                onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
              >
                {Object.keys(KIND_META).map((key) => (
                  <option key={key} value={key}>
                    {KIND_META[key].label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="contact-tags" hint="逗号分隔">
                标签
              </Label>
              <Input
                id="contact-tags"
                value={form.tags}
                onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
                placeholder="例如：核心, 清算"
                autoComplete="off"
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/70 bg-card/50 px-3 py-2.5 sm:col-span-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-foreground">
                  <Pin size={12} /> 置顶联系人
                </div>
                <div className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">置顶的联系人会排在最前面。</div>
              </div>
              <Switch
                checked={form.pinned}
                onChange={(v) => setForm((f) => ({ ...f, pinned: v }))}
                label="置顶联系人"
                size="sm"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="contact-notes">备注</Label>
              <Textarea
                id="contact-notes"
                rows={3}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="协作背景、汇报线、沟通偏好…"
              />
            </div>
          </div>

          {/* Channels editor */}
          <div className="rounded-[14px] border border-border/70 bg-card/30 p-3">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-[12px] font-semibold tracking-tight text-foreground">通信渠道</h4>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                  支持 10 种渠道；标记「首选」的渠道会高亮显示，并用于一键复制。
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={addChannel} type="button">
                <Plus size={13} /> 添加渠道
              </Button>
            </div>

            {form.channels.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-border px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                还没有渠道。添加邮箱、Teams、电话等，后续可一键复制或直接拉起客户端。
              </div>
            ) : (
              <div className="space-y-2">
                {form.channels.map((ch) => {
                  const meta = channelMeta(ch.type);
                  const Icon = meta.icon;
                  const chTypeLabel = meta.label;
                  return (
                    <div key={ch.key} className="rounded-[12px] border border-border/70 bg-card/50 p-2.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground">
                          <Icon size={13} />
                        </span>
                        <NativeSelect
                          wrapperClassName="min-w-0 flex-1"
                          value={ch.type}
                          onChange={(e) => updateChannel(ch.key, { type: e.target.value })}
                          aria-label="渠道类型"
                        >
                          {CHANNEL_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {CHANNEL_META[type]?.label || type}
                            </option>
                          ))}
                        </NativeSelect>
                        <IconButton
                          size="icon-sm"
                          onClick={() => removeChannel(ch.key)}
                          title="移除渠道"
                          aria-label={`移除${chTypeLabel}渠道`}
                          type="button"
                        >
                          <Trash2 size={14} />
                        </IconButton>
                      </div>
                      <Input
                        className="mt-2 h-9"
                        value={ch.label}
                        onChange={(e) => updateChannel(ch.key, { label: e.target.value })}
                        placeholder="标签（可选，如 工作邮箱 / 值班手机）"
                        aria-label={`${chTypeLabel}标签`}
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Input
                          className="h-9 min-w-0 flex-1 basis-[130px]"
                          value={ch.value}
                          onChange={(e) => updateChannel(ch.key, { value: e.target.value })}
                          placeholder={
                            ch.type === 'email'
                              ? 'name@corp.com'
                              : ch.type === 'phone'
                                ? '+86 138 0000 0000'
                                : ch.type === 'url' || ch.type === 'teams' || ch.type === 'zoom'
                                  ? 'https://… 或渠道标识'
                                  : '渠道值 / 群组 ID / 链接'
                          }
                          aria-label={`${chTypeLabel}的值`}
                        />
                        <label className="inline-flex shrink-0 cursor-pointer select-none items-center gap-1.5 text-[11.5px] text-muted-foreground">
                          <input
                            type="radio"
                            name="contact-primary-channel"
                            checked={!!ch.primary}
                            onChange={() => setPrimaryChannelKey(ch.key)}
                            aria-label={`将${chTypeLabel}设为首选渠道`}
                            className="h-3.5 w-3.5 cursor-pointer"
                            style={{ accentColor: 'var(--brand)' }}
                          />
                          首选
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Parse emails modal */}
      <Modal
        open={parseOpen}
        onClose={parseBusy ? undefined : () => setParseOpen(false)}
        title="邮箱串解析"
        description="粘贴 Outlook 收件人字符串，拆出邮箱与显示名，批量复制或直接建成联系人。"
        size="md"
        headerIcon={<MailOpen size={16} />}
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="parse-emails-text" hint="用 ; 或 , 分隔">
              Outlook 收件人字符串
            </Label>
            <Textarea
              id="parse-emails-text"
              data-autofocus
              rows={5}
              value={parseText}
              onChange={(e) => setParseText(e.target.value)}
              placeholder={'张三 <zhang@corp.com>; li@corp.com\n王五 <wangwu@corp.com>, zhao@corp.com'}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  runParse();
                }
              }}
            />
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setParseText('张三 <zhang.san@corp.com>; li.si@corp.com; 王五 <wang.wu@corp.com>');
                  setParsed([]);
                  setParseError('');
                }}
                className="text-[10.5px] font-medium text-brand underline-offset-2 hover:underline"
              >
                填入示例
              </button>
              <span className="text-[10.5px] text-muted-foreground">支持 `姓名 &lt;邮箱&gt;` 与纯邮箱</span>
              {parseText ? (
                <button
                  type="button"
                  onClick={() => {
                    setParseText('');
                    setParsed([]);
                    setParseError('');
                  }}
                  className="ml-auto inline-flex items-center gap-1 text-[10.5px] text-muted-foreground hover:text-foreground"
                >
                  <X size={11} /> 清空
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={runParse} disabled={parseBusy || !parseText.trim()}>
              {parseBusy ? <Loader2 size={13} className="animate-spin-slow" /> : <Sparkles size={13} />} 解析
            </Button>
            {parsed.length > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                识别到 {parsed.length} 个邮箱 · 已选 {pickedParse.length} 个
              </span>
            ) : null}
          </div>

          {parseError ? (
            <p className="rounded-[10px] border border-destructive/25 bg-destructive/10 px-2.5 py-2 text-[11.5px] leading-relaxed text-destructive">
              {parseError}
            </p>
          ) : null}

          {parsed.length > 0 ? (
            <>
              <div className="overflow-hidden rounded-[12px] border border-border">
                <div className="flex items-center justify-between gap-2 border-b border-border bg-card/50 px-3 py-2">
                  <label className="inline-flex cursor-pointer select-none items-center gap-2 text-[11.5px] font-medium text-muted-foreground">
                    <CheckBox checked={allParseChecked} indeterminate={someParseChecked} onChange={toggleAllParse} label="全选解析结果" />
                    全选
                  </label>
                  <span className="text-[10.5px] text-muted-foreground">
                    已选 {pickedParse.length} / {parsed.length}
                  </span>
                </div>
                <div className="orbit-scroll max-h-[240px] divide-y divide-border/60">
                  {parsed.map((p) => (
                    <label key={p.key} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 transition-colors hover:bg-muted/40">
                      <CheckBox
                        checked={p.checked}
                        onChange={(v) => setParsed((list) => list.map((x) => (x.key === p.key ? { ...x, checked: v } : x)))}
                        label={`选择 ${p.email}`}
                      />
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground">
                        <Mail size={12} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] text-foreground">{p.name || '（无显示名）'}</span>
                        <span className="block break-all text-[11px] text-muted-foreground">{p.email}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={copyParsedEmails} disabled={!pickedParse.length}>
                  <Mail size={13} /> 复制邮箱串
                </Button>
                <Button variant="outline" size="sm" onClick={copyParsedNames} disabled={!pickedParse.length}>
                  <Copy size={13} /> 复制显示名
                </Button>
                <Button variant="primary" size="sm" onClick={addParsedAsContact} disabled={!pickedParse.length}>
                  <UserPlus size={13} /> 加入新联系人
                </Button>
              </div>
            </>
          ) : null}

          <p className="text-[10.5px] leading-relaxed text-muted-foreground">
            解析只在本机进行，不会写入任何联系人，除非你点击「加入新联系人」。
          </p>
        </div>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={confirmDelete}
        title="删除这个联系人？"
        description={
          deleteTarget
            ? `「${deleteTarget.name}」及其 ${(deleteTarget.channels || []).length} 个渠道、备注与标签将被永久删除，无法恢复。`
            : ''
        }
        confirmLabel="删除"
        danger
        busy={deleting}
      />
    </div>
  );
}

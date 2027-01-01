/**
 * Orbit — shared TypeScript domain contracts (SSOT).
 * Runtime storage stays plain ESM JavaScript; these types describe the JSON
 * payloads exchanged between the API routes and the React views.
 */

export type ThemeId =
  | 'linear-dark'
  | 'linear-midnight'
  | 'linear-graphite'
  | 'raycast-dark'
  | 'tokyo-night'
  | 'nord-frost'
  | 'catppuccin-mocha'
  | 'rose-pine'
  | 'emerald-noir'
  | 'warm-dark'
  | 'obsidian-oled'
  | 'linear-light'
  | 'daylight'
  | 'warm-paper'
  | 'matcha-sage'
  | 'rose-dawn';

export type AccentId = 'theme' | 'indigo' | 'sky' | 'emerald' | 'violet' | 'rose' | 'amber' | 'teal';
export type FontStyleId = 'sans' | 'serif' | 'mono';
export type LanguageId = 'zh-CN' | 'en-US';

export type NoteFolderId = string;

export interface NoteFolder {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  indexNoteId: string | null;
  order: number;
  createdAt: string;
}

export interface Note {
  id: string;
  folderId: string | null;
  previousFolderId: string | null;
  trashedAt: string | null;
  title: string;
  bundleDir: string;
  excerpt: string;
  tags: string[];
  keywords: string[];
  series: string;
  seriesOrder: number | null;
  pinned: boolean;
  isPublic: boolean;
  folderIndex: boolean;
  linkedBookmarkIds: string[];
  linkedTaskIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface NoteDetail {
  note: Note;
  content: string;
  mtimeMs: number;
  missing?: boolean;
}

export interface NoteHistorySnapshot {
  name: string;
  size: number;
  createdAt: string;
}

export interface BookmarkGroup {
  id: string;
  name: string;
  parentId: string | null;
  icon: string;
  order: number;
  createdAt: string;
}

export interface Bookmark {
  id: string;
  groupId: string | null;
  title: string;
  url: string;
  description: string;
  tags: string[];
  pinned: boolean;
  favicon: string;
  linkedNoteIds: string[];
  linkedTaskIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TaskList {
  id: string;
  name: string;
  color: string;
  icon: string;
  order: number;
  createdAt: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'weekdays';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: string;
  listId: string | null;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  recurrence: TaskRecurrence;
  tags: string[];
  subtasks: Subtask[];
  linkedNoteIds: string[];
  linkedBookmarkIds: string[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StickyColor = 'amber' | 'sky' | 'emerald' | 'rose' | 'violet' | 'slate';

export interface Sticky {
  id: string;
  content: string;
  color: StickyColor;
  tags: string[];
  pinned: boolean;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export type ChannelType =
  | 'email'
  | 'team_email'
  | 'symphony'
  | 'teams'
  | 'zoom'
  | 'slack'
  | 'servicenow'
  | 'jira'
  | 'phone'
  | 'url';

export interface ContactChannel {
  id: string;
  type: ChannelType;
  label: string;
  value: string;
  primary: boolean;
}

export interface Contact {
  id: string;
  name: string;
  role: string;
  team: string;
  organization: string;
  location: string;
  timezone: string;
  tags: string[];
  notes: string;
  pinned: boolean;
  relation: 'upstream' | 'downstream' | 'peer';
  scope: 'internal' | 'external';
  kind: 'team' | 'person';
  channels: ContactChannel[];
  createdAt: string;
  updatedAt: string;
}

export interface AssetMeta {
  relPath: string;
  title: string;
  tags: string[];
  notes: string;
  mimeType: string;
  size: number;
  createdAt: string;
  updatedAt: string;
}

export interface AssetView extends AssetMeta {
  id: string;
  source: 'library' | 'note';
  noteId?: string;
  filename: string;
  kind: 'image' | 'pdf' | 'video' | 'audio' | 'file';
  url: string;
  previewUrl: string;
  usedByNotes: Array<{ noteId: string; title: string }>;
}

export interface OrbitConfig {
  defaultTheme: ThemeId;
  accentColor: AccentId;
  fontStyle: FontStyleId;
  density: 'compact' | 'standard' | 'comfortable';
  language: LanguageId;
  storage: { dataRoot: string; notesDir: string; bookmarksDir: string };
  notes: { autosaveDelayMs: number; maxKeywords: number; enableLocalHistory: boolean };
  bookmarks: { pageSize: number };
  garden: { title: string; subtitle: string; author: string };
}

export interface SearchQuery {
  terms: string[];
  phrases: string[];
  notTerms: string[];
  notPhrases: string[];
  include: { tag: string[]; is: string[] };
  exclude: { tag: string[]; is: string[] };
  fields: Record<string, { value: string; neg: boolean }>;
}

export interface GraphNode {
  id: string;
  kind: 'note' | 'bookmark' | 'task' | 'tag' | 'folder';
  label: string;
  weight: number;
  degree?: number;
  meta?: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: 'wikilink' | 'linked' | 'folder' | 'tag';
}

export interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: Record<string, number>;
}

export interface InsightsPayload {
  counts: Record<string, number>;
  trend: Array<{ date: string; updated: number; created: number }>;
  tags: Array<{ tag: string; count: number }>;
  series: Array<{ name: string; count: number; publicCount?: number }>;
  folders: Array<{ id: string; name: string; parentId: string | null; color: string; noteCount: number }>;
  recentActivity: Array<{ type: string; id: string; title: string; updatedAt: string }>;
  tasks: { total: number; open: number; done: number; overdue: number; today: number; inProgress: number };
}

export interface WorkbenchPayload {
  storeVersion: number;
  generatedAt: string;
  config: OrbitConfig;
  resolvedPaths: { dataRoot: string; notesDir: string; bookmarksDir: string; configFile: string };
  notes: Note[];
  noteFolders: NoteFolder[];
  bookmarks: Bookmark[];
  bookmarkPagination: { total: number; page: number; pageSize: number; totalPages: number };
  bookmarkGroups: BookmarkGroup[];
  tasks: Task[];
  taskLists: TaskList[];
  stickies: Sticky[];
  contacts: Contact[];
  assetsMeta: AssetMeta[];
  insights: InsightsPayload;
}

export interface ShowcaseNote {
  id: string;
  title: string;
  excerpt: string;
  tags: string[];
  series: string;
  seriesOrder: number | null;
  pinned: boolean;
  isPublic: boolean;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
  content: string;
  readingMinutes: number;
}

export interface ShowcasePayload {
  generatedAt: string;
  storeVersion: number;
  garden: OrbitConfig['garden'];
  theme: { defaultTheme: ThemeId; accentColor: AccentId; fontStyle: FontStyleId };
  includePrivate: boolean;
  notes: ShowcaseNote[];
  folders: Array<{ id: string; name: string; parentId: string | null; color: string; path: string }>;
  series: Array<{ name: string; count: number; notes: Array<{ id: string; title: string; seriesOrder: number | null }> }>;
  sparks: Sticky[];
  featured: Array<Pick<Bookmark, 'id' | 'title' | 'url' | 'description' | 'tags' | 'favicon'>>;
  tags: Array<{ tag: string; count: number }>;
  stats: { publicNotes: number; privateNotes: number; series: number; sparks: number; characters: number; updatedAt: string };
}

export interface ApiErrorBody {
  error: string;
  code: string;
}

export interface OrbitQueryResult {
  type: 'notes' | 'tasks' | 'bookmarks';
  query: Record<string, unknown>;
  total: number;
  items: Array<Record<string, unknown>>;
}

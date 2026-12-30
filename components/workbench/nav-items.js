import {
  Zap,
  FileText,
  ListChecks,
  Bookmark,
  StickyNote,
  Share2,
  UsersRound,
  Images,
  BarChart3,
  Settings,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'focus', label: '今日执行台', en: 'Focus Home', icon: Zap, shortcut: '1', hint: '今天只看该做什么', color: 'text-amber-400' },
  { id: 'notes', label: '个人笔记', en: 'Notes', icon: FileText, shortcut: '2', hint: 'Markdown 写作工作室', color: 'text-violet-400' },
  { id: 'tasks', label: '待办事项', en: 'Tasks', icon: ListChecks, shortcut: '3', hint: '看板 · 清单 · 排期', color: 'text-emerald-400' },
  { id: 'bookmarks', label: '收藏链接', en: 'Bookmarks', icon: Bookmark, shortcut: '4', hint: '千级书签管理', color: 'text-sky-400' },
  { id: 'stickies', label: '便利贴', en: 'Stickies', icon: StickyNote, shortcut: '5', hint: '桌面灵感与随想', color: 'text-yellow-400' },
  { id: 'graph', label: '知识图谱', en: 'Graph', icon: Share2, shortcut: '6', hint: '双向链接与知识网络', color: 'text-indigo-400' },
  { id: 'contacts', label: '联络矩阵', en: 'Contacts', icon: UsersRound, shortcut: '7', hint: '绝对私密的上游/下游通讯录', color: 'text-cyan-400' },
  { id: 'assets', label: '资源库', en: 'Assets', icon: Images, shortcut: '8', hint: 'Eagle 级媒体与附件库', color: 'text-pink-400' },
];

export const SECONDARY_ITEMS = [
  { id: 'insights', label: '数据统计', en: 'Insights', icon: BarChart3, shortcut: '', hint: '全库活跃趋势与存储结构', color: 'text-brand' },
  { id: 'settings', label: '系统设置', en: 'Settings', icon: Settings, shortcut: ',', hint: '主题、路径、备份与 Git', color: 'text-muted-foreground' },
];

export const ALL_NAV_ITEMS = [...NAV_ITEMS, ...SECONDARY_ITEMS];

export function navMeta(id) {
  return ALL_NAV_ITEMS.find((i) => i.id === id) || NAV_ITEMS[0];
}

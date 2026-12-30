import './globals.css';
import 'katex/dist/katex.min.css';
import { THEME_BOOT_SCRIPT, THEMES } from '@/lib/themes.js';

export const metadata = {
  title: 'Orbit — 个人知识与效率工作台',
  description:
    'Orbit 是本地优先的 All-in-One 个人知识与效率工作台：Markdown 笔记、书签、待办、便利贴、知识图谱、联络矩阵、资源库与个人数字花园。',
  applicationName: 'Orbit',
  icons: {
    icon: '/favicon.svg',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: THEMES[0].palette.bg,
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN" data-theme="linear-dark" data-theme-family="dark" data-font="sans" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

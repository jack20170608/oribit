# ORBIT\_REPRODUCIBLE\_SPEC

# Orbit (v4.1.0) — 完整可复刻产品与工程设计规范（Reproducible Blueprint Specification）

> **文档用途**：本规范是 Orbit（All-in-One 本地优先个人知识与效率工作台）的全量蓝图说明书。任何资深工程师或 AI 编程代理均可严格依据本文档，从零独立搭建出功能、存储格式、API 契约、性能表现、安全基线与交互体验 1:1 等价的完整产品。
>
> **参考版本**：v4.1.0 · Next.js 16 (App Router) + React 19 + TypeScript 5.7（渐进式）+ Tailwind CSS v4 + CodeMirror 6 + Playwright E2E + Node.js 本地文件存储（Zero-DB）
>
> **配套演进实录**：历史决策与踩坑复盘见同目录 `ORBIT_DESIGN_AND_ARCHITECTURE.md`

## 目录

1. [产品定位与不可妥协的设计原则](#1-产品定位与不可妥协的设计原则)
2. [技术栈与精确依赖清单](#2-技术栈与精确依赖清单)
3. [完整项目目录与模块职责蓝图](#3-完整项目目录与模块职责蓝图)
4. [Zero-DB 本地优先存储架构与高可靠引擎](#4-zero-db-本地优先存储架构与高可靠引擎)
5. [全量核心数据模型（Data Schema）](#5-全量核心数据模型data-schema)
6. [53 个后端 RESTful 与 SSE API 完整契约](#6-53-个后端-restful-与-sse-api-完整契约)
7. [核心引擎与关键算法设计](#7-核心引擎与关键算法设计)
8. [视觉设计系统、主题 Token 与全局快捷键](#8-视觉设计系统主题-token-与全局快捷键)
9. [10 大核心视图 UI/UX 与交互规范](#9-10-大核心视图-uiux-与交互规范)
10. [安全基线与防回归工程守卫](#10-安全基线与防回归工程守卫)
11. [分阶段从零构建顺序与验收测试矩阵](#11-分阶段从零构建顺序与验收测试矩阵)

---

## 1. 产品定位与不可妥协的设计原则

Orbit 是一款面向高强度技术/专业知识工作者的 All-in-One 本地优先（Local-First）个人工作台，将个人知识库（Markdown 笔记/MOC/系列专栏/幻灯片）、待办看板、收藏书签、灵感便利贴、知识图谱、联络人矩阵、统一资源库、工作台统计与对外展示的数字花园（`/showcase`）融合为单一轻量应用。

### 六大不可妥协的架构铁律

| 原则 | 具体要求 |
| --- | --- |
| 1. Zero-DB 纯文件主权 | 严禁引入 SQLite / PostgreSQL / MongoDB / Redis 等任何外部或二进制数据库。全部数据以人类可读的 YAML + Markdown Page Bundle 持久化于本地目录，天然兼容 VS Code、Obsidian 与 Git。 |
| 2. 隐私默认关闭（Privacy by Default） | 所有新建笔记与便利贴默认 `isPublic: false`；`/api/showcase` 在服务端硬过滤私密数据，未授权绝不下发网络包体；联络人与待办永不暴露给 `/showcase`。 |
| 3. 可重建索引哲学 | `notes/metadata.yaml` 视为可无损重建的高速缓存索引；标题、正文、标签、系列、公开状态、MOC 绑定（`folderIndex: true`）、跨模块关联均冗余写入每篇笔记的 `index.md` YAML Frontmatter。 |
| 4. 金融级防丢数写入 | 全部核心 YAML 使用 `tmp -> fsync -> copy .bak -> atomic rename`；读取损坏时自动隔离为 `.corrupt.<ts>` 并无缝从 `.bak` 自愈；内置防空库误覆盖断路器。 |
| 5. Git / AI 原生友好 | 所有分域 YAML 按 `id` 字典序确定性输出最小化合并冲突；默认关闭单篇 `.history/`（可按需开启），直接集成 Git 状态、一键同步与 `git log` 历史回溯；后台 `fs.watch` + SSE 1 秒内自动吸纳 AI/外部脚本写入的裸 `.md` 文件。 |
| 6. 默认本机环回安全 | 默认监听 `127.0.0.1:5800`；Next.js 16 `../proxy.js` 全局 CSRF 守卫；局域网模式显式 opt-in 并注入 `ORBIT_LAN_MODE=1` 防 Host 头伪造；所有内联静态资源强制严格 CSP 沙箱防 SVG XSS。 |

---

## 2. 技术栈与精确依赖清单

### 运行时与脚手架

- **Node.js**：`>= 20.x`（依赖原生 `fs.watch({ recursive: true })`、`node:test`、`node:zlib`、`structuredClone`）
- **框架**：Next.js `^16.2.9`（App Router，渐进式 TypeScript 5.7：`allowJs: true`，前端新拆分组使用 `.tsx` + 共享 `../types/orbit.ts`，后端 `lib/*.js` 保持原生 ESM 确保 `node --test` 零编译运行）+ React `^19.2.7`
- **样式**：Tailwind CSS `^4.3.1` + `@tailwindcss/postcss` `^4.3.1` + CSS Custom Properties 12 套主题

### package.json 精确依赖与脚本

```json
{
  "version": "4.1.0",
  "scripts": {
    "dev": "next dev -H 127.0.0.1 -p 5800",
    "dev:lan": "node scripts/run-lan.mjs dev",
    "build": "next build",
    "start": "next start -H 127.0.0.1 -p 5800",
    "start:lan": "node scripts/run-lan.mjs start",
    "check": "node scripts/check-imports.mjs",
    "typecheck": "tsc --noEmit",
    "test": "node --test tests/*.test.mjs",
    "test:e2e": "playwright test"
  },
  "devDependencies": {
    "@playwright/test": "^1.49.0",
    "@tailwindcss/postcss": "^4.3.1",
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "tailwindcss": "^4.3.1",
    "typescript": "^5.7.0"
  },
  "dependencies": {
    "@codemirror/autocomplete": "^6.18.0",
    "@codemirror/commands": "^6.8.0",
    "@codemirror/lang-markdown": "^6.3.0",
    "@codemirror/language": "^6.10.0",
    "@codemirror/language-data": "^6.5.0",
    "@codemirror/search": "^6.5.0",
    "@codemirror/state": "^6.5.0",
    "@codemirror/view": "^6.36.0",
    "@lezer/highlight": "^1.2.1",
    "@radix-ui/react-alert-dialog": "^1.1.17",
    "@radix-ui/react-dialog": "^1.1.17",
    "@radix-ui/react-slot": "^1.3.0",
    "@radix-ui/react-tabs": "^1.1.15",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "highlight.js": "^11.10.0",
    "js-yaml": "^4.1.0",
    "katex": "^0.16.11",
    "lucide-react": "^1.21.0",
    "marked": "^15.0.0",
    "mermaid": "^11.4.0",
    "next": "^16.2.9",
    "react": "^19.2.7",
    "react-dom": "^19.2.7",
    "sonner": "^2.0.7",
    "tailwind-merge": "^3.6.0"
  }
}
```

> **关键瘦身约束**：`highlight.js` 严禁全量 `import hljs from 'highlight.js'`，必须使用 `highlight.js/lib/common` + 按需注册 `dockerfile / nginx / powershell / groovy`（减少 \~750KB 前端包体）。

---

## 3. 完整项目目录与模块职责蓝图

```text
orbit/
├─ proxy.js                       # Next.js 16 请求安全代理（CSRF 同源校验 + ORBIT_LAN_TOKEN 鉴权）
├─ tsconfig.json                  # 渐进式 TypeScript 配置（allowJs: true, paths: @/*）
├─ types/orbit.ts                 # 全量 8 大业务领域实体、配置与 API 契约 TypeScript 定义（SSOT）
├─ orbit.config.yaml              # 系统配置（主题、字体、语言、数据路径、自动保存、.history 开关、数字花园元信息）
├─ app/
│  ├─ layout.jsx                  # 根布局（字体、Theme 防闪烁注入、Toaster）
│  ├─ globals.css                 # Tailwind v4 + 12 套主题 CSS Token + 8 色 Accent + Markdown/KaTeX 排版样式
│  ├─ page.jsx                    # 主工作台入口（渲染 <WorkbenchShell />）
│  ├─ showcase/page.jsx           # 数字花园独立阅读门户（首页/文章专栏/专题系列/随想闪念/精选收藏）
│  └─ api/                        # 53 个 RESTful & SSE 路由（全量清单见第 6 节）
├─ lib/
│  ├─ config.js                   # orbit.config.yaml 读写、归一化、路径解析、环境隔离(ORBIT_CONFIG_FILE)与数据迁移
│  ├─ store.js                    # 存储层统一 Barrel 导出（兼容所有 `@/lib/store` 导入）
│  ├─ store/
│  │  ├─ core.js                  # 写锁、mtime 缓存、350ms 合并异步刷盘、4 层 YAML 可靠性、Bundle 读写、内部写盘标记
│  │  ├─ notes.js                 # 笔记/目录 CRUD、WikiLink 全局重命名联动、磁盘同步重建、反向链接、每日日记
│  │  ├─ notes-moc.js             # 目录 MOC 受控锚点生成、增量替换与自动刷新引擎
│  │  ├─ notes-history.js         # 单篇 `.history/` 滚动快照、还原与全局一键清理
│  │  ├─ notes-assets.js          # 单篇 `./assets/` 上传/读取/ZIP 打包、全库孤儿附件扫描与批量删除
│  │  ├─ bookmarks.js             # 分组与书签（CRUD、分页/高级检索、重复 URL 检测、HTML 书签导入）
│  │  ├─ tasks.js                 # 清单与任务 CRUD、子任务、循环任务完成自动续期、批量操作、自然语言解析集成
│  │  ├─ stickies.js              # 灵感便利贴 CRUD（默认私密）
│  │  ├─ contacts.js              # 联络人矩阵 CRUD（10 种通信渠道校验）
│  │  ├─ assets.js                # 独立资源库 YYYY/MM 分片、反向引用扫描、重命名/WebP 同步替换 Markdown 引用、旧版 uploads 迁入
│  │  ├─ graph.js                 # 全局知识图谱节点与边构建（WikiLink + 双向引用 + 目录/标签聚合）
│  │  └─ backup.js                # 聚合工作台读缓存(storeVersion)、JSON 导入导出、整库自包含 ZIP 打包与安全还原
│  ├─ notes-watcher.js            # Node 原生 fs.watch 后台递归监听 + 1.2s 自写回声屏蔽 + 650ms 防抖 + SSE 发布订阅中心
│  ├─ git-vault.js                # execFile 参数化安全调用 Git：仓库状态、一键 Commit & Push、单篇笔记 git log/show 历史回溯
│  ├─ orbit-query.js              # orbit-query 声明式安全解析器与零拷贝执行器（notes/tasks/bookmarks）
│  ├─ search-index.js             # CJK Bigram + Latin Trigram 倒排索引 (O(1) 增量维护, 10×–12× 搜索加速)
│  ├─ search-engine.js            # 多词 AND、引号精确短语、-排除词、tag:/folder:/is:public 字段运算符与上下文摘要
│  ├─ markdown-lexer-cache.js     # Marked 顶层增量块级词法缓存（长文打字 4× 加速 + 引用链接自动安全回退）
│  ├─ markdown.js                 # 笔记单篇/批量 Markdown 导入导出、Frontmatter 解析
│  ├─ html-to-markdown.js         # 轻量 HTML 转 Markdown（供粘贴与剪藏）
│  ├─ web-clipper.js              # 网页正文提取（剥离脚本/导航/页脚、相对链接解析）
│  ├─ note-templates.js           # 9 套内置高价值模板（每日日记、会议纪要、ADR、Postmortem、Brag Doc、服务器与环境资产档案、技术设计等）
│  ├─ task-parser.js              # 自然语言快速建任务解析（明天/下周五/!high/#tag）
│  ├─ keywords.js                 # 中英文 TF 关键词提取（供笔记自动打关键词）
│  ├─ contact-utils.js            # 10 种联络渠道一键直达协议拼接（mailto/sip/teams/jira/servicenow/url）
│  ├─ net-safety.js               # SSRF 防护（封禁回环/云元数据，允许企业内网）、流式字节上限、Loopback Host 校验（含 ORBIT_LAN_MODE）
│  ├─ zip.js                      # 纯 Node.js (zlib) 零依赖 ZIP 打包与解包（防 Zip-Slip 路径逃逸）
│  ├─ api.js                      # 前端统一 fetch 封装、ETag 304 透明复用缓存、自然字典序比较器 compareLexAsc & buildTree
│  ├─ themes.js                   # 12 套主题元数据、8 套 Accent 预设、3 套字体方案与 DOM 应用函数
│  ├─ i18n.js                     # zh-CN / en-US 轻量上下文国际化（严禁修改磁盘目录名）
│  └─ utils.js                    # Tailwind `cn()` 合并辅助
├─ components/
│  ├─ codemirror-markdown.jsx     # CodeMirror 6 编辑器封装（高亮、双向滚动锚点、粘贴图片/HTML 转 MD、Wikilink/斜杠触发）
│  ├─ markdown-editor.jsx         # 写作区总容器（Edit/Split/Preview 切换、工具栏、斜杠菜单 /query 等、禅模式 ref 暴露、目录 MOC）
│  ├─ markdown-preview.jsx        # 高性能预览引擎（三层 LRU + MemoizedRootBlock + 单 <pre> 行号 + 隐藏 MOC 注释锚点 + orbit://folder 芯片）
│  ├─ mermaid-diagram.jsx         # Mermaid v11 串行渲染队列 + IntersectionObserver 懒渲染 + 120 条全局 SVG LRU + 全屏灯箱/PNG
│  ├─ garden/garden-article-reader.jsx  # 数字花园沉浸阅读抽屉（3 档自适应宽度、目录/系列双标签侧栏、连载上下篇连读）
│  ├─ garden/garden-cards.tsx     # 数字花园强类型卡片组件（SeriesBookCard / EssayCard / SparkMasonryCard）
│  ├─ workbench/                  # 33 个业务视图与弹窗组件（含强类型 .tsx: notes-explorer-rail / notes-context-menu / notes-dialog 等）
│  └─ ui/                         # 10 个 Radix + Tailwind 基础原语（Button/Dialog/AlertDialog/Card/Input/Tabs/Textarea/Badge 等）
├─ scripts/
│  ├─ check-imports.mjs           # 静态导入/Hook/JSX 校验（支持 .ts/.tsx）+ Next.js App Router 同级动态段名冲突守卫
│  └─ run-lan.mjs                 # 局域网启动包装器（显式注入 ORBIT_LAN_MODE=1）
├─ playwright.config.mjs          # Playwright E2E 配置（临时 ORBIT_CONFIG_FILE 与 5819 端口隔离）
├─ e2e/orbit-smoke.spec.mjs       # 前端 4 组 6 路径核心回归冒烟测试（零 pageerror/TDZ、笔记持久化、删除目录弹窗、花园隐私）
└─ tests/                         # 10 套隔离后端自动化测试（33 项断言，支持 `npm test` 一键全绿）
```

---

## 4. Zero-DB 本地优先存储架构与高可靠引擎

### 4.1 磁盘物理目录布局（默认 `<dataRoot>` = `../data`，可由 `orbit.config.yaml` 自定义）

```text
<dataRoot>/
├─ bookmarks/
│  ├─ bookmarks.yaml              # 书签分组 + 书签（按 id 升序确定性序列化）
│  └─ bookmarks.yaml.bak          # 上一次完好版本自动镜像（加入 .gitignore）
├─ notes/
│  ├─ metadata.yaml               # 目录树(含 indexNoteId/color) + 笔记元数据索引（不含正文！）
│  ├─ metadata.yaml.bak
│  ├─ .trash/                     # 逻辑回收站笔记物理目录（自动保留原 bundle）
│  └─ <一级目录>/<二级目录>/<笔记标题>/
│     ├─ index.md                 # YAML Frontmatter + Markdown 正文（唯一真相！）
│     ├─ assets/                  # 本篇笔记专属图片/附件（相对路径 `./assets/<file>`）
│     └─ .history/                # 可选单篇滚动快照（默认关闭，notes.enableLocalHistory=true 时生成）
├─ tasks/
│  └─ tasks.yaml (+ .bak)         # 清单 + 任务 + 子任务
├─ stickies/
│  └─ stickies.yaml (+ .bak)      # 灵感便利贴
├─ contacts/
│  └─ contacts.yaml (+ .bak)      # 联络人矩阵
└─ assets/
   ├─ metadata.yaml (+ .bak)      # 统一资源库索引与标签/说明
   └─ YYYY/MM/<id>-<slug>.<ext>  # 独立上传资源按年月自动分片
```

### 4.2 笔记 Page Bundle `index.md` YAML Frontmatter 规范

```yaml
---
id: "550e8400-e29b-41d4-a716-446655440000"
title: "SBL 结算超时故障复盘"
tags:
  - sbl
  - postmortem
keywords:
  - settlement
  - kafka
  - timeout
pinned: true
public: false
folderIndex: false        # 仅当该笔记是目录绑定 MOC 时输出 `folderIndex: true`
series: "SBL 核心架构"     # 仅非空时输出
seriesOrder: 2            # 仅当 series 非空且为正整数时输出
linkedBookmarkIds:        # 仅非空时输出（支持删除 metadata.yaml 后无损重建）
  - "bm-id-1"
linkedTaskIds:            # 仅非空时输出
  - "task-id-1"
excerpt: "根因：下游清算队列积压导致…"
createdAt: "2026-12-28T08:00:00.000Z"
updatedAt: "2026-12-28T09:15:00.000Z"
---
# 正文从这里开始…
```

> **读时自愈契约（External Drift Reconciliation）**：当用户通过 VS Code / Obsidian 外部修改了某篇 `index.md` 的 Frontmatter（甚至删掉了 `series:` 行），`getNoteById()` 通过比对文件 `mtimeMs` 自动把最新 Frontmatter 与正文回写到内存索引与 `metadata.yaml` 中。

### 4.3 存储引擎核心机制（`../lib/store/core.js`）

1. **读写分离与写锁（**`withWriteLock`**）**：
   - 只读调用（`writeLockDepth === 0`）：比对 5 个分域文件 `mtimeMs`，命中缓存直接 **Zero-Copy 返回** `dataCache.data`。
   - 写操作：全局串行 Promise 写锁，进入后仅对 `mutableDomains` 执行局部浅拷贝，严禁跨请求并发覆盖。
2. **350ms 合并异步刷盘（**`deferFlush: true`**）**：
   - 高频编辑保存（`updateNote`、`updateBookmark`）先同步落盘单篇 `index.md` 并更新内存 `dataCache` + `bumpStoreVersion()`，分域 `metadata.yaml` 延迟 350ms 合并批量落盘；
   - **Read-Your-Own-Writes 屏障**：若 `pendingFlushDomains.size > 0`，`readData()` 直接从内存权威态返回，杜绝被磁盘旧 `mtimeMs` 覆盖；
   - **进程退出与 ZIP 前置强刷盘**：注册 `process.on('beforeExit')` 自动刷盘；ZIP 导出与 Git 同步前必须 `await flushPendingDiskWrites()`。
3. **四层金融级 YAML 可靠性**：
   - **层 1（fsync 原子写）**：`fs.open(tmpPath, 'w') -> fh.writeFile -> fh.sync() -> fh.close() -> fs.rename(tmpPath, target)`（Windows EPERM/EBUSY 杀软锁文件回退直写并清理 `.tmp`）。
   - **层 2（.bak 自动镜像）**：覆盖任一非空分域 YAML 前，先 `copyFile` 到 `<file>.bak`。
   - **层 3（损坏隔离与自动自愈 **`safeLoadDomainYaml`**）**：若 `yaml.load()` 因 Git 合并冲突标记（`<<<<<<<`）或截断抛出异常，自动将坏文件留存为 `<file>.corrupt.<timestamp>`，并无缝从 `.bak` 恢复写回主文件，绝不白屏 500。
   - **层 4（防空库误覆盖断路器 **`assertNotAccidentalWipe`**）**：内存原有笔记或书签 \>= 10 条却试图写入 0 条且未显式传入 `{ allowEmptyWipe: true }`（仅整库还原允许）时直接拒绝抛错。
4. **目录 MOC 铁律**：绝不把目录主页存为物理 `<folder>/index.md`（因为 `rebuildNotesIndexFromDisk()` 遇到含 `index.md` 的目录即判定为叶子 Page Bundle 并终止向下递归）。目录主页统一建模为标准子 Page Bundle（`00-<目录名> · 目录总览/index.md`），并在 `NoteFolder.indexNoteId` 绑定其 `note.id`、在 Frontmatter 标记 `folderIndex: true`。

---

## 5. 全量核心数据模型（Data Schema）

### 5.1 `../orbit.config.yaml`（`lib/config.js`）

```yaml
defaultTheme: raycast-dark     # 12 套主题枚举之一
accentColor: theme             # theme | indigo | sky | emerald | violet | rose | amber | teal
fontStyle: sans                # sans | serif | mono
language: zh-CN                # zh-CN | en-US
storage:
  dataRoot: ./data             # 支持相对或绝对路径（Windows 如 C:\jack\orbit-data）
  notesDir: ""                 # 可选单独覆盖笔记目录
  bookmarksDir: ""             # 可选单独覆盖书签目录
notes:
  autosaveDelayMs: 1800        # 0(关闭) 或 500..15000
  maxKeywords: 10              # 3..10
  enableLocalHistory: false    # 默认 false（Git 用户零冗余）
bookmarks:
  pageSize: 60                 # 20..200
garden:
  title: Orbit Garden
  subtitle: 沉淀思考、技术架构与精选资源的个人数字花园
  author: Orbit
```

### 5.2 八大业务领域实体 Schema

| 实体 | 所在文件 | 核心字段与约束 |
| --- | --- | --- |
| **NoteFolder** | `notes/metadata.yaml` | `id`, `name`, `parentId`, `color`（8 预设 Hex 或空继承父色）, `indexNoteId`（绑定 MOC 笔记 ID）, `order`, `createdAt`。系统保留虚拟目录：`__draft__`（草稿箱）、`__trash__`（回收站）。 |
| **Note** | `notes/metadata.yaml` + `index.md` | `id`, `folderId`, `previousFolderId`, `trashedAt`, `title`, `bundleDir`（相对 `notesDir` POSIX 路径）, `excerpt`（\<=220字）, `tags[]`, `keywords[]`, `series`, `seriesOrder`（正整数或 null）, `pinned`, `isPublic`（默认 false）, `linkedBookmarkIds[]`, `linkedTaskIds[]`, `createdAt`, `updatedAt`。 |
| **BookmarkGroup** | `bookmarks/bookmarks.yaml` | `id`, `name`, `parentId`, `icon`, `order`, `createdAt`。 |
| **Bookmark** | `bookmarks/bookmarks.yaml` | `id`, `groupId`, `title`, `url`（规范化 http/https）, `description`, `tags[]`, `pinned`, `favicon`, `linkedNoteIds[]`, `linkedTaskIds[]`, `createdAt`, `updatedAt`。 |
| **TaskList** | `tasks/tasks.yaml` | `id`, `name`, `color`, `icon`, `order`, `createdAt`。 |
| **Task** | `tasks/tasks.yaml` | `id`, `listId`, `title`, `notes`, `status`（todo \\\| in\_progress \\\| done）, `priority`（high \\\| medium \\\| low）, `dueDate`（YYYY-MM-DD）, `recurrence`（none \\\| daily \\\| weekly \\\| monthly \\\| weekdays）, `tags[]`, `subtasks[{id,title,done}]`, `linkedNoteIds[]`, `linkedBookmarkIds[]`, `completedAt`, `createdAt`, `updatedAt`。 |
| **Sticky** | `stickies/stickies.yaml` | `id`, `content`, `color`（amber \\\| sky \\\| emerald \\\| rose \\\| violet \\\| slate）, `tags[]`, `pinned`, `isPublic`（默认 false）, `createdAt`, `updatedAt`。 |
| **Contact** | `contacts/contacts.yaml` | `id`, `name`, `role`, `team`, `organization`, `location`, `timezone`, `tags[]`, `notes`, `pinned`, `channels[{id,type,label,value,primary}]`（type 枚举：email / team\_email / symphony / teams / zoom / slack / servicenow / jira / phone / url）, `createdAt`, `updatedAt`。 |
| **AssetMeta** | `assets/metadata.yaml` | `relPath`（YYYY/MM/`<name>`）, `title`, `tags[]`, `notes`, `mimeType`, `size`, `createdAt`, `updatedAt`；读取时动态合并所有笔记 `./assets/` 并反算 `usedByNotes[]`。 |

---

## 6. 53 个后端 RESTful 与 SSE API 完整契约

> Next.js App Router 路由命名硬约束：同一父目录下严禁出现不同名称的动态参数段！Orbit 严格统一使用：`[noteId]`、`[folderId]`、`[bookmarkId]`、`[groupId]`、`[taskId]`、`[listId]`、`[stickyId]`、`[contactId]`、`[filename]`、`[...relPath]`。

### 6.1 核心聚合、实时事件、查询与系统配置（9 路由）

| 方法 | 路径 | 说明与关键行为 |
| --- | --- | --- |
| GET | `/api/workbench` | 全量工作台聚合包（支持 ETag / If-None-Match -\> 304 + `storeVersion` 服务端缓存；`?full=1` 返回全量书签） |
| GET | `/api/showcase` | 数字花园专用隐私过滤接口（ETag 304；永不返回 tasks / contacts；`?includePrivate=1` 仅限本机环回 Host） |
| GET | `/api/events` | **SSE 实时推送流**（启动后台 `fs.watch`，外部/AI 写入笔记后推送 `event: notes-synced` + 25s 心跳） |
| POST | `/api/query` | 执行声明式 `orbit-query` 动态查询（`{ raw }` -\> `{ type, query, total, items }`） |
| GET | `/api/graph` | 返回全局知识图谱节点与关系边（笔记/书签/任务/WikiLink/双链） |
| GET / PUT | `/api/settings` | 读写 `../orbit.config.yaml` + 返回 `resolvedPaths` 与磁盘诊断指标（PUT 支持 `migrateData: true` 迁移数据目录） |
| POST | `/api/settings/actions` | 维护动作：`probe`（路径探针）、`sync-notes`（磁盘重建）、`cleanup-assets`（孤儿附件扫描与清理） |
| GET | `/api/git/status` | 探测数据目录 Git 仓库状态（分支、dirtyCount、ahead/behind、hasRemote、lastCommit） |
| POST | `/api/git/sync` | 刷盘后执行 `git add -A && git commit`（可选 `push: true`） |

### 6.2 个人笔记与目录（14 路由）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET / POST | `/api/notes` | 检索笔记（`q` / `folderId` / `tag` / `series` 走倒排索引）/ 新建笔记（自动写 Page Bundle + 刷新父目录 MOC） |
| GET / PUT / DELETE | `/api/notes/[noteId]` | 读取单篇（含 `mtimeMs` 外部编辑自愈）/ 更新正文与元数据（标题变更自动全库重写 `[[WikiLink]]`）/ 移入回收站或 `?permanent=1` 永久删除 |
| POST | `/api/notes/[noteId]/restore` | 从回收站还原到原目录（自动刷新 MOC） |
| DELETE | `/api/notes/trash` | 一键清空笔记回收站 |
| POST | `/api/notes/daily` | 幂等打开或新建今日日记（自动兼容复用 `06-Daily` / `07-Daily` / `日记` 目录，双向关联今日到期/逾期任务，刷新目录 MOC） |
| POST | `/api/notes/import` | 批量导入 Markdown 文件（自动解析 Frontmatter、建立目录、刷新 MOC） |
| GET | `/api/notes/[noteId]/backlinks` | 基于倒排 WikiLink 索引 O(1) 返回双向引用上下文片段 |
| GET | `/api/notes/[noteId]/export` | 导出单篇笔记为标准 `.md`（含 Frontmatter） |
| GET / POST / DELETE | `/api/notes/[noteId]/assets` | 列出/上传/删除单篇笔记 `./assets/` 图片与附件（返回双规范字段 `relPath` / `relativePath` 与 `url` / `previewUrl`） |
| GET | `/api/notes/[noteId]/assets/[filename]` | 流式输出笔记附件（强加 `INLINE_ASSET_SECURITY_HEADERS` 防 SVG XSS） |
| GET / POST | `/api/notes/[noteId]/history` | 列出/查看/创建手动快照/还原单篇 `.history/` 版本 |
| DELETE | `/api/notes/history` | 递归清理整个笔记目录下全部 `.history/` 释放空间 |
| GET | `/api/notes/[noteId]/git-history` | 直连 `git log --follow` 列出该笔记真实 Git 提交；`?commit=<hash>` 通过 `git show` 读取无 Frontmatter 历史正文 |
| GET / POST | `/api/note-folders` | 获取/新建笔记目录 |
| PUT / DELETE | `/api/note-folders/[folderId]` | 重命名/改色/移动目录（联动物理路径与子目录 MOC）/ 删除目录（无子目录时安全将目录内笔记迁入草稿箱 `__draft__` 并清理空物理目录） |
| POST | `/api/note-folders/[folderId]/index` | 幂等创建或打开该目录绑定的标准 Page Bundle MOC 主页 |

### 6.3 待办事项、书签、便利贴、联络人、资源库与备份（30 路由）

- **待办（5）**：`GET/POST /api/tasks`、`PUT/DELETE /api/tasks/[taskId]`、`POST /api/tasks/batch`、`POST /api/tasks/clear-completed`、`GET/POST /api/task-lists`、`PUT/DELETE /api/task-lists/[listId]`（合计 6 路由）。
- **书签（10）**：`GET/POST /api/bookmarks`、`GET/PUT/DELETE /api/bookmarks/[bookmarkId]`、`GET/POST /api/groups`、`PUT/DELETE /api/groups/[groupId]`、`POST /api/bookmarks/metadata`（SSRF 保护抓取标题/描述）、`POST /api/bookmarks/import-html`（Chrome/Edge/Firefox 书签树导入）、`GET/POST /api/bookmarks/duplicates`（重复 URL 去重）、`POST /api/bookmarks/check-links`（批量死链检测）、`POST /api/bookmarks/clip-note`（网页正文一键剪藏转笔记）、`GET /api/favicon`（带 SSRF/尺寸上限的 Favicon 代理）。
- **便利贴（2）**：`GET/POST /api/stickies`、`PUT/DELETE /api/stickies/[stickyId]`。
- **联络人（2）**：`GET/POST /api/contacts`、`PUT/DELETE /api/contacts/[contactId]`。
- **统一资源库与兼容上传（4）**：`GET/POST/PUT/DELETE /api/assets`（按 YYYY/MM 分片、重命名/WebP 转换同步更新所有 Markdown 引用）、`GET /api/assets/files/[...relPath]`（畸形 `%` 返回 400、拒冒号与控制字符、`path.resolve` 二次防逃逸、`Cache-Control: private, max-age=300` + CSP 沙箱）、`POST /api/uploads`、`GET /api/uploads/[filename]`。
- **全量备份与还原（4）**：`GET /api/export`（JSON 备份）、`POST /api/import`（合并导入）、`POST /api/restore`（覆盖还原）、`GET/POST /api/backup/zip`（整库自包含无损 ZIP 打包导出与防 Zip-Slip 全库还原）。

---

## 7. 核心引擎与关键算法设计

### 7.1 目录主页 MOC 全自动维护引擎（`../lib/store/notes.js`）

- 在每个目录绑定的 MOC 笔记正文中，使用预览不可见的 HTML 注释锚点划定受控自动区：

```markdown
<!-- orbit:folder-index:start -->
### 📁 子目录
- [[00-Ops · 目录总览|Ops]] — 6 篇笔记
- [Protocols](orbit://folder/<folderId>) — 3 篇笔记

### 📄 本目录笔记
- [[SBL Recall SOP]]
<!-- orbit:folder-index:end -->
```

- **触发钩子**：目录/笔记的新建、重命名、移动、删除、还原、批量导入、今日日记新建、`rebuildNotesIndexFromDisk()` 外部文件同步，全部调用 `syncFolderIndexBody(data, affectedFolderIds)`。
- **规则**：
  - 锚点外用户手写的目录简介、Mermaid 架构图、`orbit-query` 活表格 100% 原样保留；
  - 子目录开通 MOC 后，原本的 `[子目录](orbit://folder/<id>)` 自动升级为 `[[子目录MOC|子目录名]]` 双链并点亮知识图谱层级边；
  - 预览区隐藏 `<!-- ... -->` 注释，将 `orbit://folder/<id>` 渲染为交互式目录芯片，点击直接展开并打开/按需创建子目录 MOC。

### 7.2 实时磁盘监听与 AI 零摩擦自动同步（`../lib/notes-watcher.js`）

1. 任意浏览器打开 `/api/events` SSE 连接时幂等启动 `fs.watch(notesDir, { recursive: true })`。
2. **进程级回声屏蔽与写锁共享**：`../lib/store/core.js` 将 `writeQueue`、`activeWriteCount`、`storeVersion`、`lastInternalNotesWriteMs` 挂载在 `globalThis.__ORBIT_STORE_SYNC__` 进程级单例上（跨越 Next.js App Router 独立编译的各 API 路由 chunk）；Orbit 任何内部写盘刷新时间戳，Watcher 在 2000ms 屏蔽窗内或 `isInternalWriteActive()` 为真时绝不抢锁扫描；前端 `commitSave()` 配合 `editGenRef` 编辑代守卫、保存串行排队及 3.5s 本地保存冷却期，确保正在编辑的草稿永远可保存且零覆盖。
3. **过滤与防抖**：忽略 `.tmp` / `.bak` / `.corrupt.*` / `.history` / `.trash` / `.git` / `metadata.yaml` / `assets/`；有效外部变更经 650ms 防抖合并后调用 `rebuildNotesIndexFromDisk()`。
4. **裸 **`.md`** 自动规整**：AI 或脚本往 `notes/04-Incidents/foo.md` 扔进无 Frontmatter 的裸文件，自动提升为标准 Page Bundle `notes/04-Incidents/foo/index.md`、补齐 Frontmatter/摘要/关键词、刷新父目录 MOC，并通过 SSE 推送 `notes-synced`；前端 1 秒内无感刷新目录树与非编辑态正文（正在编辑的脏草稿绝不被覆盖）。

### 7.3 4 维 10×–40× 性能引擎

1. **写盘合并**（`core.js`）：350ms 异步合并刷盘 + 仅序列化变更分域（实测 `updateNote` 15×、`updateBookmark` 40× 提速）。
2. **倒排搜索索引**（`../lib/search-index.js`）：中文按连续 2-gram、英文按 3-gram 建倒排表，增删改 O (1) 增量更新（千级规模检索 \< 1ms，10×–12× 提速）。
3. **增量 Markdown 渲染链路**（`../lib/markdown-lexer-cache.js` + `markdown-preview.jsx` + `mermaid-diagram.jsx`）：
   - 顶层块级增量 Lexer 缓存（打字 4× 提速，含引用定义链接时自动全量回退）；
   - `MemoizedRootBlock` + `callbacksRef` 稳定回调避免整篇重渲染；
   - `katexHtmlCache` / `hljsHtmlCache` / 全局 120 条 `mermaidSvgCache` 三层 LRU；
   - Mermaid 串行渲染队列（防 Mermaid v11 全局 DOM 污染）+ `IntersectionObserver` 视口懒渲染；
   - 代码块单 `<pre>` 渲染 + CSS Counter 行号 + `[content-visibility:auto]`。
4. **前端 0ms 瞬切引擎**（`notes-view.jsx` + `api.js`）：
   - `/api/workbench` & `/api/showcase` ETag 304 + 客户端透明复用缓存；
   - 60 篇有界正文客户端 LRU + 侧边栏笔记行/MOC 目录行 65ms Hover 静默预取（自动请求去重），点击瞬间 0ms 呈现零白屏。

### 7.4 `orbit-query` 声明式查询引擎（`../lib/orbit-query.js`）

- 语法：每行 `key: value`（支持 `#` / `//` 注释，零 eval），支持 `type`（notes / tasks / bookmarks）、`title`、`folder` / `group` / `list`（笔记自动递归匹配任意祖先目录且排除回收站与 MOC）、`series`、`tag` / `tags`（多标签 AND）、`status`（open / todo / in\_progress / done / overdue）、`priority`（high / medium / low）、`pinned`、`public`、`q`、`sort`（updated / created / title / due / priority）、`limit`（钳制在 1..50）。

### 7.5 自然字典序目录树（`../lib/api.js`）

- `compareLexAsc(a, b)` 使用 `Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })`，实现跨平台一致的 **数字（01 → 02 → 10）→ 英文 A–Z → 中文拼音** 升序排列。

---

## 8. 视觉设计系统、主题 Token 与全局快捷键

### 8.1 16 套预设主题（`../lib/themes.js` + `app/globals.css`）

- **11 套暗色**：`linear-dark`、`linear-midnight`、`linear-graphite`、`raycast-dark`（默认）、`tokyo-night`、`nord-frost`、`catppuccin-mocha`、`rose-pine`、`emerald-noir`、`warm-dark`、`obsidian-oled`
- **5 套亮色**：`linear-light`、`daylight`、`warm-paper`、`matcha-sage`、`rose-dawn`
- **统一语义 CSS 变量**：`--background`、`--foreground`、`--card`、`--surface`、`--surface-elevated`、`--muted`、`--muted-foreground`、`--accent`、`--border`、`--brand`、`--brand-hover`、`--destructive`。
- 切换主题静默生效无 Toast，同时叠加 8 套 Accent 强调色与 3 套字体风格（sans / serif / mono）。

### 8.2 全局快捷键映射表

| 快捷键 | 动作 |
| --- | --- |
| `⌘K` / `Ctrl+K` | 打开全局命令面板（跨笔记/书签/待办/便利贴/联络人检索与快捷指令） |
| `⌘1` \~ `⌘8` | 依次切换：今日执行台 → 个人笔记 → 待办事项 → 收藏链接 → 便利贴 → 知识图谱 → 联络矩阵 → 资源库 |
| `⌘,` | 打开系统设置（左下角独立「数据统计 Insights」与「系统设置」入口） |
| `⌘S` | 立即保存当前笔记 |
| 编辑器内 `/` | 弹出斜杠命令菜单（标题、待办、引用、代码块、Mermaid 流程图/时序图、KaTeX 公式、动态查询块 `/query`、表格、分割线） |
| 编辑器内 `[[` | 触发双向 WikiLink 自动补全 |
| 标签页双击 / `Esc` | 进入/退出禅模式专注写作 |
| 幻灯片模式 `←` / `→` / `Space` / `G` / `Esc` | 上下页翻页 / 网格缩略图总览 / 退出演示 |

---

## 9. 10 大核心视图 UI/UX 与交互规范

1. **今日执行台 Focus Home**（`dashboard-view.jsx`）：聚焦「今天只看该做什么」（去除虚荣 KPI 卡片）。左 8/12 主线焦点区展示 `in_progress` 主线任务大卡（支持卡片内直勾子任务、直达关联笔记/书签）+ 逾期/今日/高优待办一键 ▶ 开始；右 4/12 手边上下文区展示置顶便利贴、最近续写笔记与常用书签。
2. **个人笔记**（`notes-view.jsx` + `notes-home-view.jsx` + `note-tabs-bar.jsx` + `note-slides-modal.jsx` + `note-history-dialog.jsx`）：
   - 左侧可拖拽宽度专业目录树（Obsidian / Linear 级）：采用 `expandedFolderIds` 白名单模型并持久化至 `localStorage['orbit:expandedNoteFolders']`（首次默认全部折叠、刷新恢复用户展开态、打开深层笔记仅展开当前祖先链）；顶栏配备「新建」「定位当前笔记（Crosshair）」「一键展开所有目录（ChevronsUpDown）」「一键折叠所有目录（ChevronsDownUp）」；顶置「🏠 知识库首页」；每层展开容器绘制 1px 纵向缩进引导线，同级子目录与直属笔记按 `depth * 14 + 6px` 精确对齐垂直轴；所有目录名支持双击展开/双击折叠（`select-none`，有 MOC 单击打开主页、`▸/▾` 箭头单击切换折叠）；笔记行左侧仅放 \[图标 + 标题\] 保持笔直左缘，置顶/公开/系列序号/附件数（📎 N）全部安静靠右；选中态统一使用主题色 `bg-brand/12` + 2px 左侧指示竖条（涵盖普通笔记、目录 MOC 与首页）；目录行静止态极简计数+微点标识 MOC、悬停展示 `▬/+`；「草稿箱（合并原未归类）」与「回收站」常驻固定在目录栏底部（Sticky Bottom Dock，`max-h-40` 独立滚动并持续接收拖拽），不受主树长度滚动遮挡；
   - 知识库全局首页（`notes-home-view.jsx`）：可双击自定义的径向氛围光 Hero + 一级目录 Bento 卡片墙（目录色顶条、二级子目录胶囊、最近 3 篇、直达 MOC）+ 系列专栏书脊/置顶/续写；Close All Tabs 自动回落至此；
   - 多标签条（`note-tabs-bar.jsx`）：单篇常驻，双击进禅模式，右键菜单含 禅模式专注、`Show · 数字花园打开`（私密带 `?private=1`）、`Close / Close Other Tabs / Close All Tabs`；
   - 顶栏专业工具：8 套内置模板 + 自定义模板库、附件管理、一键全屏幻灯片演示（`note-slides-modal.jsx`）（按 `---` 或 `##` 自动分页）、Git/本地双源版本历史（`note-history-dialog.jsx`）、双向反链抽屉、跨模块关联面板、系列专栏内联 `<datalist>` 与 +1 自动序号。
3. **待办事项**（`tasks-view.jsx` + `task-inspector.jsx`）：默认 **看板视图（kanban）**（支持切换清单/日历），自然语言快速输入条、子任务进度条、循环任务、逾期醒目提示、右侧抽屉详情与笔记/书签双向关联。
4. **收藏链接**（`bookmarks-view.jsx` + `bookmark-tools-dialogs.jsx`）：多级分组树、卡片/紧凑列表切换、自动抓取网页元数据与本地代理 Favicon、浏览器 HTML 书签导入、免安装 Bookmarklet 剪藏、一键剪藏网页为 Markdown 笔记、重复链接合并清理、批量死链体检。
5. **灵感便利贴**（`stickies-view.jsx`）：6 色卡片瀑布流、置顶、标签筛选、一键转为正式 Markdown 笔记或待办任务、私密/公开切换。
6. **知识图谱**（`graph-view.jsx`）：HTML5 Canvas 力导向图，可视化笔记 WikiLink、跨模块双链与标签聚簇；物理收敛（`alpha < 0.004`）自动暂停 `requestAnimationFrame` 实现零静止 CPU 占用，支持缩放、拖拽、节点悬停高亮与点击直达。
7. **联络矩阵**（`contacts-view.jsx`）：卡片/表格双视图、组织/团队筛选、10 种通信渠道一键拉起客户端或复制，纯私密永不入花园。
8. **统一资源库**（`assets-view.jsx` + `asset-picker-dialog.jsx`）：聚合独立 `assets/YYYY/MM/` 与全部笔记 `./assets/`，支持上传、搜索、反向引用溯源（哪些笔记引用了该图）、重命名/WebP 转换同步更新 Markdown、未引用孤儿清理。
9. **数据统计**（`insights-view.jsx`）**& 系统设置**（`settings-view.jsx`）：左下角独立入口、全宽自适应布局；Insights 呈现全库活跃趋势、标签云、系列进度与存储结构；Settings 覆盖主题/强调色/字体/语言、数据路径探针与迁移、编辑器偏好（自动保存、关键词数、`.history/` 开关与一键清理）、整库 ZIP 灾难恢复与磁盘诊断。
10. **数字花园**（`/showcase` + `garden-article-reader.jsx`）：编辑部杂志风公开展示页，含首页（头图精选 + 专题系列书脊卡片 + 最新文章 + 右栏闪念与主题云）、文章专栏（目录/专题系列/标签三层筛选，同名子目录自动带父级前缀消歧、系列名忽略大小写/空格去重）、随想闪念、精选收藏；沉浸阅读抽屉支持 3 档自适应阅读宽度、目录/系列双标签导航与文末上下篇连读。

---

## 10. 安全基线与防回归工程守卫

1. `../proxy.js`** 全局守卫**：拦截所有 `Sec-Fetch-Site: cross-site` 或 `Origin !== Host` 的写请求（防表单/上传 CSRF）；局域网非回环访问且设置 `ORBIT_LAN_TOKEN` 时强制校验 `x-orbit-token` 或 Cookie。
2. **防局域网 Host 伪造**：`../scripts/run-lan.mjs` 注入 `ORBIT_LAN_MODE=1`，使 `isLoopbackHostHeader()` 在局域网模式下恒返回 false，防止攻击者伪造 `Host: 127.0.0.1` 绕过私密校验或令牌鉴权。
3. **SSRF 与流式上限**（`../lib/net-safety.js`）：服务端 `fetch` 全部经 `isBlockedRemoteHost()`（拒回环、链路本地 `169.254.x.x`、云元数据，放行企业内网域名）+ `readResponseBufferCapped` / `readResponseTextCapped` 防止内存打爆。
4. **内联资源 CSP 沙箱**：`/api/assets/files`、`/api/notes/[noteId]/assets/[filename]`、`/api/uploads/[filename]`、`/api/favicon` 统一附加 `X-Content-Type-Options: nosniff` + 严格 `Content-Security-Policy`（图片/SVG 禁止脚本，PDF 允许同源 iframe），校验畸形 `%` 返回 400、`path.resolve` 防路径逃逸。
5. **静态防回归守卫**（`../scripts/check-imports.mjs`）：遍历全部 JS/JSX 源码校验 React Hook / JSX 符号未遗漏导入，并扫描 `app/api/**` 与 `app/**` 确保不存在同级冲突动态路由段名（如 `[id]` vs `[noteId]`）。

---

## 11. 分阶段从零构建顺序与验收测试矩阵

若由工程师或 AI 代理从零 1:1 复刻 Orbit，严格按以下 7 个阶段增量推进，每阶段完成后运行 `npm run check && npm test` 确保绿灯再进入下一阶段：

| 阶段 | 构建内容 | 验收标准 |
| --- | --- | --- |
| **Phase 1: 地基与存储内核** | `../package.json`、`orbit.config.yaml`、`lib/config.js`、`lib/store/core.js`（写锁、mtime 缓存、4 层 YAML 可靠性、合并异步刷盘）、`proxy.js`、`lib/net-safety.js`、`scripts/check-imports.mjs` | 原子写零残留 `.tmp`；模拟 Git 冲突损坏 YAML 自动 `.bak` 自愈；防空库断路器生效；CSRF/SSRF/CSP 单测通过 |
| **Phase 2: 8 大领域 Store 与 API** | `lib/store/{notes,bookmarks,tasks,stickies,contacts,assets,graph,backup}.js` + 对应 CRUD API 路由 + `../lib/zip.js` + `lib/search-index.js` + `lib/search-engine.js` | 全量增删改查、双向关联同步、ZIP 整库导出/还原 roundtrip、倒排搜索千级 \< 2ms |
| **Phase 3: 写作体验与 Markdown 引擎** | `codemirror-markdown.jsx`、`markdown-editor.jsx`、`markdown-preview.jsx`、`mermaid-diagram.jsx`、`../lib/markdown-lexer-cache.js` | 实时分屏双向同步、粘贴图片入 `./assets/`、WikiLink 自动补全与改名全库联动、三层 LRU 与串行 Mermaid |
| **Phase 4: 主工作台外壳与核心视图** | `globals.css`（12 主题）、`workbench-shell.jsx`、`sidebar-nav.jsx`、`command-palette.jsx`、8 大主视图 + `insights-view.jsx` + `settings-view.jsx` | 全快捷键 `⌘K` / `⌘1..⌘8` / `⌘,` 可用、目录自然字典序、看板默认视图、全宽自适应 |
| **Phase 5: MOC 知识库与数字花园** | 目录 MOC 受控锚点自动维护 + `orbit://folder/` 芯片、`notes-home-view.jsx`、`note-tabs-bar.jsx`、`/api/showcase` + `../app/showcase/page.jsx` + `garden-article-reader.jsx` | 目录树零重复渲染 MOC、删除 `metadata.yaml` 可从 Frontmatter 无损恢复 MOC、花园服务端硬隔离私密笔记且专题无重复 |
| **Phase 6: AI 自动同步、Git 仓与高级插件** | `../lib/notes-watcher.js` + `/api/events` SSE、客户端 60 篇 LRU + 65ms Hover 预取、`lib/git-vault.js` + Git 状态胶囊/历史弹窗、`note-slides-modal.jsx`、`lib/orbit-query.js` + `orbit-query-block.jsx` | 外部写入裸 `.md` 1 秒内自动入库并刷新 MOC；真 Git 仓状态/提交/ `git log` 历史回溯通过；幻灯片与 `orbit-query` 活表格正常 |
| **Phase 7: 全量回归验证** | 补齐 10 套测试（`assets-sync`、`git-vault`、`orbit-query`、`perf-engines`、`realtime-watcher`、`reliability-and-history`、`search-engine`、`security-baselines`、`store-contracts`、`wave3-clipper-and-sync`） | `npm run check`（0 告警）+ `npm test`（33/33 全绿）+ 目标宿主机 `npm run build` 零错误 |

---

> 转写说明：本文档按截图内容逐节还原；目录树中极少数右缘被裁切的职责注释，已依据上下文与本文档其余章节补全。原文中「12 套主题」「16 套预设主题」「14 路由 / 30 路由」等计数表述均按原文照录。

# Orbit 界面设计 Review：字体与排版

> 评审对象：当前工作台 + 数字花园 + 便利贴桌面（Windows / Edge，1440×900，2026-12-30）
> 范围：先聚焦字体系统与文字层级，最后附非字体类界面问题。
>
>
> **2027-01-01 更新**：布局、字体与免安装收藏已按 `docs/readonly/ORBIT_LAYOUT_TYPOGRAPHY_BOOKMARKLET_SPEC.md` 重新校准；本文 P0 记录中的字体栈、阅读行高与中文标题字距结论由新规范覆盖（见该文档 §二）。
> **状态（2026-12-30 晚）**：本文的问题数据来自实施前审计。**P0 已开始落地并完成**（字体栈、中文小字与对比度、编辑/预览统一、字重收敛、中文标题字距）；P1/P2 仍待做。实施结果见 §11。

## 0. 结论先行

整体完成度较高：主题 Token、语义色、图标语言、圆角/间距节奏、暗亮双态和侧栏微交互都统一，信息密度符合专业桌面工具定位。当前最影响"设计感"的不是配色，而是**排版系统的执行**：

1. **设计字体没有真正落地**：Inter / JetBrains Mono 未随项目打包；Windows 上中文与 UI 实际由 Microsoft YaHei 渲染。
2. **字号高度碎片化**：全站 803 处 `text-[Npx]`、32 种字号（8–50px），半像素字号大量存在。
3. **中文小字可读性与对比度不足**：9–10.5px 有 294 处；`text-muted-foreground` 再叠 `/50`、`/60`、`/70` 不透明度，对比度远低于 WCAG AA。
4. **字重层级不成立**：几乎全靠 400/500/600，缺少明确的 Display/Title/Body/Meta 层级；部分字重是不可靠的半档值（550、680）。
5. **编辑器与预览排版不一致**：CodeMirror 与 Markdown 预览的字号/行高不同，`--content-font` 切换后标题仍固定用 sans。

建议优先级：**P0 字体落地 + 中文小字与对比度 + 编辑/预览统一；P1 Typographic Tokens 与页面标题统一；P2 微文案、命中区域与编辑部风格细化。**

---

## 1. 字体族：设计意图与实际渲染不一致（P0）

### 观察

- 全站没有 `@font-face`、`next/font` 或字体包依赖；字体完全依赖系统。
- 当前 UI 栈：
  ```css
  'Inter', 'PingFang SC', 'Microsoft YaHei', system-ui, -apple-system,
  BlinkMacSystemFont, 'Segoe UI', sans-serif
  ```
- Windows 上 **Microsoft YaHei 排在 Segoe UI 之前**。Windows 上若没有安装 Inter/PingFang，中文必然落到 YaHei，而拉丁字母也会因为 YaHei 排在 Segoe UI 之前而先落到 YaHei。实际 CDP 检查显示，当前页面的 `h2`、侧栏导航项字体均为 **Microsoft YaHei**，并非 Inter。
- 等宽栈为 `JetBrains Mono / Fira Code / SF Mono / ui-monospace / …`；Windows 上若未装 JetBrains Mono/Fira Code，只能回落到 Consolas，削弱了 `.kbd-cap`、代码块、章节号的"极客感"。
- 衬线栈 `Georgia / Source Han Serif SC / Noto Serif SC / Songti SC / serif` 不含 Windows 常见的 `SimSun / STSong / NSimSun`。未安装 Source Han/Noto Serif 的 Windows 会直接落到浏览器默认衬线（通常为 SimSun），观感与"编辑部杂志风"目标偏离。

### 建议

1. **不依赖网络 CDN**（本地优先）：可选方案 A——引入 `@fontsource-variable/inter` 与 `@fontsource-variable/jetbrains-mono`（仅拉丁，体积可控）；方案 B——不打包，改用稳健的系统栈。中文不强行打包整包 Noto Sans SC。
2. 即使不打包，也应重排系统栈，让**拉丁优先系统 UI 字体，中文再回落**：
   ```css
   --font-ui:
     'Inter', 'Segoe UI Variable Text', 'Segoe UI', -apple-system, BlinkMacSystemFont,
     'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Microsoft YaHei',
     'Noto Sans SC', 'Noto Sans CJK SC', sans-serif;
   ```
3. 衬线补全：`Georgia, 'Source Han Serif SC', 'Noto Serif CJK SC', 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif`。若用打包 Inter 的衬线模式，可另配 `Newsreader`/`Source Serif 4` 作为拉丁衬线（需自托管）。
4. 等宽补全：`'JetBrains Mono', 'Cascadia Code', 'Cascadia Mono', 'SF Mono', ui-monospace, Consolas, monospace`。

**验收**：Windows Edge 下拉丁显示 Inter（或 Segoe UI Variable），中文显示 Microsoft YaHei UI；`.cm-editor`、`.md-preview`、`.kbd-cap` 实际字体可在 DevTools 中分别看到对应字体族。

---

## 2. 字号碎片化：32 种字号，没有 Typographic Scale（P0/P1）

### 数据

| 指标 | 数量 |
| --- | --- |
| 组件中 `text-[Npx]` 出现次数 | **803** |
| 不同字号 | **32 种**（8 → 50px，几乎每 0.5–1px 一档） |
| 9–10.5px 用法 | **294 处**（其中 10.5px 一项就有 175 处） |
| `text-[Npx]` 最多的文件 | settings 78、contacts 64、bookmark-tools-dialogs 55、tasks 54、showcase 46、notes-explorer-rail 42、assets 39 |

当前常见字号：`10 / 10.5 / 11 / 11.5 / 12 / 12.5 / 13 / 13.5 / 14.5 / 15.5` 同时存在。  
**页面标题也不统一**：Dashboard/Insights/Contacts/Settings 为 22→26px，Notes Home 为 26→32px，Bookmarks 21→24px，Stickies 20px，Tasks 18→21px，Showcase Hero 30→42→50px。视觉上它们不是同一套层级。

### 问题

- 半像素字号在 100%/125% Windows 缩放、ClearType 下容易产生**笔画粗细不匀、字面模糊**，中文尤甚。
- 相邻层级只有 0.5–1px 差异，无法形成清晰的高低层级，只增加"噪点"。
- 32 种字号意味着改一次字体风格要改数百处，主题切换和字体预览（真实字体大小）难以保证一致。

### 建议：收口为 8 级字号 Token

在 `@theme` 中定义 `--text-*` 或自定义语义类（如 `.t-display` / `.t-h1` / `.t-title` / `.t-body` / `.t-label` / `.t-meta` / `.t-micro`），逐步替代裸 `text-[Npx]`。推荐：

| 用途 | 字号/行高 | 字重 | 备注 |
| --- | --- | --- | --- |
| Display（首页/花园 Hero） | 30/36（mobile 24/30） | 600–700 | 中文可加 0 字距 |
| Page Title（工作台页标题） | 26/34 | 600 | 所有工作台统一 |
| Section / Panel Title | 16/24 | 600 | 卡片/面板标题 |
| Card / Rail Title | 13.5/20（或 14/20） | 600 | 目录树/列表主标题 |
| UI Body | 13/20 | 400–500 | 表单、按钮、菜单、正文 |
| Small / Label | 12/18 | 500 | 次级控件、标签 |
| Meta | 11/16 | 500 | 说明、时间、计数 |
| Micro | 10/14；**中文最低 11/16** | 500–550 | 仅用于纯拉丁/数字或 `.kbd-cap`；中文不要 10px |

**验收**：除 Showcase/幻灯片等少数特例外，`text-[Npx]` 降至 < 100 处；字号种类 ≤ 10 种；所有中文说明文字 ≥ 11px。

---

## 3. 中文小字与对比度：当前最影响可读性的问题（P0）

### 数据

- 9–10.5px 用法共 **294 处**；`text-muted-foreground` 与 9–10.5px 同行出现 **231 处**（按行统计）。
- 对已偏灰的 `muted-foreground` 再加透明度非常普遍：`/50` 18 处、`/60` 36 处、`/70` 54 处，另有 `/30`–`/45` 若干。
- 以当前主题为例：
  - Linear Dark：`--muted-foreground #8a8f98` on `#08090a`，全不透明度对比度 **6.13:1**（合格）；但 `/70` 降到 **3.50:1**，`/50` 仅 **2.31:1**。
  - Warm Paper：`--muted-foreground #7d6f5c` on `#faf6ef`，全不透明度 **4.53:1**（刚好擦线）；`/70` 只有 **2.64:1**，`/50` 只有 **1.94:1**。
- 典型受害者：卡片底栏时间/坐标、筛选提示、"默认私密 · 仅本机"、tag 胶囊的计数、键盘快捷键提示、notes/stickies 的状态栏和说明文案。用户截图里"拖动顶部色带移动…"、"默认私密"等文本已经明显偏淡。

### 建议

1. **信息性文本不允许再套透明度**：改用明确的语义 token（`--text-secondary`、`--text-tertiary`）并把对比度做到 ≥ 4.5:1。透明度只用于图标、分隔线、装饰性 hover。
2. 中文说明文字下限从 10px 提到 **11px**，核心辅助说明建议 **12px**；`muted-foreground` 的亮色主题可再加深半档。
3. 不要用 `font-size` 越小、颜色越淡来同时表达"次要"——保留字号、用字重/颜色差异表达层级。

---

## 4. 字重与层级：需要明确的 4 档字重（P1）

- 统计：`font-medium` 211 次、`font-semibold` 125 次、`font-bold` 只有 1 次；几乎没有明确 400/500/600/700 体系。
- 在 Windows + Microsoft YaHei 环境，系统通常只有 Regular/Bold，`font-weight: 600` 依赖合成或映射到 Bold，容易让标题显脏、字面变粗；`.md-preview` 还使用 `font-weight: 680`，`.kbd-cap` 使用 `550`——这些半档字重只有在可变字体下才真正生效。
- 多数工作台页标题是 `font-semibold`，而设计规范要求 Hero 用 `font-bold`；实际字重层级偏平。

**建议**：固定 400（Body）/ 500（Label、导航、按钮）/ 600（Title、Card Title）/ 700（Display、Hero、强调）；仅在打包可变字体后使用 550–680 等中间值。中文标题优先用字号 + 颜色区分，避免靠合成粗体。

---

## 5. 编辑区、预览区与衬线字体：三套字号没有对齐（P0）

| 位置 | 现状 |
| --- | --- |
| CodeMirror 编辑器 | `.orbit-editor .cm-editor`：15.5px / line-height 1.82 |
| Markdown 预览（CSS 基础） | `.md-preview`：15.5px / 1.82 |
| 笔记视图传入的预览类 | `text-[14.5px] leading-7`（实际覆盖为 14.5px / 28px） |
| 设计规范 | 笔记预览 `14.5px / 28px`；幻灯片 17px |

结果：**同一篇笔记在编辑器与预览的字号和行高不同**，分屏/切换时会有轻微"重排/跳动"。另外：

- `.md-preview` 的标题固定 `font-family: var(--font-content-sans)`，而正文用 `--content-font`——切到 serif 时，正文变衬线、标题仍 sans（或反过来在 editor 里标题也变 serif），语义不统一。
- `.md-preview` 的基础 `15.5px` 与规范 `14.5px` 冲突，实际只靠组件上的 Tailwind 覆盖，容易在别的调用方漏掉。

**建议**：定一个"阅读正文" Token（例如 14.5/28 或 15/28），让 `.cm-editor`、`.md-preview`、幻灯片（17px）都由同一个变量派生；标题字体跟随内容字体或明确声明为"展示字体"，并在 README/规范里写清。

---

## 6. 全局字体切换的作用域需要决定（P1）

- 代码里 `[data-font]` 只改变 `--content-font`，而 `body` 使用固定的 `--font-stack`；Settings 里也写的是"正文字体"。
- 因此切换到 serif/mono 只影响 Markdown 编辑/预览/内容区，导航、按钮、侧栏**保持不变**；设计规范第 3.1 节则表述为"3 档全局切换"。

**建议**：明确产品意图。
- 如果只切换内容：保留行为，规范改成"内容字体"，并在切换器预览中展示"标题 + 正文"的实际效果；
- 如果确实要全局：把 `--font-stack` 也接入 `[data-font]`，但需额外验证侧栏/按钮在衬线/等宽下的可用性。

当前 serif 栈的 Windows 兜底也需补齐（见 §1）。

---

## 7. 字距：中文标题不应滥用负字距（P1）

- 全站有 34 处 `tracking-tight` / 负字距；当前 Dashboard `h2` 的计算值约为 `26px` 字号、`-0.65px` 字距。
- 负字距对 Inter 等拉丁展示字体有效，但中文汉字本身是方形字面，过度负字距会让笔画粘连、标题显脏。

**建议**：仅对拉丁/数字展示标题使用负字距；含中文的标题统一 `letter-spacing: 0`（或极小的 0.01em 正向）；可用 `:lang(zh)`/内容语言判断或单独的 `.t-display-latin`。

---

## 8. 非字体类界面问题（简要，按影响排序）

1. **命中区域偏小**：便利贴卡片标题栏的 6 个动作按钮为 20×24px，6 色圆点只有 10px；需求/规范要求 `size-6`（24px）且卡宽最低 210px。建议扩大透明点击区域（视觉仍保持小图标），至少 24×24px；移动端/触屏至少 32px。
2. **页面标题层级不统一**（见 §2）；建议所有工作台使用同一 Page Title 组件，减少每页各自 18–26px 的手写样式。
3. **装饰/信息文字区分不够**：大量灰字 + 透明度既承担装饰又承担信息；按 §3 分层后，信息用实色，装饰用透明度。
4. **文案密度偏高**：便利贴页副标题、任务页提示、目录页副说明等长句占用了首屏高度；可把解释性文案收进 tooltip/帮助，不牺牲桌面画布空间。
5. **编辑部风格与工具 UI 的字体语言需要桥接**：Showcase 的衬线大标题很好，但需可靠衬线回退（§1）与最大阅读宽度控制（当前正文在 1440 宽屏上偏长，建议 limit 到 72–80ch 或按 3 档宽度变量缩放）。
6. **元信息必须始终是数字等宽**：多数 `#chapter`、`YYYY-MM-DD`、快捷键已用 `font-mono tabular-nums`，继续保持；新用法的计数/坐标（如便利贴坐标）也建议统一使用等宽数字。

---

## 9. 建议的落地顺序

### P0（先做，收益最大，改动集中）
- [x] 重排 UI/内容/衬线/等宽字体栈并补 Windows 回退（本轮采用系统栈方案，未打包 Web Font）。
- [x] 提高信息性 `muted` 文本的实色对比度，移除 `/50`–`/80` 的文本透明度，并加深 5 套亮色主题的 `--muted-foreground`。
- [x] 中文微文案最低 11px；编辑区与预览统一为 14.5px / 28px；幻灯片舞台 17px。
- [x] 去掉 `font-weight: 550/650/680`，收敛为 500/600/700。
- [x] 中文标题取消负字距（CSS 级对 `html[lang='zh-CN']` 下的 h1–h6 置零）。

### P1（建立系统，随后分批迁移）
- [ ] 建立 8 级 Typographic Tokens/语义类（Display、Page Title、Section、Card Title、Body、Label、Meta、Micro）。
- [ ] 统一所有工作台的 Page Title 样式（26/34、600）。
- [ ] 明确字体切换是"内容"还是"全局"，并与规范对齐。
- [ ] 先迁移高频文件：globals、shell/sidebar、notes、tasks、settings、showcase。

### P2（抛光）
- [ ] 扩大 20px 图标按钮与 10px 色点的命中区域。
- [ ] 缩减首屏说明性长句；核对 Showcase 行宽与中文字距。
- [ ] 字体度量回归：1440×900 与 125%/150% 缩放下截图核验；补充字体回退与中文微字号的自动化检查（可静态 grep）。

---

## 10. 评审边界

- 本文 §2–§7 的统计数据是 P0 实施前的审计基线；部分代码示例/描述（如 550/680 字重、15.5px 阅读字号）已在 P0 中修正。
- 未执行生产构建；问题定位基于当前 Windows dev server（Edge）+ 源码静态统计。
- 现有功能验证基线（`check`、`tsc`、Node 测试）保持通过。

## 11. P0 实施记录（2026-12-30）

### 已完成

| 项 | 结果 |
| --- | --- |
| 字体栈 | UI/正文栈改为 `Inter → Segoe UI Variable Text → Segoe UI → … → PingFang SC → Microsoft YaHei UI`；serif 增加 `Noto Serif CJK SC / STSong / SimSun`；mono 增加 `Cascadia Code / Cascadia Mono`。Windows Edge 实测：中文标题实际字体从 **Microsoft YaHei → Microsoft YaHei UI**，拉丁品牌字从 YaHei → **Segoe UI Variable**。 |
| 中文小字 | 全站 JSX 中 8–10.5px 的 `text-[Npx]` 已清零，统一提升至 11px；`text-[11px]` 现约 438 处。 |
| 对比度 | `text-muted-foreground/50`–`/80` 全部移除（0 处）；亮色主题 muted 基色加深（linear-light/daylight `#5f6877`、warm-paper `#6f6251`、matcha-sage `#52675f`、rose-dawn `#7c616a`），全不透明时 5 套亮色对比度达 5.0–5.5:1。 |
| 阅读字号 | `.cm-editor` 与 `.md-preview` 统一为 14.5px / 1.93（≈28px）；笔记视图不再出现编辑器 15.5 / 预览 14.5 的错位；幻灯片主舞台为 17px。 |
| 标题字体 | `.md-preview` 标题改为继承 `--content-font`，不再固定 sans。 |
| 字重 | CSS 中仅保留 500 / 600 / 700；移除 550 / 650 / 680。 |
| 中文标题字距 | `html[lang='zh-CN']` 下 h1–h6 `letter-spacing: 0`；笔记标题输入框、目录标题、系列标题等同步清理 `tracking-tight`。 |

### 验证

- Windows Edge（1440×900）实际加载 focus / notes（编辑+预览）/ tasks / settings / stickies / contacts / showcase；页面无 console/page error。
- 实测编辑器 14.5px / 27.985px，预览 14.5px / 27.985px；`.md-preview h1` 600、letter-spacing normal。
- `node scripts/check-imports.mjs`：134 个文件 0 错误 0 告警；`npx tsc --noEmit` 通过；`node --test tests/` 63 个用例全部通过。

### 仍待做（未在本次 P0 范围）

- 建立完整的 Typographic Tokens，迁移剩余 11.5/12.5/13.5 等半像素字号与工作台页面标题的 18–50px 差异（P1）。
- 明确"正文字体"切换是否要变成全局 UI 字体；当前仍只作用于内容区（P1）。
- 真正的品牌字体打包（Inter Variable / JetBrains Mono）仍未做；目前使用系统回退。若要跨机器一致的 Linear 风格，需要本地逐字体文件自托管（不走网络 CDN）。
- 扩大 20×24px 的便利贴动作按钮、10px 色点的命中区域；收敛首屏说明性长句（P2）。

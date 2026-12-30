/** Built-in high-value note templates. `{{date}}` and `{{title}}` are replaced on insert. */

export const NOTE_TEMPLATES = [
  {
    id: 'daily',
    name: '每日日记',
    description: '今日重点、进展、随想与明日计划',
    icon: 'sun',
    category: 'daily',
    tags: ['daily'],
    body: `# {{title}}

> {{date}} · 今日一句：保持专注，做最重要的一件事。

## 🎯 今日重点
- [ ] 

## 📈 进展
- 

## 💡 灵感与随想
- 

## 🔗 关联
- 

## 🌙 明日计划
- 
`,
  },
  {
    id: 'meeting',
    name: '会议纪要',
    description: '议题、结论、行动项与负责人',
    icon: 'users',
    category: 'work',
    tags: ['meeting'],
    body: `# {{title}}

- **日期**：{{date}}
- **参会人**：
- **主持人**：
- **记录人**：

## 会议目标


## 议题与讨论
### 1. 

## 结论与决策
- 

## 行动项
| 事项 | 负责人 | 截止日期 | 状态 |
| --- | --- | --- | --- |
|  |  |  | 待办 |

## 待跟进问题
- 
`,
  },
  {
    id: 'adr',
    name: '架构决策记录（ADR）',
    description: '背景、候选方案、决策与后果',
    icon: 'git-branch',
    category: 'engineering',
    tags: ['adr', 'architecture'],
    body: `# ADR-000 · {{title}}

- **状态**：提议 / 已接受 / 已废弃 / 被取代
- **日期**：{{date}}
- **决策者**：

## 背景与问题陈述


## 决策驱动因素
- 

## 候选方案
### 方案 A
- 优点：
- 缺点：

### 方案 B
- 优点：
- 缺点：

## 决策
我们决定采用……，因为……

## 后果
### 正面
- 
### 负面 / 风险
- 

## 实施与验证
- 
`,
  },
  {
    id: 'postmortem',
    name: '故障复盘（Postmortem）',
    description: '时间线、根因、影响与改进措施',
    icon: 'siren',
    category: 'engineering',
    tags: ['postmortem', 'incident'],
    body: `# {{title}}

- **事故等级**：P0 / P1 / P2
- **发生时间**：{{date}}
- **持续时长**：
- **影响范围**：
- **当前状态**：已恢复

## 一句话摘要


## 影响
- 受影响服务：
- 受影响用户 / 业务：
- 数据一致性影响：

## 时间线（UTC+8）
| 时间 | 事件 |
| --- | --- |
|  | 发现异常 |
|  | 开始排查 |
|  | 恢复服务 |
|  | 确认恢复 |

## 根因分析
### 直接原因
- 

### 深层原因
- 

### 为什么没有提前发现？
- 

## 改进措施
| 措施 | 负责人 | 截止日期 | 任务 ID |
| --- | --- | --- | --- |
|  |  |  |  |

## 经验教训
- 做对了什么：
- 哪里可以更快：
`,
  },
  {
    id: 'brag',
    name: 'Brag Doc · 个人成就档案',
    description: '记录成果、影响与外部反馈，支撑晋升与复盘',
    icon: 'trophy',
    category: 'career',
    tags: ['brag-doc', 'career'],
    body: `# {{title}}

> {{date}} · 记录你的影响力，而不仅仅是做过的事。

## 本周期主题


## 关键成果
### 成果 1 · 
- **问题**：
- **我做了什么**：
- **量化影响**：
- **协作方**：
- **证据 / 链接**：

### 成果 2 · 
- **问题**：
- **我做了什么**：
- **量化影响**：

## 获得的反馈
> “……” —— 来自

## 能力成长
- 

## 下一步
- 
`,
  },
  {
    id: 'server-asset',
    name: '服务器与环境资产档案',
    description: '主机、服务、依赖与应急信息',
    icon: 'server',
    category: 'engineering',
    tags: ['runbook', 'infra'],
    body: `# {{title}}

- **环境**：prod / staging / dev
- **负责人**：
- **最后核对日期**：{{date}}

## 主机信息
| 主机名 | IP | 规格 | 用途 | 负责人 |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## 部署单元
| 服务 | 版本 | 部署方式 | 端口 | 健康检查 |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## 依赖与中间件
- 数据库：
- 缓存：
- 消息队列：
- 外部依赖：

## 访问与凭据
> 仅记录凭据存放位置，切勿在笔记中写入密钥明文。

- 堡垒机 / VPN：
- 密钥托管：

## 监控与告警
- 看板：
- 告警规则：
- 值班群：

## 应急预案
1. 重启顺序：
2. 回滚方式：
3. 升级路径：
`,
  },
  {
    id: 'tech-design',
    name: '技术设计文档',
    description: '目标、非目标、方案、接口与测试计划',
    icon: 'file-code-2',
    category: 'engineering',
    tags: ['design', 'engineering'],
    body: `# {{title}}

- **作者**：
- **评审人**：
- **状态**：草稿 / 评审中 / 已批准
- **日期**：{{date}}

## 1. 背景与问题


## 2. 目标
- 

## 2.1 非目标
- 

## 3. 约束与假设
- 

## 4. 方案概览
> 用一张 Mermaid 图说清楚数据流。

\`\`\`mermaid
flowchart LR
  A[Client] --> B[API]
  B --> C[(Storage)]
\`\`\`

## 5. 详细设计
### 5.1 数据模型
### 5.2 接口契约
### 5.3 关键流程
### 5.4 失败与降级

## 6. 备选方案比较
| 方案 | 优点 | 缺点 | 结论 |
| --- | --- | --- | --- |
| A |  |  |  |
| B |  |  |  |

## 7. 安全与隐私
- 

## 8. 性能与容量
- 

## 9. 测试计划
- 单元测试：
- 集成测试：
- 端到端验证：

## 10. 上线与回滚
- 
`,
  },
  {
    id: 'reading',
    name: '读书 / 文章笔记',
    description: '核心观点、摘录与行动启发',
    icon: 'book-open',
    category: 'reading',
    tags: ['reading'],
    body: `# {{title}}

- **作者 / 来源**：
- **类型**：书 / 文章 / 论文 / 演讲
- **阅读日期**：{{date}}
- **评分**：⭐⭐⭐⭐⭐

## 一句话总结


## 核心观点
1. 
2. 
3. 

## 精彩摘录
> 

## 我的思考
- 同意：
- 质疑：
- 联想到：

## 可以立刻做的事
- [ ] 
`,
  },
  {
    id: 'weekly',
    name: '周报 / 周复盘',
    description: '本周成果、风险与下周计划',
    icon: 'calendar-range',
    category: 'work',
    tags: ['weekly', 'review'],
    body: `# {{title}}

> 周期：{{date}} 所在周

## 本周概览
- 三件最重要的事：
  1. 
  2. 
  3. 

## 已完成
- 

## 进行中
- 

## 风险与阻塞
| 风险 | 影响 | 应对 | 需要谁支持 |
| --- | --- | --- | --- |
|  |  |  |  |

## 数据 / 指标
- 

## 下周计划
- [ ] 
- [ ] 

## 思考与成长
- 
`,
  },
];

export function renderTemplate(template, { title = '未命名笔记', date = new Date() } = {}) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return String(template.body || '')
    .replaceAll('{{title}}', title)
    .replaceAll('{{date}}', `${y}-${m}-${d}`);
}

export function templateById(id) {
  return NOTE_TEMPLATES.find((t) => t.id === id) || null;
}

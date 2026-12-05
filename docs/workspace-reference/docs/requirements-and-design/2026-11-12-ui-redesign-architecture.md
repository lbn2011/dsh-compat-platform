# DSH 插件生态系统 UI 重设计架构

**版本**：0.1.0-draft.1  
**日期**：2026-11-12  
**状态**：设计中

## 1. 设计目标

基于现有 dsh-compat-platform diagnostics-ui 的稳健架构，扩展为完整的插件生态系统管理界面：

1. **保持现有优势**：
   - 纯函数渲染的自包含页面（无构建步骤）
   - 内联 CSS + 内联 script（shipped bytes = executed bytes）
   - 严格的 CSP 策略
   - textContent everywhere（防 XSS）
   - 深色/浅色主题自动切换

2. **新增界面层**：
   - 冲突检测与修复界面（D4 交互式 GUI）
   - Patch 来源追踪与审批界面（Layer 3）
   - 插件依赖关系可视化（Layer Attribution）
   - DOM 快照查看器（E1 测试场）
   - 实时冲突探测仪表板（A1 运行时监控）

3. **设计原则**：
   - **渐进式增强**：从只读展示 → 交互操作 → 实时监控
   - **零外部依赖**：继承现有 no-dependencies 约束
   - **同源策略**：所有 API 都在 webServer 上注册
   - **多语言支持**：中文主体 + 机器词汇双语标注

---

## 2. 架构层次

### 2.1 现有架构（保持）

```
packages/host/
├── src/
│   ├── index.js          # cordis plugin 入口
│   ├── page.js           # 489行纯函数渲染 HTML
│   ├── envelope.js       # envelope 读取与校验
│   └── client.js         # 客户端 Slot 注册（iframe 嵌入）
└── tests/
    ├── gui.test.js       # HTTP 层测试（15项）
    └── client.test.js    # 客户端模块测试（7项）
```

**职责边界**：
- **只读展示**：显示一份已存在的 envelope 文件
- **不做分析**：不运行 analyzer，不加载插件
- **不写数据**：完全只读，无修改操作

### 2.2 新增架构（扩展）

```
packages/host/
├── src/
│   ├── routes/
│   │   ├── diagnostics.js       # 现有诊断页面（重构）
│   │   ├── conflict-detect.js   # 冲突检测 API + 页面
│   │   ├── patch-manager.js     # Patch 审批与追踪 API
│   │   ├── layer-attribution.js # Layer Attribution API
│   │   ├── page-snapshot.js     # DOM 快照 API（E1）
│   │   └── frontend-log.js      # WebSocket 前端日志收集
│   ├── pages/
│   │   ├── conflict-detect.js   # 冲突检测页面渲染器
│   │   ├── patch-manager.js     # Patch 管理页面渲染器
│   │   ├── layer-view.js        # Layer Attribution 可视化
│   │   └── snapshot-viewer.js   # DOM 快照查看器
│   ├── shared/
│   │   ├── render-utils.js      # 共享渲染工具（el/rows/codes）
│   │   ├── theme.js             # 主题 CSS 变量（统一调色板）
│   │   └── i18n.js              # 双语词汇表（中文 + 机器词）
│   └── client/
│       ├── diagnostics.js       # 现有客户端（保持）
│       ├── conflict-panel.js    # 冲突检测面板
│       ├── patch-panel.js       # Patch 管理面板
│       └── layer-panel.js       # Layer Attribution 面板
└── tests/
    ├── routes/                  # 各路由 HTTP 测试
    ├── pages/                   # 各页面渲染测试
    └── client/                  # 客户端模块测试
```

---

## 3. 路由设计

### 3.1 现有路由（保持）

| 路由 | 方法 | 响应 |
|-----|------|------|
| `/compat-diagnostics` | GET | 诊断页面 HTML |
| `/compat-diagnostics/envelope` | GET | envelope JSON + sha256 header |

### 3.2 新增路由（扩展）

#### A1 冲突检测路由

```
GET  /compat-diagnostics/conflict-detect       # 冲突检测页面
GET  /compat-diagnostics/conflict-state        # 当前冲突状态 JSON
POST /compat-diagnostics/conflict-resolve      # 提交冲突解决方案
```

**响应格式**（`/conflict-state`）：
```json
{
  "timestamp": "2026-11-12T03:19:00+08:00",
  "conflicts": [
    {
      "id": "c1-dup-service-llm",
      "type": "C2",
      "severity": "blocker",
      "message": "service 'llm' has been registered at plugin-a",
      "owners": ["plugin-a@1.0.0", "plugin-b@2.1.0"],
      "resolutionStrategies": [
        { "action": "isolate", "target": "plugin-b", "description": "隔离 plugin-b，让它使用影子副本" },
        { "action": "disable", "target": "plugin-b", "description": "禁用 plugin-b" }
      ]
    }
  ],
  "occupancyTable": {
    "service": { "llm": {"owner": "plugin-a", "uid": "..."}, ... },
    "tool": { ... },
    "slot": { ... }
  }
}
```

#### D1 Layer Attribution 路由

```
GET /compat-diagnostics/layer-attribution      # Layer 视图页面
GET /compat-diagnostics/layer-map              # rowId → layer 映射 JSON
```

**响应格式**（`/layer-map`）：
```json
{
  "entries": [
    {
      "rowId": "my-plugin:my-tool",
      "layer": "profile",
      "source": "/home/user/.dsh/cordis.patch.yml",
      "line": 42,
      "disabled": false
    }
  ],
  "layers": ["profile", "bundle", "home", "cli-patch"]
}
```

#### Layer 3 Patch 管理路由

```
GET  /compat-diagnostics/patch-manager         # Patch 管理页面
GET  /compat-diagnostics/patch-list            # 已安装 Patch 列表 JSON
POST /compat-diagnostics/patch-approve         # 审批待定 Patch
POST /compat-diagnostics/patch-remove          # 移除已安装 Patch
```

**响应格式**（`/patch-list`）：
```json
{
  "installed": [
    {
      "id": "patch-abc123",
      "source": "my-plugin@1.0.0",
      "type": "replace",
      "target": "plugin-manager",
      "approved": true,
      "timestamp": "2026-11-11T15:30:00+08:00"
    }
  ],
  "pending": [
    {
      "id": "patch-def456",
      "source": "another-plugin@2.0.0",
      "type": "insert",
      "summary": "在 plugin-manager 前插入权限检查",
      "requiresApproval": true
    }
  ]
}
```

#### E1 DOM 快照 & 前端日志路由

```
GET /api/page-snapshot                         # 当前页面 DOM 快照 JSON
WS  /api/frontend-log                          # WebSocket 前端日志流
GET /compat-diagnostics/snapshot-viewer        # DOM 快照查看器页面
```

**响应格式**（`/api/page-snapshot`）：
```json
{
  "timestamp": "2026-11-12T03:19:00+08:00",
  "url": "http://127.0.0.1:3080/",
  "title": "DeepSeek Harness",
  "dom": {
    "html": "<!doctype html>...",
    "serialized": "<div id='root'>...</div>",
    "stats": {
      "nodes": 5432,
      "depth": 15,
      "size": 256789
    }
  },
  "viewport": {
    "width": 1920,
    "height": 1080,
    "devicePixelRatio": 2
  }
}
```

---

## 4. 页面设计

### 4.1 设计语言（Design Sense）

继承现有 page.js 的设计，应用 design_sense 的渐进式增强：

#### 调色板（Tonal Ladder）

```css
:root {
  /* 5层表面，从近黑到中灰 */
  --surface-0: #05070C;   /* 3% lightness，深青蓝底 */
  --surface-1: #0A0D12;   /* 6%，主背景 */
  --surface-2: #0F131C;   /* 9%，卡片 */
  --surface-3: #161D2B;   /* 12%，浮起元素 */
  --surface-4: #1E2636;   /* 15%，最亮表面 */
  
  /* 语义色 */
  --ink: #e8e8f0;         /* 主文本 */
  --ink-soft: #a8a8bb;    /* 次要文本 */
  --ink-faint: #767688;   /* 暗示文本 */
  
  /* 强调色（单一高饱和度） */
  --accent: #38BDF8;      /* 青色，数据主题 */
  --accent-dim: #1e7a9f;  /* 辅助 */
  
  /* 语义状态 */
  --warn: #e0b850;
  --warn-bg: #302916;
  --bad: #ff8b8b;
  --bad-bg: #331c1c;
  --good: #6EE7B7;        /* 翠绿，仅用于明确成功 */
  --good-bg: #1a3328;
}

@media (prefers-color-scheme: light) {
  :root {
    --surface-0: #fafbfc;
    --surface-1: #f6f7fb;
    --surface-2: #ffffff;
    --surface-3: #f1f2f6;
    --surface-4: #e8e9ef;
    --ink: #1b1b20;
    --ink-soft: #5a5a68;
    --ink-faint: #8a8a99;
    --accent: #2d93cc;
    --accent-dim: #5ab3e8;
    /* ... */
  }
}
```

#### 排版（Fluid Scale）

```css
:root {
  /* 字体族变量 */
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI",
               "Noto Sans CJK SC", "PingFang SC", system-ui, sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  
  /* 流体尺寸 */
  --text-xs: clamp(0.72rem, 0.7rem + 0.1vw, 0.78rem);
  --text-sm: clamp(0.82rem, 0.8rem + 0.1vw, 0.9rem);
  --text-base: clamp(0.95rem, 0.93rem + 0.1vw, 1rem);
  --text-lg: clamp(1.1rem, 1.05rem + 0.25vw, 1.25rem);
  --text-xl: clamp(1.35rem, 1.25rem + 0.5vw, 1.75rem);
  
  /* 行高 */
  --lh-tight: 1.35;
  --lh-base: 1.65;
  --lh-loose: 1.85;
  
  /* 字距 */
  --tracking-tight: -0.02em;
  --tracking-base: 0;
  --tracking-wide: 0.05em;
}

body {
  font-family: var(--font-sans);
  font-size: var(--text-base);
  line-height: var(--lh-base);
}

h1 {
  font-size: var(--text-xl);
  letter-spacing: var(--tracking-tight);
  line-height: var(--lh-tight);
}

code, pre {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}
```

#### 布局（Grid First）

```css
/* 主网格：页面框架 */
.page-grid {
  display: grid;
  grid-template-columns: minmax(16rem, 20rem) 1fr;
  gap: 2rem;
  max-width: 90rem;
  margin: 0 auto;
}

/* 卡片网格：响应式卡片布局 */
.card-grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
}

/* 行网格：表单式键值对 */
.row-grid {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.5rem 1.5rem;
}
```

#### 组件（Tokenized）

```css
:root {
  /* 间距 tokens */
  --space-xs: 0.25rem;
  --space-sm: 0.5rem;
  --space-md: 1rem;
  --space-lg: 1.5rem;
  --space-xl: 2rem;
  
  /* 圆角 tokens */
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-full: 999px;
  
  /* 阴影 tokens */
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.08);
  --shadow-md: 0 2px 8px rgba(0, 0, 0, 0.12);
  --shadow-lg: 0 6px 20px rgba(0, 0, 0, 0.15);
}

.card {
  background: var(--surface-2);
  border: 1px solid var(--surface-3);
  border-radius: var(--radius-lg);
  padding: var(--space-lg);
  box-shadow: var(--shadow-md);
}

.btn {
  padding: var(--space-sm) var(--space-lg);
  border-radius: var(--radius-full);  /* pill shape */
  font-size: var(--text-sm);
  font-weight: 600;
  border: none;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-primary {
  background: var(--accent);
  color: var(--surface-0);
}

.btn-primary:hover {
  background: var(--accent-dim);
  box-shadow: var(--shadow-lg);
}

.avatar {
  width: 2rem;
  height: 2rem;
  border-radius: 50%;  /* circle */
  background: var(--surface-3);
}
```

### 4.2 冲突检测页面（Conflict Detect）

**URL**：`/compat-diagnostics/conflict-detect`

**布局**：

```
┌─────────────────────────────────────────────────────────┐
│ 冲突检测 · 实时监控                              [刷新] │
│ 本页显示当前活跃的插件冲突。冲突信息来自运行时监听器。│
├─────────────────────────────────────────────────────────┤
│ 当前状态：                                              │
│ ┌───────────────────────────────────────────────────┐ │
│ │ ✅ 无活跃冲突  ·  最后检查：03:19:00             │ │
│ │ 已加载插件：42  ·  监听事件：156                  │ │
│ └───────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────┤
│ 占用表（Occupancy Table）                       [折叠] │
│ ┌─────────────┬─────────────┬──────────────────────┐ │
│ │ 资源类型     │ 键           │ 所有者                │ │
│ ├─────────────┼─────────────┼──────────────────────┤ │
│ │ service     │ llm         │ plugin-a@1.0.0       │ │
│ │ service     │ fs          │ @dsh/host@0.2.2      │ │
│ │ tool        │ bash        │ @dsh/tools@0.2.2     │ │
│ │ slot        │ settings.se…│ plugin-ui@2.0.0      │ │
│ └─────────────┴─────────────┴──────────────────────┘ │
├─────────────────────────────────────────────────────────┤
│ 冲突历史（最近 10 条）                          [清除] │
│ ┌─────────────────────────────────────────────────┐   │
│ │ 🟠 C2: duplicate service 'llm'               ⏱️ 2m│ │
│ │ 所有者：plugin-a, plugin-b                       │   │
│ │ 解决：已通过 isolate 隔离 plugin-b              │   │
│ │ [查看详情]                                       │   │
│ └─────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

**交互**：
- **[刷新]**：调用 `GET /compat-diagnostics/conflict-state`
- **[查看详情]**：展开冲突详情（JSON 原始内容 + 解决策略列表）
- **[应用解决方案]**：`POST /compat-diagnostics/conflict-resolve` 提交

### 4.3 Patch 管理页面（Patch Manager）

**URL**：`/compat-diagnostics/patch-manager`

**布局**：

```
┌─────────────────────────────────────────────────────────┐
│ Patch 管理 · 配置层扩展                         [帮助] │
│ 管理插件声明的 cordis.patch.yml 修改。              │
├─────────────────────────────────────────────────────────┤
│ 待审批 Patch (1)                                        │
│ ┌─────────────────────────────────────────────────┐   │
│ │ 🟡 another-plugin@2.0.0                          │   │
│ │ 类型：insert  ·  目标：plugin-manager 前        │   │
│ │ 说明：在 plugin-manager 前插入权限检查          │   │
│ │ ┌────────────────────────────────────────────┐  │   │
│ │ │ YAML 预览：                                 │  │   │
│ │ │ - id: auth-check                            │  │   │
│ │ │   prepend: true                             │  │   │
│ │ │   ...                                       │  │   │
│ │ └────────────────────────────────────────────┘  │   │
│ │ [批准] [拒绝] [查看完整 Patch]                  │   │
│ └─────────────────────────────────────────────────┘   │
├─────────────────────────────────────────────────────────┤
│ 已安装 Patch (3)                                 [导出] │
│ ┌─────────────────────────────────────────────────┐   │
│ │ ✅ my-plugin@1.0.0  ·  replace: plugin-manager │   │
│ │ 来源：~/.dsh/cordis.patch.yml:42                │   │
│ │ 安装时间：2026-11-11 15:30                      │   │
│ │ [查看 Patch] [移除]                             │   │
│ └─────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

**交互**：
- **[批准]**：`POST /compat-diagnostics/patch-approve { id: "patch-def456", decision: "approve" }`
- **[拒绝]**：同上，`decision: "reject"`
- **[移除]**：`POST /compat-diagnostics/patch-remove { id: "patch-abc123" }`

### 4.4 Layer Attribution 可视化

**URL**：`/compat-diagnostics/layer-attribution`

**布局**：

```
┌─────────────────────────────────────────────────────────┐
│ 配置层次 · Layer Attribution                    [搜索] │
│ 追踪每个 rowId 来自哪一层配置。                     │
├─────────────────────────────────────────────────────────┤
│ 层次总览                                                │
│ ┌────────────────────────────────────────────────────┐ │
│ │ Layer 4: CLI Patch    ············· 0 条目         │ │
│ │ Layer 3: Home Patch   ████████████· 12 条目        │ │
│ │ Layer 2: Bundle       ██████······· 8 条目         │ │
│ │ Layer 1: Profile      ████████████████████ 25 条目 │ │
│ └────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────┤
│ 条目列表                                    [按层过滤] │
│ ┌─────────┬──────────────────┬────────────────────┐   │
│ │ rowId   │ Layer            │ 来源                │   │
│ ├─────────┼──────────────────┼────────────────────┤   │
│ │ plugin-a│ home             │ ~/.dsh/patch.yml:15│   │
│ │ :tool-x │                  │ [打开文件]         │   │
│ ├─────────┼──────────────────┼────────────────────┤   │
│ │ plugin-b│ profile          │ (embedded)         │   │
│ │ :svc-y  │                  │                    │   │
│ └─────────┴──────────────────┴────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

### 4.5 DOM 快照查看器

**URL**：`/compat-diagnostics/snapshot-viewer`

**布局**：

```
┌─────────────────────────────────────────────────────────┐
│ DOM 快照查看器 · 测试场                         [抓取] │
│ 查看当前 DSH 页面的 DOM 结构快照。                  │
├─────────────────────────────────────────────────────────┤
│ 快照信息                                                │
│ ┌────────────────────────────────────────────────────┐ │
│ │ URL：http://127.0.0.1:3080/                       │ │
│ │ 标题：DeepSeek Harness                             │ │
│ │ 时间：2026-11-12 03:19:00                          │ │
│ │ 节点数：5432  ·  深度：15  ·  大小：256 KB       │ │
│ └────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────┤
│ DOM 树（可折叠）                           [展开全部] │
│ ┌────────────────────────────────────────────────────┐ │
│ │ ▼ html                                             │ │
│ │   ▼ body                                           │ │
│ │     ▼ div#root                                     │ │
│ │       ▼ div.app-container                          │ │
│ │         ▸ header.top-bar                           │ │
│ │         ▸ main.content                             │ │
│ │         ▸ aside.sidebar                            │ │
│ └────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────┤
│ 原始 HTML                                       [复制] │
│ ┌────────────────────────────────────────────────────┐ │
│ │ <!doctype html>                                    │ │
│ │ <html lang="zh-CN">                                │ │
│ │ <head>...</head>                                   │ │
│ │ <body>...</body>                                   │ │
│ │ </html>                                            │ │
│ └────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

---

## 5. 客户端 Slot 集成

### 5.1 现有 Slot（保持）

```javascript
// src/client/diagnostics.js
ctx.slots.inject('settings.section', function () {
  return ctx.slots.register(
    {
      name: 'settings.section',
      id: 'compat-diagnostics',
      order: 200,
      label: function () { return '兼容性诊断' }
    },
    Panel  // iframe 嵌入 /compat-diagnostics
  )
})
```

### 5.2 新增 Slot（扩展）

```javascript
// src/client/conflict-panel.js
ctx.slots.inject('settings.section', function () {
  return ctx.slots.register(
    {
      name: 'settings.section',
      id: 'conflict-detect',
      order: 201,
      label: function () { return '冲突检测' }
    },
    ConflictPanel  // iframe 嵌入 /compat-diagnostics/conflict-detect
  )
})

// src/client/patch-panel.js
ctx.slots.inject('settings.section', function () {
  return ctx.slots.register(
    {
      name: 'settings.section',
      id: 'patch-manager',
      order: 202,
      label: function () { return 'Patch 管理' }
    },
    PatchPanel
  )
})

// src/client/layer-panel.js
ctx.slots.inject('settings.section', function () {
  return ctx.slots.register(
    {
      name: 'settings.section',
      id: 'layer-attribution',
      order: 203,
      label: function () { return '配置层次' }
    },
    LayerPanel
  )
})

// src/client/snapshot-panel.js
ctx.slots.inject('settings.section', function () {
  return ctx.slots.register(
    {
      name: 'settings.section',
      id: 'snapshot-viewer',
      order: 204,
      label: function () { return 'DOM 快照' }
    },
    SnapshotPanel
  )
})
```

---

## 6. 技术约束

### 6.1 保持（现有优势）

- ✅ **零外部依赖**：no npm packages, no bundler
- ✅ **纯函数渲染**：`function renderPage() { return "<!doctype html>..." }`
- ✅ **内联资源**：CSS + JS 都内联在 HTML 中
- ✅ **严格 CSP**：`default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'`
- ✅ **textContent only**：所有用户输入通过 `textContent` 渲染，防 XSS
- ✅ **shipped = executed**：代码库里的字节就是浏览器执行的字节

### 6.2 新增（交互能力）

- ⚠️ **状态管理**：轻量 state machine（纯 JS 闭包，无 React/Vue）
- ⚠️ **实时更新**：fetch polling（冲突检测）或 WebSocket（前端日志）
- ⚠️ **写操作**：POST 提交（Patch 审批、冲突解决）需 CSRF token

### 6.3 不允许

- ❌ **外部 CDN**：不依赖 unpkg/jsdelivr/cdnjs
- ❌ **构建步骤**：不使用 Vite/Webpack/Rollup/tsdown
- ❌ **第三方框架**：不引入 React/Vue/Svelte（现有 client.js 用 `require('react')` 是因为 DSH 核心已提供）
- ❌ **innerHTML**：禁止用 `innerHTML` 渲染任何动态内容

---

## 7. 测试策略

### 7.1 HTTP 层测试

每个新路由需要 3-5 个测试：

```javascript
// tests/routes/conflict-detect.test.js
test('GET /compat-diagnostics/conflict-detect returns 200 HTML', async (t) => {
  const response = await fakeCarrier.handler('/compat-diagnostics/conflict-detect', 'GET')
  assert.strictEqual(response.status, 200)
  assert.strictEqual(response.headers['content-type'], 'text/html; charset=utf-8')
  assert.ok(response.body.includes('冲突检测'))
})

test('GET /compat-diagnostics/conflict-state returns JSON occupancy table', async (t) => {
  // ...
})

test('POST /compat-diagnostics/conflict-resolve rejects invalid input', async (t) => {
  // ...
})
```

### 7.2 页面渲染测试

每个页面渲染器需要 2-4 个测试：

```javascript
// tests/pages/conflict-detect.test.js
test('renderConflictPage() includes occupancy table', (t) => {
  const html = renderConflictPage({ conflicts: [], occupancyTable: {...} })
  assert.ok(html.includes('<table'))
  assert.ok(html.includes('service'))
})

test('renderConflictPage() escapes user input via textContent', (t) => {
  const html = renderConflictPage({ conflicts: [{ message: '<script>alert(1)</script>' }] })
  assert.ok(!html.includes('<script>alert'))  // 必须被转义
})
```

### 7.3 客户端模块测试

每个客户端模块需要 1-2 个测试：

```javascript
// tests/client/conflict-panel.test.js
test('conflict-panel registers settings.section slot', (t) => {
  const module = loadClientModule('conflict-panel')
  assert.strictEqual(module.inject[0], 'slots')
  // mock ctx.slots, call module.apply, verify registration
})
```

---

## 8. 实施计划

### Phase 1：设计 token 落地（已完成，commit 8fc16aa）

- [x] 新建 `packages/host/src/shared/theme.js`（513行）：统一设计 token 与 CSS 变量
- [x] 新建 `packages/host/src/shared/render-utils.js`（245行）：共享 DOM 渲染工具（纯 textContent）
- [x] 新建 `packages/host/src/shared/i18n.js`（152行）：双语词汇表
- [x] `page.js` 应用新设计 token：5层表面 tonal ladder、流体排版、圆角几何、
      卡片 hover、footer 毛玻璃、page-eyebrow 标注条（+1048 -98）
- [x] 测试：22/22 仍通过

**重要修正（记录事实，勿再漂移）**：现有 `page.js` 的脚本必须保持**单文件自包含**
（内联 CSS + 内联 JS，无构建步骤），因此它**不能** `import` `shared/*`。
`shared/*` 是**宿主侧**模块，供**新增的服务端渲染页面**（冲突检测、Patch 管理等）
在生成 HTML 时复用。现有页面已内联同构的 token 与工具函数，两者需保持同步。

### Phase 2：冲突检测界面（3d）

- [ ] 实现 `routes/conflict-detect.js`（3 个路由）
- [ ] 实现 `pages/conflict-detect.js`（服务端渲染页面，复用 `shared/*`）
- [ ] 实现 `client/conflict-panel.js`（Slot 注册）
- [ ] 测试：HTTP 层 5 个 + 页面 3 个 + 客户端 2 个

### Phase 3：Patch 管理界面（3d）

- [ ] 实现 `routes/patch-manager.js`（4 个路由）
- [ ] 实现 `pages/patch-manager.js`
- [ ] 实现 `client/patch-panel.js`
- [ ] 测试：HTTP 层 6 个 + 页面 4 个 + 客户端 2 个

### Phase 4：Layer Attribution & DOM 快照（2d）

- [ ] 实现 `routes/layer-attribution.js` + `routes/page-snapshot.js`
- [ ] 实现页面渲染器 + 客户端 Slot
- [ ] 测试：HTTP 层 4 个 + 页面 3 个 + 客户端 2 个

### Phase 5：集成测试 & 文档（1d）

- [ ] 端到端测试：从 Settings 打开各面板，验证 iframe 加载
- [ ] 更新 README：新增路由、新增 Slot、测试覆盖
- [ ] 更新 DEVELOPMENT：如何本地开发、如何手动测试

**总计**：11d（与团队开发并行）

---

## 9. 后续扩展（Phase 6+）

- **实时监控仪表板**：WebSocket 推送冲突事件，无需 polling
- **依赖关系图可视化**：Canvas/SVG 绘制插件依赖 DAG
- **性能分析面板**：显示各插件的启动时间、内存占用
- **日志聚合查看器**：前端日志 + 后端日志统一展示
- **配置编辑器**：直接在 GUI 中编辑 cordis.patch.yml（高风险，需严格审批）

---

## 10. 参考

- 现有实现：`packages/host/src/page.js`（489行）
- 设计原则：`docs/requirements-and-design/2026-11-12-multi-layer-extension-solution.md`
- 测试记录：`docs/testing/2026-11-11-host-page-and-client.md`
- DSH 架构：`/data/dsh-source-v0.2.2-rc.1/docs/architecture.md`

---

**最后更新**：2026-11-12 03:19:00+08:00  
**作者**：Captain (dsh-ecosystem-dev team lead)

# DSH 插件扩展能力边界与实现原理

- 时间：2026-11-12
- 基于：DSH v0.2.2-rc.1 + cordis 4.0.5
- 来源：[plugin-ecosystem-enhancement-plan.md](2026-11-12-plugin-ecosystem-enhancement-plan.md) 方案分析

---

## 核心问题

**"独立插件扩展 DSH"的能力边界在哪？哪些能做，哪些做不了？背后的原理是什么？**

---

## 扩展能力的三层模型

```
┌─────────────────────────────────────────────────────┐
│ Layer 3: 协议层扩展（需要修改 DSH 本体或协议）        │
│  - 新增 DSH 核心 API（如 ctx.newAPI()）               │
│  - 修改 plugin-manager 加载流程                       │
│  - 新增 cordis 事件派发模式                           │
│  ❌ 本方案不触及此层                                  │
└─────────────────────────────────────────────────────┘
           ↓ 只能通过上游 PR 实现
┌─────────────────────────────────────────────────────┐
│ Layer 2: 事件层扩展（订阅 DSH 已有事件）              │
│  - 监听 plugin-manager/install-state → C2 lifecycle  │
│  - 监听 webserver/index-inject → C3 asset proxy      │
│  - 监听 internal/status → A1 冲突探测、A3 仲裁       │
│  ✅ 本方案主战场                                      │
└─────────────────────────────────────────────────────┘
           ↓ 通过 ctx.on() 实现
┌─────────────────────────────────────────────────────┐
│ Layer 1: 服务层扩展（提供新服务或消费现有服务）       │
│  - 提供新 service → ctx.provide('my-service', impl)  │
│  - 消费现有 service → inject: ['llm', 'tools']       │
│  - 注册新工具 → ctx.tools.register()                 │
│  - 注册 Slot → SlotMap.register()                    │
│  ✅ 基础能力，cordis 标准特性                         │
└─────────────────────────────────────────────────────┘
```

---

## Layer 1：服务层扩展（能做什么）

### 可扩展的核心能力

基于 cordis 的 **Service/Provider/Consumer** 三角模型，插件可以：

#### 1. 提供新服务（Service Provider）

```js
export const name = 'my-plugin'

export function apply(ctx, config) {
  // 注册新服务
  ctx.provide('myService', {
    doSomething() { return 'result' }
  })
}
```

**能力边界**：
- ✅ 任何不与现有服务同名的新服务都可以注册
- ✅ 其他插件可以通过 `inject: ['myService']` 消费
- ❌ 不能覆盖已注册的服务（会抛错 `service X has been registered at <A>`）
- ⚠️ 可以通过 `ctx.isolate('myService')` 创建遮蔽作用域（但需要显式调用）

**典型场景**：
- 新增数据源适配器（如 `ctx.provide('sqliteDb', ...)` ）
- 新增工具能力（如 `ctx.provide('pdfGenerator', ...)` ）
- 新增配置验证器（如 `ctx.provide('configValidator', ...)` ）

#### 2. 消费现有服务（Service Consumer）

```js
export const name = 'my-plugin'
export const inject = ['llm', 'tools', 'shell']

export function apply(ctx, config) {
  // 消费已有服务
  ctx.llm.chat({ messages: [...] })
  ctx.tools.register('my-tool', { ... })
  ctx.shell.exec('ls -la')
}
```

**能力边界**：
- ✅ DSH Host 提供的所有服务都可消费（llm/tools/shell/fs/sandbox/agents...）
- ✅ 其他插件提供的服务也可消费（如果它们先加载）
- ❌ 如果 inject 的服务不存在，插件永久停留在 PENDING 状态，不报错
- ⚠️ 服务加载顺序不可控，建议用 `inject.optional` 声明可选依赖

**典型场景**：
- 调用 LLM（`ctx.llm`）
- 注册新工具（`ctx.tools`）
- 执行命令（`ctx.shell`）
- 读写文件（`ctx.fs`）

#### 3. 注册工具（Tools）

```js
export const name = 'my-plugin'
export const inject = ['tools']

export function apply(ctx, config) {
  ctx.tools.register('my_tool', {
    description: 'My custom tool',
    parameters: { type: 'object', properties: { ... } },
    handler: async (params) => { return result }
  })
}
```

**能力边界**：
- ✅ 任何工具名都可以注册（不与现有工具冲突）
- ✅ 工具自动出现在 AI 的 tool list 中
- ❌ 不能覆盖已注册的同名工具（后注册者被拒）
- ⚠️ 工具名冲突时，C3 Slot key 冲突检测可以提前发现

**典型场景**：
- 新增领域工具（如 `db_query`、`send_email`）
- 封装外部 API（如 `weather_api`、`stock_price`）

#### 4. 注册 Slot（Client UI 扩展）

```js
// lib/client.js
window.__ModuleLoader__.load({
  id: 'my-plugin',
  factory: function (require) {
    var slots = require('@deepseek-ai/dsh-client-ui-slots')
    
    slots.register('settings.section', {
      key: 'my-plugin-settings',
      component: function MySettings() { ... }
    })
  }
})
```

**能力边界**：
- ✅ 已知稳定 Slot（settings.section/conversation.chat.node/tool.call.toolview...）都可扩展
- ✅ keyed slot 允许多个插件共存（不同 key）
- ❌ single slot 只能有一个组件（后注册者覆盖先注册者）
- ❌ 未公开的 Slot 名会在版本升级中漂移（稳定性风险）

**典型场景**：
- 设置页新增分区（settings.section）
- 替换消息渲染器（conversation.chat.node）
- 自定义工具调用展示（tool.call.toolview）

---

## Layer 2：事件层扩展（核心战场）

DSH 基于 cordis 的 **5 种事件派发模式**：

| 模式 | 语义 | 典型场景 | 插件能做什么 |
|---|---|---|---|
| **emit** | 广播通知，不收集返回值 | plugin-manager/changed, tools/change | 监听状态变化，建立占用表 |
| **parallel** | 并行执行，收集所有返回值 | plugin-manager/operation | 多插件并行处理，无依赖顺序 |
| **serial** | 串行执行，收集所有返回值 | - | 有先后顺序的多步骤处理 |
| **waterfall** | 串行传递，每步可修改数据 | internal/config, internal/update | 配置验证链、更新审批链 |
| **bail** | 遇到返回值立即停止 | - | 短路优化、快速失败 |

### 可监听的关键事件

#### 1. 插件管理事件（plugin-manager）

```js
ctx.on('plugin-manager/changed', (fiber) => {
  // fiber = { uid, name, state, config, ... }
  // 用途：建立插件占用表（A1 冲突探测）
})

ctx.on('plugin-manager/install-state', (event) => {
  // event = { state: 'installed', path: '...', pkg: {...} }
  // 用途：触发 lifecycle hook（C2）
})

ctx.on('plugin-manager/install-log', (log) => {
  // log = { level, message, timestamp }
  // 用途：收集安装日志，展示给用户
})
```

**能力边界**：
- ✅ 可以读取所有插件的状态（uid/name/state/config）
- ✅ 可以在插件安装完成后执行自定义逻辑（C2 lifecycle bootstrap）
- ❌ 不能阻止插件加载（waterfall 模式未开放给插件层）
- ❌ 不能修改其他插件的 config（config 是只读快照）

#### 2. 生命周期事件（internal）

```js
ctx.on('internal/plugin', (fiber) => {
  // fiber.uid !== null → 创建
  // fiber.uid === null → 销毁
  // 用途：追踪插件生命周期
})

ctx.on('internal/status', (fiber, oldState) => {
  // fiber.state 可能是 {0:PENDING, 1:LOADING, 2:ACTIVE, 3:FAILED, 4:DISPOSED, 5:UNLOADING}
  // 用途：检测 FAILED fiber（A1 冲突探测、A3 仲裁）
})

ctx.on('internal/config', (fiber, config) => {
  // waterfall 模式，可以否决配置更新
  // 用途：配置验证链（但需要 DSH 开放此事件给插件层）
})
```

**能力边界**：
- ✅ 可以监听任何插件的状态变化（PENDING/LOADING/ACTIVE/FAILED...）
- ✅ 可以检测冲突触发（FAILED 状态通常是 duplicate provide）
- ✅ 可以在 FAILED 时自动 `ctx.isolate()` 降级（A3 仲裁）
- ❌ 不能阻止其他插件进入 FAILED（只能事后处理）
- ⚠️ `internal/config` 是 waterfall 模式，可以否决更新，但需要 DSH 开放给插件层

#### 3. Web 服务事件（webserver）

```js
ctx.on('webserver/index-inject', (event) => {
  // event.inject = ['<script>...</script>', '<link>...</link>']
  // 用途：注入客户端资源（C3 asset proxy）
  event.inject.push('<script src="/my-plugin/client.js"></script>')
})
```

**能力边界**：
- ✅ 可以向 HTML 注入任意 `<script>`/`<link>`/`<style>` 标签
- ✅ 可以修改页面 meta 标签、title 等
- ❌ 不能修改已有标签（只能追加到 event.inject 数组）
- ⚠️ 注入顺序不可控（多个插件同时注入时）

#### 4. 工具变更事件（tools）

```js
ctx.on('tools/change', (tool) => {
  // tool = { name, description, parameters, ... }
  // 用途：建立工具占用表（A1 冲突探测）
})
```

**能力边界**：
- ✅ 可以监听所有工具的注册/注销
- ✅ 可以建立全局工具占用表
- ❌ 不能阻止工具注册（emit 模式，不收集返回值）

#### 5. Slot 变更事件（slots）

```js
ctx.on('slots/changed', (slot) => {
  // slot = { name, key, component, scope }
  // 用途：建立 Slot 占用表（A1 冲突探测）
})
```

**能力边界**：
- ✅ 可以监听所有 Slot 的注册
- ✅ 可以检测 Slot key 冲突（同一 single slot 被多次注册）
- ❌ 不能阻止 Slot 注册（emit 模式）

---

## Layer 3：协议层扩展（能力上限）

这些能力**独立插件无法实现**，需要修改 DSH 本体或提交上游 PR：

### 无法做到的事

| 需求 | 为什么做不到 | 替代方案 |
|---|---|---|
| 修改 plugin-manager 加载流程 | 加载逻辑在 DSH 核心，插件后于加载流程启动 | 通过 `plugin-manager/install-state` 事件在加载后介入（C2） |
| 新增 cordis 事件派发模式 | 派发模式是 cordis 库特性，不可扩展 | 用现有 5 种模式组合实现 |
| 修改 FiberState 枚举 | const enum 编译时擦除，运行时不可扩展 | 自带映射表 {0:PENDING, 1:LOADING, ...} |
| 阻止其他插件加载 | 加载控制权在 plugin-manager，插件只能观察 | 通过 A2 静态预检在安装前拦截 |
| 修改 ctx.provide() 冲突语义 | 硬失败是 cordis 设计决策 | 通过 A3 `ctx.isolate()` 事后降级 |
| 新增 DSH 核心 API（如 ctx.newAPI()） | 核心 API 在 DSH Host 定义 | 通过 `ctx.provide('myAPI', ...)` 注册新服务 |
| 修改 configSchema 验证逻辑 | 验证器在 compat-spec 包内 | 通过 `internal/config` waterfall 拦截（需 DSH 开放） |

### 边界案例分析

#### 案例 1：能否让插件 A 强制替换插件 B？

❌ **不能直接替换**
- 原因：`ctx.provide('service')` 重复注册会硬失败
- 变通：
  - 通过 A3 仲裁插件监听 `internal/status`，检测到 B FAILED 时，用 `ctx.isolate('service')` 让 A 在遮蔽作用域内注册
  - 但这不是"替换"，而是"隔离共存"——A 和 B 各活在自己的作用域

#### 案例 2：能否让插件在安装时自动执行任意代码？

⚠️ **有条件地能**
- 通过 C1 postInstall：需要 plugin-manager 审批流（未实现时需要用户手工批准）
- 通过 C2 lifecycle bootstrap：需要先安装 bootstrap 插件，然后其他插件声明 `dsh.lifecycle`
- 限制：
  - 脚本执行受 TasksMax=32 约束（不能开太多进程）
  - 脚本执行受 384MiB 内存约束
  - 脚本不能突破 sandbox 限制（文件访问范围）

#### 案例 3：能否让插件修改 DSH GUI 的核心布局（如顶部导航栏）？

⚠️ **理论上能，实际受 Slot 稳定性限制**
- 如果 DSH 开放了 `shell.navbar` Slot：✅ 可以替换
- 如果 DSH 未开放该 Slot：❌ 只能通过 C3 asset proxy 注入全局 CSS 样式覆盖（脆弱）

---

## 能力边界总结表

| 扩展类型 | 能力 | 实现方式 | 限制 |
|---|---|---|---|
| **新增服务** | ✅ | ctx.provide('myService', impl) | 不能与现有服务同名 |
| **消费服务** | ✅ | inject: ['llm', 'tools'] | 服务不存在时永久 PENDING |
| **注册工具** | ✅ | ctx.tools.register('my_tool', ...) | 不能与现有工具同名 |
| **注册 Slot** | ✅ | slots.register('settings.section', ...) | 未公开 Slot 名不稳定 |
| **监听事件** | ✅ | ctx.on('plugin-manager/changed', ...) | 不能阻止事件触发 |
| **修改事件数据** | ⚠️ | waterfall 模式可修改 | 需 DSH 开放该事件 |
| **安装后执行脚本** | ⚠️ | postInstall / lifecycle bootstrap | 受资源约束 + 审批流 |
| **注入客户端资源** | ✅ | webserver/index-inject | 注入顺序不可控 |
| **替换核心组件** | ❌ | - | 需要修改 DSH 本体 |
| **修改加载流程** | ❌ | - | 需要修改 plugin-manager |
| **新增核心 API** | ❌ | - | 需要修改 DSH Host |

---

## 实现原理：为什么独立插件能做到这些？

### 核心机制：cordis 的可逆效果系统

DSH 基于 cordis 构建，cordis 的设计哲学是 **"Everything is reversible"**：

```js
export function apply(ctx, config) {
  ctx.effect(() => {
    // 1. 注册逻辑（正向）
    const off1 = ctx.on('some-event', handler)
    const off2 = ctx.provide('some-service', impl)
    
    // 2. 清理逻辑（反向）
    return () => {
      off1()  // 取消事件监听
      off2()  // 注销服务
    }
  })
}
```

**关键特性**：
- 插件卸载时，所有通过 `ctx.effect()` 注册的副作用会自动回滚
- 服务注册、事件监听、工具注册都是可逆的
- 这让插件可以安全地扩展 DSH，不会留下"垃圾"

### 为什么事件系统是扩展的核心？

因为 **事件是 DSH 内部各组件通信的总线**：

```
plugin-manager 安装完成
    ↓ 发出 plugin-manager/install-state 事件
    ↓
lifecycle-bootstrap 插件监听到
    ↓ 执行 lifecycle 脚本
    ↓ 发出 plugin-manager/install-log 事件
    ↓
diagnostic-ui 插件监听到
    ↓ 展示日志给用户
```

独立插件通过监听这些事件，**插入到 DSH 的控制流中**，而不需要修改 DSH 本体的代码。

### 为什么 Slot 是前端扩展的核心？

因为 **Slot 是声明式的组件注入机制**：

```js
// DSH 核心代码（不需要知道有哪些插件）
function SettingsPage() {
  return (
    <div>
      <h1>Settings</h1>
      {/* SlotMap 会自动渲染所有注册到 settings.section 的组件 */}
      <Slot name="settings.section" />
    </div>
  )
}
```

插件只需注册到预定义的 Slot，DSH 核心代码完全不感知插件存在。

---

## 案例：C2 lifecycle bootstrap 的完整实现原理

**需求**：让插件安装后自动执行脚本。

**为什么独立插件能做到？**

1. **DSH 已有 `plugin-manager/install-state` 事件**
   - plugin-manager 在每次安装完成后发出此事件
   - 事件携带 `{ state, path, pkg }` 信息

2. **lifecycle-bootstrap 插件监听此事件**
   - 插件在 `apply()` 中订阅事件
   - 事件触发时，读取 `pkg.dsh.lifecycle.postInstall`

3. **在当前进程内执行脚本**
   - 使用 `child_process.execFile()` 执行脚本
   - 共享当前进程的资源约束（TasksMax/MemoryMax）

4. **执行结果发送回事件系统**
   - 通过 `ctx.emit('plugin-manager/install-log', log)` 发送日志
   - diagnostic-ui 插件监听此事件，展示给用户

**关键点**：
- 不需要修改 plugin-manager 的代码
- 只是在事件流中"插入一个监听者"
- 所有逻辑都在 lifecycle-bootstrap 插件内，可独立安装/卸载

---

## 总结

**能力边界**：
- ✅ **扩展新能力**：新服务、新工具、新 Slot、新事件监听
- ✅ **增强现有流程**：安装后执行脚本、注入客户端资源、冲突检测
- ⚠️ **有条件修改**：通过 waterfall 事件修改数据（需 DSH 开放）
- ❌ **无法修改核心**：加载流程、核心 API、事件派发模式

**实现原理**：
- 基于 cordis 的可逆效果系统（`ctx.effect()`）
- 利用 DSH 的事件总线（5 种派发模式）
- 通过 Slot 声明式注入前端组件

**为什么这套方案有效？**
因为 DSH 和 cordis 的设计哲学是 **"插件优先"**——核心功能通过事件和服务暴露，插件通过订阅事件和消费服务扩展功能，而不是通过修改核心代码。这让独立插件可以在不提交上游 PR 的情况下，实现大部分扩展需求。

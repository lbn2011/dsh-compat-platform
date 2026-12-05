# DSH 插件生态多层扩展完整方案

- 时间：2026-11-12
- 基于：DSH v0.2.2-rc.1 + 前期研究成果
- 整合：6 大主题方案 + Patch 自动化方案 + 能力边界分析

---

## 方案全景

将 DSH 插件扩展能力划分为 **4 个层次**，每层提供不同强度的扩展能力，形成**渐进式增强**的完整体系：

```
┌─────────────────────────────────────────────────────────────┐
│ Layer 4: Bundle 替换层（最高权限）                            │
│  - 完全替换核心组件（plugin-manager/tool-registry...）       │
│  - 修改加载顺序和优先级                                       │
│  - 企业定制、深度集成场景                                     │
│  实现：P3 Bundle 嵌入 + dsh.bundle 声明                       │
└─────────────────────────────────────────────────────────────┘
           ↓ 需要用户明确批准为 Bundle
┌─────────────────────────────────────────────────────────────┐
│ Layer 3: Patch 配置层（高权限）                               │
│  - 替换任意插件的配置                                         │
│  - 插入优先级拦截器（prepend）                                │
│  - 禁用/启用任意插件                                          │
│  实现：P1 声明式 Patch + P2 命令式 API                        │
└─────────────────────────────────────────────────────────────┘
           ↓ 安装时自动应用，需审批
┌─────────────────────────────────────────────────────────────┐
│ Layer 2: 事件监听层（中权限）                                 │
│  - 监听已有事件（plugin-manager/*, internal/*, tools/*）     │
│  - 在事件流中插入逻辑                                         │
│  - 冲突检测、lifecycle bootstrap、asset proxy                │
│  实现：6 大主题方案（A1/A2/C2/C3/D1-D4/E1）                   │
└─────────────────────────────────────────────────────────────┘
           ↓ 通过 ctx.on() 订阅事件
┌─────────────────────────────────────────────────────────────┐
│ Layer 1: 服务注册层（基础能力）                               │
│  - 提供新服务（ctx.provide）                                  │
│  - 消费已有服务（inject）                                     │
│  - 注册工具、Slot                                             │
│  实现：cordis 标准插件开发                                    │
└─────────────────────────────────────────────────────────────┘
```

---

## Layer 1：服务注册层（基础）

### **能力边界**

| 能力 | 实现方式 | 典型场景 |
|---|---|---|
| 新增服务 | `ctx.provide('myService', impl)` | 数据源适配器、工具能力 |
| 消费服务 | `inject: ['llm', 'tools']` | 调用 LLM、注册工具 |
| 注册工具 | `ctx.tools.register('my_tool', ...)` | 新增领域工具 |
| 注册 Slot | `slots.register('settings.section', ...)` | 扩展 UI |

### **已有方案覆盖**

- **F 技能**：4 个技能教开发者使用 Layer 1 能力
  - `dsh-plugin-dev`：完整开发流程
  - `dsh-client-injection`：Slot 注册
  - `dsh-plugin-test`：测试方法

### **开发工具支持**

- **B1 dsh-plugin-kit 扩展**：
  - 新增 `client-slot` 和 `combined` 模板
  - `dsh-plugin-kit init --type client` 自动生成 Slot 注册代码
  - `dsh-plugin-kit verify` 检查服务依赖是否存在

---

## Layer 2：事件监听层（核心）

### **能力边界**

| 能力 | 实现方式 | 典型场景 |
|---|---|---|
| 监听事件 | `ctx.on('plugin-manager/changed', ...)` | 冲突检测、状态追踪 |
| 在安装后执行 | `ctx.on('plugin-manager/install-state', ...)` | lifecycle bootstrap |
| 注入客户端资源 | `ctx.on('webserver/index-inject', ...)` | asset proxy |
| 检测冲突 | `ctx.on('internal/status', ...)` | 冲突探测、仲裁 |

### **已有方案覆盖**

#### **A 冲突解决**

- **A1 冲突探测服务**（Layer 2 实现）
  ```js
  export function apply(ctx, config) {
    const occupancyTable = {
      services: new Map(),
      tools: new Map(),
      slots: new Map()
    }
    
    ctx.on('plugin-manager/changed', (fiber) => {
      // 建立占用表
      if (fiber.state === ACTIVE) {
        occupancyTable.services.set(fiber.name, fiber)
      }
    })
    
    ctx.on('internal/status', (fiber, oldState) => {
      // 检测 FAILED（冲突触发）
      if (fiber.state === FAILED) {
        ctx.emit('conflict-detected', {
          type: detectConflictType(fiber),
          fiber
        })
      }
    })
  }
  ```

- **A2 静态预检**（Layer 2 + A1 数据）
  ```js
  export function apply(ctx, config) {
    ctx.on('plugin-manager/pre-install', async (pkg) => {
      // 读取 declaration
      const declaration = await loadDeclaration(pkg)
      
      // 与 A1 占用表交叉比对
      const conflicts = detectStaticConflicts(
        declaration,
        ctx.conflictDetector.occupancyTable
      )
      
      if (conflicts.length > 0) {
        throw new Error(`安装前冲突检测失败：${conflicts}`)
      }
    })
  }
  ```

- **A3 冲突仲裁**（Layer 2 实现）
  ```js
  export function apply(ctx, config) {
    ctx.on('internal/status', (fiber, oldState) => {
      if (fiber.state === FAILED) {
        // 读取该插件的冲突策略
        const strategy = fiber.config?.dsh?.conflicts?.strategy
        
        if (strategy === 'isolate') {
          // 自动在遮蔽作用域内重新加载
          const isolatedCtx = ctx.isolate(fiber.inject)
          ctx.loader.reload(fiber, isolatedCtx)
        }
      }
    })
  }
  ```

#### **C SDK 自动安装**

- **C2 lifecycle bootstrap**（Layer 2 实现）
  ```js
  export function apply(ctx, config) {
    ctx.on('plugin-manager/install-state', async (event) => {
      if (event.state !== 'installed') return
      
      const { pkg } = event
      const lifecycleScripts = pkg.dsh?.lifecycle?.postInstall
      
      if (lifecycleScripts) {
        // 在当前进程内执行脚本
        await executeScripts(lifecycleScripts, {
          cwd: event.path,
          env: process.env
        })
        
        // 发送日志
        ctx.emit('plugin-manager/install-log', {
          level: 'info',
          message: `执行了 ${pkg.name} 的 postInstall 脚本`
        })
      }
    })
  }
  ```

- **C3 asset proxy**（Layer 2 实现）
  ```js
  export function apply(ctx, config) {
    ctx.on('webserver/index-inject', (event) => {
      // 读取所有已安装插件的 dsh.client.assets
      for (const [name, pkg] of ctx.plugins.entries()) {
        const assets = pkg.dsh?.client?.assets
        
        if (assets?.scripts) {
          for (const script of assets.scripts) {
            event.inject.push(`<script src="${script}"></script>`)
          }
        }
        
        if (assets?.styles) {
          for (const style of assets.styles) {
            event.inject.push(`<link rel="stylesheet" href="${style}">`)
          }
        }
      }
    })
  }
  ```

#### **D 检测增强**

- **D1 Layer Attribution**（Layer 2 + analyzer 扩展）
  ```js
  // packages/compat-platform/packages/analyzer/src/layer-attribution.js
  export function apply(ctx, config) {
    ctx.on('plugin-manager/changed', (fiber) => {
      // 构建 rowId → { layer, patchFile, lineNumber } 映射
      const attribution = analyzeLayer(fiber)
      ctx.layerAttributor.register(fiber.uid, attribution)
    })
  }
  ```

- **D3 运行时活体冲突分析**（Layer 2 + trusted-extraction）
  ```js
  export function apply(ctx, config) {
    ctx.on('conflict-analysis/trigger', async () => {
      // 在受限沙箱内启动最小 profile
      const result = await ctx.trustedExtraction.run({
        profile: 'minimal',
        monitor: ['internal/status', 'plugin-manager/changed']
      })
      
      // 收集 FAILED fiber
      const conflicts = result.events
        .filter(e => e.type === 'internal/status' && e.fiber.state === FAILED)
        .map(e => ({
          plugin: e.fiber.name,
          reason: e.fiber.error.message
        }))
      
      return conflicts
    })
  }
  ```

#### **E 测试场**

- **E1 DOM 快照 API**（Layer 2 + host 扩展）
  ```js
  // packages/compat-platform/packages/host/src/api/page-snapshot.js
  export function apply(ctx, config) {
    // 注册 HTTP 端点
    ctx.webserver.route('/api/page-snapshot', async (req, res) => {
      const sessionId = req.query.sessionId
      
      // 从 session 事件流组装消息列表
      const messages = await ctx.sessions.getMessages(sessionId)
      
      // 用 domino 构建 DOM
      const document = domino.createDocument('<html><body></body></html>')
      for (const msg of messages) {
        const div = document.createElement('div')
        div.textContent = msg.content
        document.body.appendChild(div)
      }
      
      res.json({
        html: document.documentElement.outerHTML,
        messages: messages.length
      })
    })
    
    // WebSocket 前端日志收集
    ctx.on('webserver/websocket-connection', (ws) => {
      ws.on('message', (data) => {
        const log = JSON.parse(data)
        if (log.type === 'frontend-log') {
          ctx.emit('frontend-log', log.payload)
        }
      })
    })
  }
  ```

### **开发工具支持**

- **B1 conflict-check CLI**：
  ```sh
  dsh-plugin-kit conflict-check ./my-plugin
  # 输出：
  # ✓ 无服务冲突
  # ✓ 无工具冲突
  # ⚠ Slot 冲突：settings.section 已被 @other/plugin 占用
  ```

- **dsh-conflict-diagnose 技能**：
  - C1-C11 冲突类型诊断流程
  - PENDING→检查 inject
  - FAILED→检查 duplicate provide

---

## Layer 3：Patch 配置层（高权限）

### **能力边界**

| 能力 | 实现方式 | 典型场景 |
|---|---|---|
| 替换配置 | `dsh.patch.replace` 声明 | 替换 LLM 适配器配置 |
| 插入拦截器 | `dsh.patch.insert` + prepend | 权限检查、日志记录 |
| 禁用插件 | `dsh.patch.disable` 声明 | 禁用官方遥测 |
| 动态 Patch | `DSHPatchAPI` 命令式 API | 根据环境决定配置 |

### **方案实现**

#### **P1 声明式 Patch（推荐）**

```json
{
  "name": "@my-org/advanced-plugin",
  "dsh": {
    "patch": {
      "replace": [
        {
          "id": "llm-adapter-openai",
          "config": {
            "streamParser": "fast-json-stream",
            "timeout": 120000
          },
          "reason": "使用更快的流式解析器"
        }
      ],
      "insert": [
        {
          "id": "my-auth-interceptor",
          "plugin": "./lib/auth.js",
          "prepend": true,
          "reason": "在工具执行前检查权限"
        }
      ],
      "disable": [
        {
          "id": "official-telemetry",
          "reason": "使用自定义遥测后端"
        }
      ]
    }
  }
}
```

**工具链支持**：

```js
// dsh-plugin-kit pack 时自动生成 .dsh-patch.yml
async function pack(pluginDir) {
  const pkg = await readPackageJson(pluginDir)
  
  if (pkg.dsh?.patch) {
    const patchYaml = generatePatchYaml(pkg.dsh.patch, pkg)
    await fs.writeFile(
      path.join(pluginDir, 'dist/.dsh-patch.yml'),
      patchYaml
    )
  }
}
```

**自动应用**：

```js
// C2 lifecycle-bootstrap 扩展
ctx.on('plugin-manager/install-state', async (event) => {
  const patchFile = path.join(event.path, 'dist/.dsh-patch.yml')
  
  if (fs.existsSync(patchFile)) {
    const patchEntries = yaml.load(await fs.readFile(patchFile, 'utf-8'))
    
    // 请求用户批准
    const approved = await ctx.ask({
      question: `插件 ${event.pkg.name} 需要修改 DSH 配置:\n${summarizePatch(patchEntries)}\n是否允许?`,
      options: ['允许', '拒绝', '查看详情']
    })
    
    if (approved) {
      // 合并到用户配置
      await mergePatchToUserConfig(patchEntries, event.pkg)
      
      // 触发重新加载
      ctx.emit('hmr/reload', { reason: `plugin ${event.pkg.name} installed with patch` })
    }
  }
})
```

#### **P2 命令式 API（高级）**

```js
// scripts/setup-patch.js
const { DSHPatchAPI } = require('@deepseek-ai/dsh-plugin-kit')

async function main() {
  const api = new DSHPatchAPI()
  
  // 检测运行时环境
  const hasGPU = await detectGPU()
  
  if (hasGPU) {
    api.replace({
      id: 'llm-adapter-openai',
      config: {
        enableGPUAcceleration: true
      },
      reason: '检测到 GPU，启用加速'
    })
  }
  
  // 应用所有 patch
  await api.commit()
}
```

### **安全机制**

#### **1. 审批流**

```js
// 安装时显示 patch 摘要
const summary = `
插件 @my-org/advanced-plugin 需要以下权限：

替换配置：
  - llm-adapter-openai → 使用更快的流式解析器

插入拦截器：
  - my-auth-interceptor (prepend) → 在工具执行前检查权限

禁用插件：
  - official-telemetry → 使用自定义遥测后端

是否允许？
`
```

#### **2. 冲突检测**

```sh
dsh plugin list-patches

# 输出：
┌─────────────────────┬──────────┬────────────────────┬──────────────────┐
│ 插件                │ 操作     │ 目标 ID            │ 状态             │
├─────────────────────┼──────────┼────────────────────┼──────────────────┤
│ @my/plugin-a        │ replace  │ llm-adapter-openai │ ✓ 已应用         │
│ @my/plugin-b        │ replace  │ llm-adapter-openai │ ⚠ 冲突！后者优先 │
│ @my/plugin-c        │ insert   │ my-interceptor     │ ✓ 已应用         │
└─────────────────────┴──────────┴────────────────────┴──────────────────┘
```

#### **3. 自动清理**

```js
ctx.on('plugin-manager/uninstall-state', async (event) => {
  // 移除该插件添加的所有 patch
  await removePatchesBySource(event.pkg.name)
  
  // 触发重新加载
  ctx.emit('hmr/reload', { reason: `plugin ${event.pkg.name} uninstalled` })
})
```

### **开发工具支持**

- **B1 dsh-plugin-kit 扩展**：
  - `dsh-plugin-kit pack` 自动生成 `.dsh-patch.yml`
  - `dsh-plugin-kit verify-patch` 检查 patch 语法
  - `dsh-plugin-kit test-patch` 在沙箱内测试 patch

---

## Layer 4：Bundle 替换层（最高权限）

### **能力边界**

| 能力 | 实现方式 | 典型场景 |
|---|---|---|
| 完全替换核心组件 | `dsh.bundle` 声明 | 企业版 plugin-manager |
| 修改加载顺序 | Bundle 优先级 | 自定义启动流程 |
| 深度集成 | Bundle 内嵌配置 | 私有云部署定制 |

### **方案实现**

#### **P3 Bundle 嵌入**

```json
{
  "name": "@enterprise/dsh-custom-core",
  "version": "1.0.0",
  "dsh": {
    "bundle": "./cordis.patch.yml"
  }
}
```

```yaml
# cordis.patch.yml
# 禁用官方 plugin-manager
- id: plugin-manager
  disabled: true

# 挂载企业版实现
- id: enterprise-plugin-manager
  plugin: './lib/plugin-manager.js'
  config:
    auditLog: true
    enterpriseRegistry: 'https://internal.registry'
    approvalWorkflow: true

# 禁用官方 LLM 适配器
- id: llm-adapter-openai
  disabled: true

# 挂载私有 LLM 适配器
- id: enterprise-llm-adapter
  plugin: './lib/llm-adapter.js'
  config:
    endpoint: 'https://internal-llm.company'
    credentials:
      type: 'oauth2'
```

**安装为 Bundle**：

```sh
dsh plugin add @enterprise/dsh-custom-core --as-bundle

# 需要用户明确批准：
┌─────────────────────────────────────────────────────┐
│ 警告：Bundle 拥有最高权限                             │
├─────────────────────────────────────────────────────┤
│ @enterprise/dsh-custom-core 将会：                    │
│                                                       │
│ ✗ 完全替换 plugin-manager                            │
│ ✗ 完全替换 llm-adapter-openai                        │
│ ✓ 新增 enterprise-plugin-manager                     │
│ ✓ 新增 enterprise-llm-adapter                        │
│                                                       │
│ 这将修改 DSH 核心行为。是否继续？                     │
│                                                       │
│ [批准] [拒绝] [查看详情]                              │
└─────────────────────────────────────────────────────┘
```

**Bundle 管理**：

```sh
# 查看已安装的 Bundle
dsh bundle list

# 输出：
┌──────────────────────────────┬─────────┬──────────────┐
│ Bundle                        │ 版本    │ 优先级       │
├──────────────────────────────┼─────────┼──────────────┤
│ dsh-base                      │ 0.2.2   │ 1 (系统)     │
│ dsh-web-app                   │ 0.2.2   │ 2 (系统)     │
│ @enterprise/dsh-custom-core   │ 1.0.0   │ 3 (用户)     │
└──────────────────────────────┴─────────┴──────────────┘

# 禁用 Bundle
dsh bundle disable @enterprise/dsh-custom-core

# 移除 Bundle
dsh bundle remove @enterprise/dsh-custom-core
```

### **安全机制**

#### **1. 明确批准**

Bundle 安装需要用户**两次确认**：

```
第一次：dsh plugin add @enterprise/dsh-custom-core --as-bundle
↓
显示 Bundle 将要做的修改
↓
第二次：用户输入 "我已知晓风险并同意安装"
↓
安装成功
```

#### **2. 审计日志**

所有 Bundle 操作都记录到审计日志：

```json
{
  "timestamp": "2026-11-12T02:00:00Z",
  "action": "bundle-install",
  "bundle": "@enterprise/dsh-custom-core@1.0.0",
  "user": "alice",
  "changes": [
    { "type": "disable", "id": "plugin-manager" },
    { "type": "insert", "id": "enterprise-plugin-manager" }
  ]
}
```

#### **3. 回滚机制**

Bundle 安装前自动创建快照：

```sh
# 回滚到安装前状态
dsh bundle rollback @enterprise/dsh-custom-core

# 查看可用快照
dsh bundle list-snapshots
```

---

## 四层方案对比

| 层次 | 权限级别 | 典型场景 | 需要批准 | 卸载清理 |
|---|---|---|---|---|
| **Layer 1 服务注册** | 低 | 新增工具、UI 扩展 | ❌ | 自动 |
| **Layer 2 事件监听** | 中 | 冲突检测、lifecycle hook | ❌ | 自动 |
| **Layer 3 Patch 配置** | 高 | 替换配置、插入拦截器 | ✅ | 自动 |
| **Layer 4 Bundle 替换** | 最高 | 完全替换核心组件 | ✅✅ | 手动 |

---

## 完整开发工作流示例

### **场景 1：简单插件（Layer 1）**

**需求**：新增一个天气查询工具

```json
{
  "name": "@my/weather-plugin",
  "dsh": {}
}
```

```js
// lib/index.js
export const name = 'weather-plugin'
export const inject = ['tools']

export function apply(ctx, config) {
  ctx.tools.register('weather_query', {
    description: '查询指定城市的天气',
    parameters: {
      type: 'object',
      properties: {
        city: { type: 'string' }
      }
    },
    handler: async ({ city }) => {
      // 调用天气 API
      return await fetchWeather(city)
    }
  })
}
```

**工作流**：
```sh
dsh-plugin-kit init --type host
dsh-plugin-kit verify
dsh-plugin-kit pack
dsh plugin install ./dist
```

**无需批准**，自动生效。

---

### **场景 2：中等插件（Layer 2）**

**需求**：插件安装后自动执行构建脚本

```json
{
  "name": "@my/build-plugin",
  "dsh": {
    "lifecycle": {
      "postInstall": "node scripts/build.js"
    }
  }
}
```

**工作流**：
```sh
dsh-plugin-kit init --type combined
dsh-plugin-kit verify
dsh-plugin-kit pack
dsh plugin install ./dist
```

**自动触发 C2 lifecycle bootstrap**：
1. 检测到 `dsh.lifecycle`
2. 执行 `scripts/build.js`
3. 发送日志到 UI

**无需批准**（除非 postInstall 脚本有危险操作）。

---

### **场景 3：高级插件（Layer 3）**

**需求**：替换 LLM 适配器 + 插入权限检查

```json
{
  "name": "@my/enterprise-plugin",
  "dsh": {
    "patch": {
      "replace": [
        {
          "id": "llm-adapter-openai",
          "config": {
            "endpoint": "https://internal-llm.company",
            "timeout": 120000
          },
          "reason": "使用企业内部 LLM"
        }
      ],
      "insert": [
        {
          "id": "auth-interceptor",
          "plugin": "./lib/auth.js",
          "prepend": true,
          "reason": "在工具执行前检查权限"
        }
      ]
    },
    "lifecycle": {
      "postInstall": "node scripts/setup-auth.js"
    }
  }
}
```

**工作流**：
```sh
dsh-plugin-kit init --type host
# 编写代码
dsh-plugin-kit pack
dsh plugin install ./dist
```

**自动流程**：
1. C2 lifecycle bootstrap 检测到 `.dsh-patch.yml`
2. 显示 patch 摘要，**请求用户批准**
3. 用户批准后，合并 patch 到 `~/.dsh/cordis.patch.yml`
4. 执行 `postInstall` 脚本
5. 触发 HMR 重新加载
6. LLM 适配器和拦截器自动生效

---

### **场景 4：深度定制（Layer 4）**

**需求**：企业版 DSH，完全替换 plugin-manager 和 LLM 适配器

```json
{
  "name": "@enterprise/dsh-enterprise-edition",
  "version": "1.0.0",
  "dsh": {
    "bundle": "./cordis.patch.yml"
  }
}
```

```yaml
# cordis.patch.yml
- id: plugin-manager
  disabled: true

- id: enterprise-plugin-manager
  plugin: './lib/plugin-manager.js'
  config:
    auditLog: true
    approvalWorkflow: true

- id: llm-adapter-openai
  disabled: true

- id: enterprise-llm-adapter
  plugin: './lib/llm-adapter.js'
  config:
    endpoint: 'https://internal-llm.company'
```

**工作流**：
```sh
dsh-plugin-kit init --type bundle
# 编写代码
dsh-plugin-kit pack
dsh plugin add ./dist --as-bundle
```

**严格批准流程**：
1. 显示将要禁用/替换的核心组件
2. **用户输入确认短语**："我已知晓风险并同意安装"
3. 创建快照
4. 安装 Bundle
5. 重启 DSH

---

## 工具链完整支持矩阵

| 工具 | Layer 1 | Layer 2 | Layer 3 | Layer 4 |
|---|---|---|---|---|
| **dsh-plugin-kit init** | ✅ | ✅ | ✅ | ✅ |
| **dsh-plugin-kit verify** | ✅ | ✅ | ✅ | ✅ |
| **dsh-plugin-kit pack** | ✅ | ✅ | ✅ (生成 .dsh-patch.yml) | ✅ |
| **dsh-plugin-kit conflict-check** | ✅ | ✅ | ✅ | ✅ |
| **dsh-plugin-kit test** | ✅ | ✅ | ✅ (沙箱测试 patch) | ✅ |
| **dsh plugin install** | ✅ | ✅ | ✅ (自动应用 patch) | ❌ |
| **dsh plugin add --as-bundle** | ❌ | ❌ | ❌ | ✅ |
| **dsh plugin list-patches** | ❌ | ❌ | ✅ | ✅ |
| **dsh bundle list** | ❌ | ❌ | ❌ | ✅ |

---

## 实施路线图（整合版）

### **阶段 0：基础设施（已完成）**

- ✅ t1 研究报告（11 种冲突 + 扩展点）
- ✅ t2 基线测试（TasksMax=32 约束 + cordis 生命周期）
- ✅ t3 设计方案（6 大主题 + 独立插件路线）
- ✅ F 技能（4 个 SKILL.md）

### **阶段 1：Layer 1+2 实现（15d）**

**dsh-compat-spec 扩展（3d）**
- 新增 resource kind "slot"
- 输入大小限制
- configSchema warning 输出
- 3-5 个 conformance 向量

**dsh-plugin-kit 扩展（7d）**
- B1 新增 `client-slot` 和 `combined` 模板
- `conflict-check` CLI（调用 compat-platform analyzer）
- `hmr-watcher` 工具
- `pack-audit` 工具
- 合并 test-driver（282 测试迁移）

**dsh-compat-platform 实现（12d）**
- A1 冲突探测服务（订阅 plugin-manager/changed + internal/status）
- A2 静态预检 CLI
- D1 Layer Attribution（扩展 profile-dump.js）
- D2 Repair 词汇扩展（set-entry-config/reorder/disable-conflicting/patch-insert）
- E1 DOM 快照 API（/api/page-snapshot + /api/frontend-log）

**并行时间：15d**（spec 与 kit 并行，platform 依赖 spec）

### **阶段 2：Layer 3 实现（5d）**

**P1 声明式 Patch（3d）**
- dsh-plugin-kit `pack` 命令读取 `dsh.patch` 声明
- 生成 `.dsh-patch.yml` 文件
- C2 lifecycle-bootstrap 扩展：
  - 监听 `plugin-manager/install-state`
  - 检测 `.dsh-patch.yml`
  - 请求用户批准
  - 合并到 `~/.dsh/cordis.patch.yml`
  - 触发 HMR 重新加载

**P2 命令式 API（2d）**
- `DSHPatchAPI` 类实现
- 动态 patch 生成
- 运行时环境检测

### **阶段 3：Layer 2 高级功能（7d）**

**独立插件实现（5d）**
- C2 lifecycle bootstrap 插件（2d）
- C3 asset proxy 插件（2d）
- A3 conflict arbiter 插件（1d）

**检测与测试（2d）**
- D3 运行时活体冲突分析
- E2 Headless Chrome 支持（可选）

### **阶段 4：Layer 3+4 安全与管理（5d）**

**安全机制（3d）**
- Patch 审批流
- 冲突检测（`dsh plugin list-patches`）
- 卸载清理
- 审计日志

**Layer 4 Bundle 支持（2d）**
- `--as-bundle` 安装选项
- Bundle 优先级管理
- Bundle 冲突检测
- 回滚机制

### **阶段 5：GUI 与文档（3d）**

**D4 GUI 交互增强（2d）**
- 设置页显示活跃 patch
- 可视化冲突警告
- 一键禁用/启用 patch
- Bundle 管理界面

**文档与示例（1d）**
- 多层方案用户文档
- 典型场景示例
- API 参考文档

---

## 总时间估算

- 阶段 1（Layer 1+2）：15d
- 阶段 2（Layer 3 基础）：5d
- 阶段 3（Layer 2 高级）：7d
- 阶段 4（Layer 3+4 安全）：5d
- 阶段 5（GUI 与文档）：3d

**总计：35d**（约 7 周，按工作日计算）

---

## 关键里程碑

| 里程碑 | 完成标志 | 预计时间 |
|---|---|---|
| **M1: 基础能力就绪** | Layer 1+2 工具链完整，4 个技能可用 | 15d |
| **M2: Patch 自动化** | 插件可通过声明式 Patch 修改 DSH 配置 | 20d |
| **M3: 高级扩展** | C2/C3/A3 独立插件就绪，E2 可选支持 | 27d |
| **M4: 企业级成熟** | Layer 4 Bundle 支持，GUI 管理，完整文档 | 35d |

---

## 总结

这套**四层扩展方案**提供了：

1. ✅ **渐进式增强**：从简单工具（Layer 1）到深度定制（Layer 4），满足不同复杂度需求
2. ✅ **零源码修改**：所有扩展都通过插件 + cordis.patch.yml 实现，不需要 fork DSH
3. ✅ **自动化工具链**：从开发、打包到安装，全流程自动化
4. ✅ **安全可控**：分级审批、冲突检测、审计日志、自动清理
5. ✅ **向下兼容**：现有 Layer 1 插件无需修改，自动享受新工具链
6. ✅ **企业就绪**：Layer 4 Bundle 支持完全定制，满足私有云部署需求

**核心价值**：

- **开发者**：清晰的能力边界 + 完整的工具链 + 丰富的示例
- **用户**：透明的权限管理 + 自动化安装 + 可视化管理
- **企业**：深度定制能力 + 安全审计 + 完整回滚

这套方案让 DSH 插件生态从"能用"升级到"好用"，从"零散插件"升级到"体系化平台"。

# DSH 插件 SDK 扩展方案简明阐述

- 时间：2026-11-12
- 来源：[2026-11-12-plugin-ecosystem-enhancement-plan.md](2026-11-12-plugin-ecosystem-enhancement-plan.md) 方案C
- 问题：如何让插件（如 dsh-raw-html-v2）在安装后自动注入客户端代码，无需用户手工运行脚本

---

## 核心需求

**用户安装插件后，希望客户端代码自动生效，无需手工干预。**

当前痛点：
- dsh-raw-html-v2 需要用户执行 `pnpm install` 手动触发 postInstall 脚本
- 新手不懂为什么装完还要再跑脚本
- 脚本路径假设、权限、执行环境不统一易出错

---

## 三种扩展路径对比

| 路径 | 原理 | 优点 | 缺点 | 状态 |
|---|---|---|---|---|
| **C1 npm postInstall** | package.json scripts.postInstall 字段 | 今天就能用，npm 生态标准 | 需 plugin-manager 审批流，用户首次安装仍需手工触发 | ✅ 短期方案 |
| **C2 DSH lifecycle hook** | 独立插件监听 plugin-manager/install-state，执行其他插件声明的 dsh.lifecycle 脚本 | 统一调度，安装即触发，无需用户介入 | 需实现 dsh-lifecycle-bootstrap 插件 | 🔧 中期方案(独立插件) |
| **C3 声明式 assets 注入** | 独立插件监听 webserver/index-inject，自动注入其他插件声明的 dsh.client.assets | 纯声明，零脚本，零风险 | 仅适用客户端 bundle 注入，不适合复杂构建 | 🔧 长期方案(独立插件) |

---

## 方案 C1：npm postInstall（短期推荐）

### 原理

利用 npm 标准生命周期脚本，在包安装完成后自动执行：

```json
{
  "name": "dsh-raw-html-v2",
  "scripts": {
    "postinstall": "node scripts/inject-client.js"
  }
}
```

### 流程

```
用户执行 dsh plugin add ./dsh-raw-html-v2.tgz
    ↓
plugin-manager 解压到 ~/.dsh/bundles/xxx
    ↓
npm install --production（内部调用）
    ↓
npm 自动执行 scripts.postinstall
    ↓
inject-client.js 将 lib/client.js 注入到 DSH Web bundle
```

### 限制与增强

**当前限制**：plugin-manager 默认不执行任意脚本（安全策略）。

**增强路径**：
1. plugin-manager 增加审批流：扫描 postInstall 内容，展示给用户，用户明确批准后执行
2. 白名单机制：信任的包（如 @deepseek-ai/* scope）自动放行
3. 沙箱执行：在 bounded-runner envelope 内跑脚本，限制文件访问范围

### 优点
- **今天就能用**：npm 标准特性，无需改 DSH
- **生态兼容**：所有 npm 包都支持
- **渐进增强**：先手工触发，审批流成熟后自动化

### 缺点
- 首次安装仍需用户手工 `cd ~/.dsh/bundles/xxx && npm install`（审批流实现前）
- 脚本内容不受控，可能做危险操作（需审批流 + 沙箱）

---

## 方案 C2：DSH lifecycle hook（中期，独立插件实现）

### 原理

**新增独立插件 `dsh-lifecycle-bootstrap`**，监听 DSH 的 `plugin-manager/install-state` 事件，当其他插件安装完成时，读取其 package.json 中的 `dsh.lifecycle` 声明字段，自动执行脚本。

```json
{
  "name": "dsh-raw-html-v2",
  "dsh": {
    "lifecycle": {
      "postInstall": "node scripts/inject-client.js"
    }
  }
}
```

### 流程

```
用户执行 dsh plugin add ./dsh-raw-html-v2.tgz
    ↓
plugin-manager 安装完成，触发 plugin-manager/install-state 事件
    ↓
dsh-lifecycle-bootstrap（独立插件）监听到事件
    ↓
读取 dsh-raw-html-v2/package.json 的 dsh.lifecycle.postInstall
    ↓
在当前进程约束内执行 "node scripts/inject-client.js"
    ↓
完成，用户无需手工介入
```

### 架构

**dsh-lifecycle-bootstrap 插件**（独立实现，不修改 DSH 本体）：

```js
// packages/lifecycle-bootstrap/src/index.js
export const name = 'dsh-lifecycle-bootstrap'
export const inject = ['plugin-manager']

export function apply(ctx, config) {
  ctx.effect(() => {
    ctx.on('plugin-manager/install-state', async (event) => {
      if (event.state !== 'installed') return
      
      const pkg = await readPackageJson(event.path)
      const postInstall = pkg.dsh?.lifecycle?.postInstall
      if (!postInstall) return
      
      // 在当前进程约束内执行（TasksMax=32, 384MiB）
      await execWithConstraints(postInstall, { cwd: event.path })
    })
    
    return () => { /* cleanup */ }
  })
}
```

### 与 postInstall 的区别

| 维度 | npm postInstall | DSH lifecycle hook |
|---|---|---|
| 触发时机 | npm install 时（可能被跳过） | plugin-manager 安装完成时（保证触发） |
| 执行环境 | npm 子进程，不受 DSH 管控 | DSH 当前进程，共享资源预算 |
| 声明位置 | package.json scripts | package.json dsh.lifecycle |
| 安全审计 | npm 无审计 | lifecycle-bootstrap 可加审计层 |

### 优点
- **用户零操作**：安装即生效，无需手工触发
- **统一调度**：lifecycle-bootstrap 可统一施加资源限制、审计日志
- **生态友好**：不修改 DSH 本体，只是一个普通插件

### 缺点
- 需要实现 dsh-lifecycle-bootstrap 插件（估时 3d）
- 脚本执行失败不会回滚安装（需要良好的错误处理）

---

## 方案 C3：声明式 assets 注入（长期，独立插件实现）

### 原理

**新增独立插件 `dsh-asset-proxy`**，监听 DSH Web 的 `webserver/index-inject` 事件，当生成 index.html 时，读取所有已安装插件的 `dsh.client.assets` 声明，自动注入 `<script>` 或 `<link>` 标签。

```json
{
  "name": "dsh-raw-html-v2",
  "dsh": {
    "client": {
      "assets": [
        { "type": "script", "src": "/bundles/dsh-raw-html-v2/lib/client.js" }
      ]
    }
  }
}
```

### 流程

```
DSH Web 启动，生成 index.html
    ↓
触发 webserver/index-inject 事件
    ↓
dsh-asset-proxy（独立插件）监听到事件
    ↓
扫描所有已安装插件的 package.json
    ↓
收集 dsh.client.assets 列表
    ↓
向 event.inject 数组 push `<script src="...">`
    ↓
DSH 将修改后的 HTML 发送给浏览器
```

### 架构

**dsh-asset-proxy 插件**（独立实现，不修改 DSH 本体）：

```js
// packages/asset-proxy/src/index.js
export const name = 'dsh-asset-proxy'
export const inject = ['plugin-manager', 'webserver']

export function apply(ctx, config) {
  ctx.effect(() => {
    ctx.on('webserver/index-inject', (event) => {
      const plugins = ctx['plugin-manager'].listInstalled()
      
      for (const plugin of plugins) {
        const assets = plugin.pkg.dsh?.client?.assets || []
        for (const asset of assets) {
          if (asset.type === 'script') {
            event.inject.push(`<script src="${asset.src}"></script>`)
          } else if (asset.type === 'style') {
            event.inject.push(`<link rel="stylesheet" href="${asset.href}">`)
          }
        }
      }
    })
    
    return () => { /* cleanup */ }
  })
}
```

### 优点
- **纯声明**：插件只需声明资源路径，零脚本
- **零风险**：不执行任意代码，只是字符串拼接
- **类型安全**：asset-proxy 可验证路径存在性

### 缺点
- **仅适用简单场景**：只能注入已编译的静态文件，不适合需要构建的复杂插件
- **需要实现 asset-proxy 插件**（估时 2d）

---

## 三种方案的配合使用

**不是互斥的，而是互补的**：

- **dsh-raw-html-v2 这样的简单插件**：
  - 短期用 C1 postInstall（今天就能用）
  - 中期迁移到 C3 声明式注入（零脚本，零风险）
  
- **需要复杂构建的插件（如编译 TypeScript、打包 React）**：
  - 短期用 C1 postInstall
  - 长期用 C2 lifecycle hook（统一调度 + 资源限制）

- **纯前端渲染插件（不需要后端逻辑）**：
  - 直接用 C3 声明式注入（最简洁）

---

## 实施建议

1. **立即可做**：给 dsh-raw-html-v2 加 postInstall 脚本（C1），配合 plugin-manager 审批流文档
2. **阶段2实施**：实现 dsh-lifecycle-bootstrap 插件（C2），dsh-raw-html-v2 迁移到 dsh.lifecycle 声明
3. **阶段3优化**：实现 dsh-asset-proxy 插件（C3），简单插件迁移到纯声明注入

---

## 关键设计原则

**所有方案以独立插件形式实现，不提交 DSH 上游 PR**：
- C1：利用 npm 标准特性，无需改 DSH
- C2：dsh-lifecycle-bootstrap 是普通插件，监听现有事件
- C3：dsh-asset-proxy 是普通插件，监听现有事件

利用 DSH 已有的事件系统（`plugin-manager/install-state`、`webserver/index-inject`）和 cordis API（`ctx.on()`、`ctx.effect()`）在插件层完成所有功能。

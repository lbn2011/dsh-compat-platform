# DSH 插件开发技能大纲

- 时间：2026-11-12
- 作者：captain（t4，基于 t1 研究报告 + t3 方案文档 + 高star插件实测）
- 状态：大纲，用户批准后写入 `~/.dsh/skills/`
- 现有技能：plugin-kit 有 scaffold/verify/migrate（文件存在但无实质内容）；用户技能目录有 archify/db-query/dream-protocol 等通用技能，无 DSH 插件开发专项技能

---

## 0. 现有技能缺口

| 场景 | 现有覆盖 | 缺口 |
|---|---|---|
| 创建 Host 插件骨架 | plugin-kit scaffold（空文件） | 实质内容、client/combined 模板 |
| 客户端代码注入 | 无 | Slot API vs bundle 补丁对比、__ModuleLoader__ 格式 |
| 安装前冲突检测 | 无 | C1-C11 冲突类型、检测命令 |
| 插件不加载的诊断 | 无 | fiber FAILED 读取、PENDING 诊断流程 |
| 资源限制下的测试 | 无 | TasksMax 一等公民、bounded-runner 使用 |

---

## 1. 技能：`dsh-plugin-dev`

**文件路径**（建议）：`~/.dsh/skills/dsh-plugin-dev`

**触发词**：用户说"创建一个 DSH 插件"/"写一个 dsh 插件"/"怎么开发 dsh 插件"

---

### 技能正文大纲

```
## DSH 插件开发完整流程

### 步骤 0：确定插件类型
在开始前，问用户：
- Host-only（后端逻辑）：提供 ctx.service、响应事件、调用 ctx.llm/tools 等
- Client-only（前端 UI）：在 DSH 页面注入 React 组件到 Slot
- Combined（双端）：Host 提供服务 + Client 渲染 UI

### 步骤 1：初始化骨架

**Host 插件最小骨架**：
\`\`\`js
// lib/index.js
export const name = 'my-plugin'
export const inject = ['llm']  // 只写真正需要的，多写一个不存在的 = 永久 PENDING

export function apply(ctx, config) {
  // 注册必须走 effect，保证可逆
  ctx.effect(() => {
    // ... 注册逻辑 ...
    return () => { /* 清理 */ }
  })
}
\`\`\`

**package.json 最小必要字段**：
\`\`\`json
{
  "name": "my-plugin",
  "version": "0.1.0",
  "type": "module",
  "main": "./lib/index.js",
  "exports": { ".": "./lib/index.js" },
  "dsh": {
    "bundle": { "patch": "./cordis.patch.yml" }
  },
  "peerDependencies": {
    "@deepseek-ai/cordis": "^4.0.1"
  }
}
\`\`\`

**cordis.patch.yml 最小模板**：
\`\`\`yaml
- id: my-plugin:main
  name: my-plugin
  config: {}
\`\`\`
行 id 必须以包名为前缀（`<package-name>:<plugin-id>`），否则 plugin-manager 拒绝。

### 步骤 2：本地测试（bounded-runner）
- 测试文件放 `tests/*.test.js`
- 运行命令：`node --test --test-concurrency=1 "tests/*.test.js"`
- 资源检查：TasksMax=32 是紧约束（峰值最多用 ~27），内存 384MiB（峰值通常 <50MiB）

### 步骤 3：安装前冲突检测
运行前先检查（见技能 dsh-conflict-diagnose）：
\`\`\`bash
# 查看当前 profile 已占用的 row id
dsh --profile web --dump-config | grep "^  id:"
\`\`\`

### 步骤 4：打包
\`\`\`bash
npm pack --dry-run  # 先检查 files 字段是否正确
npm pack           # 生成 .tgz
\`\`\`
注意：`npm pack` 的 notice 走 stderr，不要重定向丢失。

### 步骤 5：安装到 profile
\`\`\`bash
dsh plugin --profile web add ./my-plugin-0.1.0.tgz
\`\`\`
或通过 plugin-manager API（GUI 安装）。

### 常见陷阱
- `inject` 多写了宿主没有的服务 → 插件永久 PENDING，无报错
- `ctx.provide()` 与另一个插件冲突 → 硬抛错，fiber 进入 FAILED
- `static provide: [...]` 只是元数据，不是实际注册
- `FiberState` const enum 运行时不可 import，自带映射表：{0:PENDING,1:LOADING,2:ACTIVE,3:FAILED,4:DISPOSED,5:UNLOADING}
- `apply()` 执行时 state=LOADING，不是 ACTIVE；需要"已激活"语义时用 `await fiber`
```

---

## 2. 技能：`dsh-client-injection`

**文件路径**（建议）：`~/.dsh/skills/dsh-client-injection`

**触发词**：用户说"如何在前端注入代码"/"如何扩展 DSH 界面"/"怎么添加 UI 组件"/"Slot API"

---

### 技能正文大纲

```
## DSH 客户端代码注入最佳实践

### 两种路径对比

| 路径 | 稳定性 | 推荐度 | 说明 |
|---|---|---|---|
| **Slot API**（官方） | 高，接口不随版本漂移 | ✅ 推荐 | 通过 SlotMap 声明合并，注册 React 组件 |
| bundle 文本补丁 | 低，锚点会随版本变量名漂移而失配 | ❌ 避免 | 在编译后 JS 中 patch 字符串，rc/alpha 变量名不同会整体失配 |

> dsh-raw-html-v2 从 v1（文本补丁）迁移到 v2（Slot API）的原因正是稳定性——Slot 是稳定扩展点。

### Slot API 使用流程

**1. 声明 package.json**：
\`\`\`json
{
  "dsh": {
    "client": {
      "inject": ["react", "@deepseek-ai/dsh-client-ui-slots", "@deepseek-ai/dsh-client-ui-primitives"],
      "platform": "web"
    }
  }
}
\`\`\`

**2. 客户端文件格式**（`__ModuleLoader__` bundle）：
\`\`\`js
// lib/client.js — 手工维护，不含 JSX，不走 bundler
window.__ModuleLoader__.load({
  id: 'my-plugin',
  factory: function (require) {
    var React = require('react')
    // 获取 slots 服务（client 侧通过 require 获取）
    var slots = require('@deepseek-ai/dsh-client-ui-slots')

    // 注册到 settings.section 槽位
    slots.register('settings.section', {
      key: 'my-plugin-settings',
      component: function MySettings() {
        return React.createElement('div', null, 'My Plugin Settings')
      }
    })
  }
})
\`\`\`

**3. exports 中导出 client 入口**：
\`\`\`json
{
  "exports": {
    ".": "./lib/index.js",
    "./client": "./lib/client.js"
  }
}
\`\`\`

### 已知稳定 Slot 名称（v0.2.2-rc.1）
- `settings.section`（scope: root）——设置面板新增分区
- `conversation.chat.node`（scope: session, keyed: assistant-step）——替换消息渲染
- `tool.call.toolview`（scope: session, keyed: 工具名）——替换工具调用展示
- `sidebar.right.pane.tab`——右侧边栏新增 tab
- `shell.overlay`——命令行覆盖层

### 注意事项
- keyed slot 的 key 要严格匹配（typo = 永不渲染，无报错）
- `lib/client.js` 修改后需刷新页面（HMR 对 client bundle 不生效）
- 修改后先执行 `node --check lib/client.js` 验证语法
- inject 中声明的包如果宿主没有则 slot 注册失败但不报错
```

---

## 3. 技能：`dsh-conflict-diagnose`

**文件路径**（建议）：`~/.dsh/skills/dsh-conflict-diagnose`

**触发词**：用户说"插件冲突了"/"插件不加载"/"插件显示 FAILED"/"插件一直 PENDING"

---

### 技能正文大纲

```
## DSH 插件冲突诊断流程

### 第一步：判断症状类型

| 症状 | 可能原因 | 诊断路径 |
|---|---|---|
| 插件永远不激活、UI 不出现 | C1 依赖缺失（inject 的服务不存在） | → 检查 PENDING |
| 插件加载后报错崩溃 | C2 服务名冲突（重复 provide） | → 检查 FAILED |
| 两个插件同一 UI 位置只有一个显示 | C3 Slot key 冲突 | → 检查 Slot 占用 |
| 插件更新后失效 | C7 宿主版本漂移（bundle 文本补丁锚点失配） | → 迁移到 Slot API |
| 插件启用/禁用互相影响 | C5 配置覆盖优先级混淆 | → layer attribution |

### 第二步：获取 plugin-inventory 快照
通过 Web GUI：设置 → 插件 → 查看各插件 fiberPhase

通过 CLI（如有 dsh-compat-platform 安装）：
\`\`\`bash
./node_modules/.bin/dsh-compat-analyze --profile /tmp/tree.yml
\`\`\`

### 第三步：PENDING 诊断
PENDING = inject 声明的某服务在当前 profile 不存在。
1. 查看插件的 package.json 中 `inject` 字段
2. 对比当前 profile 已提供的服务：`dsh --profile web --dump-config`
3. 检查提供者插件是否已启用且处于 ACTIVE 状态

### 第四步：FAILED 诊断
FAILED = 大概率是重复 `ctx.provide()` 同名服务。
错误特征：`service "xxx" has been registered at <PluginA>`
解决方案（三选一）：
a) 禁用冲突方：`dsh plugin --profile web disable <conflicting-plugin>`
b) 利用 `ctx.isolate('serviceName')` 在遮蔽作用域内运行（需修改插件代码）
c) 更换提供相同服务的另一实现

### 第五步：Slot 冲突诊断
如果 keyed slot 只有一个插件的组件显示：
1. 检查两个插件注册的 key 是否完全相同（大小写敏感）
2. 检查注册顺序（后注册者会替换先注册者的 single slot）
3. 对于 keyed slot 可共存（用不同 key 区分）

### 冲突类型速查（C1-C11）
C1 依赖缺失 · C2 同名服务/rowId · C3 Slot key · C4 瀑布事件顺序
C5 配置优先级混淆 · C6 平台不兼容 · C7 版本漂移
C8 teardown 竞态 · C9 命名空间污染 · C10 事件字符串误用 · C11 包结构非法
```

---

## 4. 技能：`dsh-plugin-test`

**文件路径**（建议）：`~/.dsh/skills/dsh-plugin-test`

**触发词**：用户说"如何测试 DSH 插件"/"写插件测试"/"测试场景"

---

### 技能正文大纲

```
## DSH 插件测试最佳实践

### 资源预算（一等公民）
⚠️ TasksMax=32 是真正的紧约束，不是内存。
- 基线 diagnostics-gui 批次：pids 峰值 27/32（84%），只剩 5 个槽
- 任何"多起一个进程/线程"的测试会先撞 TasksMax，触发 pthread_create EAGAIN 硬失败
- 在设计测试时把 TasksMax 当 budget 管理，就像管内存一样

测试前必须检查：
\`\`\`bash
# 确认 MemAvailable >= 819200 KiB
awk '/MemAvailable/{if($2 < 819200) exit 1}' /proc/meminfo || echo "内存不足"
# 确认无残留 node 进程
pgrep -c node || echo 0
\`\`\`

### 单元测试（Node --test）
\`\`\`bash
# 正确方式：cd 到包目录再 glob
cd packages/my-plugin && node --test --test-concurrency=1 "tests/*.test.js"
# 错误方式（会把目录当文件处理而失败）：
# node --test tests/
\`\`\`

### 集成测试（bounded-runner）
使用 dsh-compat-platform 的 bounded-runner 框架：
1. 复制 `scripts/bounded-runner/` 到新批次目录
2. 在 `policy.sh` 中添加批次前缀到 `br_prefix_allowed` 和 `BR_UNIT_FAMILIES`
3. 重建 `core.manifest`（改 policy.sh 后必须同步）
4. 用绝对路径调用（相对路径返回 77）
5. 证据落盘到 `/data/dsh-ecosystem-test-artifacts/`，不进仓库

### 测试生命周期 hook
测试时验证 cordis 生命周期只需监听：
\`\`\`js
// 监听 install 时机
ctx.on('internal/plugin', fiber => {
  if (fiber.uid !== null) {
    // fiber 创建（state=PENDING）
  } else {
    // fiber 销毁
  }
})
// 监听 activate 完成
ctx.on('internal/status', (fiber, oldState) => {
  const STATE = {0:'PENDING',1:'LOADING',2:'ACTIVE',3:'FAILED',4:'DISPOSED',5:'UNLOADING'}
  console.log(`${fiber.name}: ${STATE[oldState]} → ${STATE[fiber.state]}`)
})
\`\`\`
注意：FiberState const enum 运行时已擦除，不可 import，用上方映射表。

### DOM 测试（不需要浏览器）
用 `@mixmark-io/domino`（已预装在全局模块根）测试 HTML 渲染结构：
\`\`\`js
import domino from '@mixmark-io/domino'
const window = domino.createWindow(htmlContent)
const { document } = window
// 断言 DOM 结构
assert.strictEqual(document.querySelectorAll('.vcp-root').length, 1)
\`\`\`
资源消耗：5000 节点 34.6 MiB / 8 pids，完全在现有 envelope 内。

### 测试记录规范
每次测试写入 `docs/testing/YYYY-MM-DD-<topic>.md`，必须包含：
- 实际代码版本/哈希
- 完整命令
- 结果（TAP 通过数）
- 资源峰值（memory_peak、pids_peak）
- 失败与流程偏差（原样保留，不重跑到绿）
- 原始证据位置（/data/dsh-ecosystem-test-artifacts/...）
```

---

## 5. 安装指令

用户批准后执行以下命令创建技能文件：

```bash
# 技能存放路径：用户级 ~/.dsh/skills/
mkdir -p ~/.dsh/skills

# 生成四个技能文件（内容从本文档的「技能正文大纲」部分提取）
# 注意：每个技能文件是纯文本，包含触发说明 + 分步指令，不是 markdown（DSH 技能格式）
```

**技能格式说明**（DSH 技能文件格式）：
- 文件名 = 技能名（无扩展名）
- 文件内容 = 一段 markdown 或纯文本，直接作为 system-prompt 注入
- 触发词：写在文件开头的 `## 触发词` 或 `Use this skill when:` 段落
- 技能管理：设置 → 技能 分区（dsh-skill-hub 插件提供管理界面）

---

## 6. 参考来源

| 来源 | 学到的模式 | 应用到哪个技能 |
|---|---|---|
| `dsh-our-free-model/src/adapter.js` | 结构式满足接口（不用 instanceof）、多 route 从一个 adapter 实例发布 | dsh-plugin-dev（Provider 设计章节） |
| `dsh-raw-html-v2/lib/client.js` | `__ModuleLoader__.load` 格式、Slot API 注册方式、三态化开关模式 | dsh-client-injection（全部） |
| `docs/capability-seams.md` | Service/Provider/Consumer 三角色、能力缝替换 | dsh-plugin-dev（架构设计） |
| `t2 探针 probes/cordis-conflict.mjs` | 冲突硬抛错行为、ctx.isolate 遮蔽、inject 软等待 | dsh-conflict-diagnose（全部） |
| `t2 探针 probes/cordis-lifecycle.mjs` | 完整 install→ACTIVE→dispose 时序 | dsh-plugin-dev + dsh-plugin-test |
| `t2 探针 probes/domino-snapshot-probe.mjs` | domino 解析 5000 DOM 节点 34.6MiB/8pids | dsh-plugin-test（DOM 测试章节） |

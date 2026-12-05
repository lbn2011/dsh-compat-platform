# DSH 插件生态系统增强方案

- 时间：2026-11-12
- 作者：captain（综合 t1 code-reader + t2 tester 输入）
- 状态：草稿，待用户选择方案后推进实现
- 底座：DSH v0.2.2-rc.1，cordis 4.0.5，Node v24.21.0
- **设计原则**：所有方案以独立插件形式实现，不提交 DSH 上游 PR。利用 DSH 已有的事件系统和 cordis API 完成所有功能扩展。

---

## 0. 核心约束（所有方案共同遵守）

| 约束 | 值 | 来源 |
|---|---|---|
| MemoryMax | 384 MiB（实测基线峰值 45 MiB，余量 8.5×） | 交接文档 §0 |
| **TasksMax = 32**（⚠️ 真正紧约束） | 实测基线峰值 27，余量 5 槽 | t2 实测 |
| CPUQuota | 50% | 交接文档 §0 |
| 不读 config: 值 | 无任何工具输出 profile config: | 决策 D-D |
| certification: false | 所有产物 | 决策 §0.4 |
| 写仅限指定目录 | repair 操作必须 digest-bound | compat-platform 现有约束 |
| FiberState 不可 import | 运行时擦除 const enum | t2 实测 |
| DSH 生产入口不触碰 | http://127.0.0.1:3080 | 交接文档 §0.5 |

---

## 1. 方案A：插件冲突解决机制

### 1.1 问题定义

基于 t1 研究，冲突分为 11 类（C1–C11）。用户关注全部 4 大类：
- **版本依赖冲突**（C1/C7）：inject 缺服务 → fiber pending；peerDep 不满足
- **功能槽位冲突**（C2/C3）：同名 service/tool/slot key 被多插件抢占
- **命名空间冲突**（C2/C9）：同 row id、同工具名、同配置命名空间
- **资源竞争**（C8）：teardown 顺序竞态、端口/文件占用

**t2 实测关键发现**：框架只给两个原语——重复 `ctx.provide()` 硬失败让 fiber FAILED，`ctx.isolate()` 可静默遮蔽。**仲裁策略必须在 SDK 层实现**。

### 1.2 方案选项

---

#### 方案 A1：冲突探测服务（推荐，最小侵入）

**思路**：新建 Host 插件 `dsh-conflict-detector`，订阅运行时事件建立"注册占用表"，只读旁路不干扰主流程。

**架构**：
```
[plugin-manager/changed] ──┐
[tools/change]             ├──▶ ConflictDetector.update()
[slots/changed]            │       ↓
[internal/plugin]  ────────┘   占用表 Map<kind, Map<key, {owner, uid}>>
                                    ↓
                               冲突报告 JSON
                                    ↓
                          plugin-inventory 投影 / diagnostics-ui 页面
```

**实现要点**：
- 订阅 `plugin-manager/changed`（emit）→ 更新 bundle row id 占用表
- 订阅 `tools/change` → 更新 tool 名占用表
- 订阅 `slots/changed` → 更新 slot key 占用表
- 订阅 `internal/status`（emit）→ 检测 fiber FAILED，记录冲突触发
- 状态名映射自带（不 import const enum FiberState）

**优点**：
- 零侵入现有插件加载流程
- 可随时插入/移除，cordis 效果可逆
- 只读旁路，符合 `certification: false` 原则

**缺点**：
- 只能检测已加载阶段的冲突，无法预测"尚未安装"的插件冲突
- 需要插件自己正确通过 `tools/change` 等事件汇报（未托管注册不可见）

**资源估算**：单 Node 进程常驻，Map 数据结构内存可忽略，pids 增加 0（同进程），TasksMax 无压力。

---

#### 方案 A2：安装前静态冲突预检（作为 A1 的前置层）

**思路**：在 `plugin-manager add` 流程前，调用 analyzer 对候选包做「与当前 profile 的冲突矩阵」分析。

**实现要点**：
- 解析候选 tarball 的 `dsh.bundle.patch` 中的 row id
- 读取当前 profile dump（`dsh --dump-config`）中的现有 row id
- 交叉比对：同 id 行 = C2 冲突；peerDep 范围与已装版本 = C1 冲突
- 输出"高/中/低风险"报告，用户选择是否继续

**优点**：
- 在安装前拦截，避免系统进入部分失败状态

**缺点**：
- 只能分析声明层，无法检测 runtime service/slot key 冲突（需要 A1）
- 需要 tarball 检查（已有 compat-platform publish-audit 可复用）

---

#### 方案 A3：冲突消解策略层（独立插件实现，无需上游 PR）

**思路**：以独立插件形式实现仲裁规则，让冲突从"硬 FAILED"降级为"隔离共存"。不修改 DSH 本体或 plugin-manager。

**实现要点**：
- 构建独立插件 `dsh-conflict-arbiter`，在 `apply()` 中订阅 `internal/status` 事件
- 当检测到 fiber 转为 FAILED 且错误信息包含 `"has been registered at"` 时，自动：
  1. 解析冲突的 service name 和已注册方
  2. 调用 `ctx.isolate('serviceName')` 为后装插件创建遮蔽作用域
  3. 重新触发后装插件的 `apply()`（通过 `plugin-manager/operation` 事件请求 reload）
- 声明式优先级规则：插件通过 `dsh.conflicts` 字段声明降级策略
- 版本区间仲裁：多个插件提供同一 service 时选 semver 最高兼容者

**`dsh.conflicts` 声明字段（插件侧约定，arbiter 插件读取）**：
```json
{
  "dsh": {
    "conflicts": {
      "strategy": "isolate",       // "isolate" | "abort" | "replace"
      "priority": 2,               // 数值高者优先
      "fallback": "abort"          // isolate 失败时的兜底策略
    }
  }
}
```

**优点**：
- 彻底解决"后装插件整体 FAILED"问题
- 完全在插件层实现，无需修改 DSH 本体或 plugin-manager
- `ctx.isolate()` 是 cordis 已有 API，不需要上游配合
- 仲裁插件本身也是普通 cordis 插件，可独立安装/卸载

**缺点**：
- `ctx.isolate` 的遮蔽语义需要仔细设计避免副作用（被隔离的 service 对其他消费者不可见）
- 只能在 arbiter 插件加载后生效，无法保护早于 arbiter 加载的冲突
- 重新触发 `apply()` 需要处理 fiber 状态转换的边界条件

**推荐路线图**：先实现 A1（即时价值）→ 再叠加 A2（安装保护）→ 最后推进 A3（独立仲裁插件）。

---

## 2. 方案B：开发工具仓

### 2.1 问题定义

用户要求五种能力：脚手架、测试框架、打包发布、HMR 开发服务器、诊断工具。
t1 发现：dsh-plugin-kit 仅有 3 个 JS Host 模板，缺 client/combined；无 TS/构建支持；admission 是协作式。

### 2.2 方案选项

---

#### 方案 B1：扩展 dsh-plugin-kit（推荐）

**思路**：在现有 `projects/dsh-plugin-kit` 基础上扩展，不新建仓库。

**新增模块**：

| 模块 | 功能 | 优先级 |
|---|---|---|
| `templates/client-slot` | 客户端 Slot 渲染器模板（React + SlotMap 声明） | 高 |
| `templates/combined` | 双端（Host + Client）联合模板 | 高 |
| `cli/conflict-check.js` | 安装前冲突预检（调用 compat-platform analyzer） | 高 |
| `cli/init.js` 扩展 | 新增 `--type client\|combined\|host` 选项 | 中 |
| `tools/hmr-watcher.js` | 监听 `lib/` 变化，通知 profile 触发 `app-boot/config-reload` | 中 |
| `tools/pack-audit.js` | 包装 compat-platform publish-audit + tarball 结构检查 | 中 |

**HMR 开发服务器设计**：
```
[chokidar watch lib/] → 文件变更 → HTTP POST /api/reload → DSH webserver-index-inject
                                      ↓ loader/volatile-update（如支持）
```
注意：HMR 仅在 `dsh web --dev` 时有效（`dsh-hmr` 插件），生产 profile 下不工作。

**优点**：
- 复用现有 plugin-kit 的 admission/scaffold 基础设施
- 一个仓库，维护成本低

**缺点**：
- plugin-kit 是 `private: true`，扩展后若要对外发布需先解除 private 并通过 tarball 审计
- 现有测试 189 条需同步扩展

---

#### 方案 B2：新建独立开发工具仓 `dsh-dev-kit`

**思路**：独立仓库，专注开发体验，不受 plugin-kit 协议/admission 语义约束。

**优点**：
- 更自由的设计空间，可发布为独立 npm 包供社区使用

**缺点**：
- 新增仓库维护成本（CI/测试/发布流程）
- 功能重叠需要与 plugin-kit 明确边界

**推荐**：优先 B1（扩展 plugin-kit），如 plugin-kit 的 private 和 admission 约束阻碍开发体验，再考虑 B2。

---

## 3. 方案C：插件 SDK 扩展（mixin/hook 自动安装）

### 3.1 问题定义

以 dsh-raw-html-v2 为例：当前需要用户手动执行安装脚本，把 assets/vendor 资产部署到正确位置、合并 patch 配置、注入客户端 bundle。用户希望通过 npm 包机制自动完成这些步骤。

### 3.2 现有机制分析

t1/t2 发现：
- `package.json dsh.bundle.patch` → 安装时 plugin-manager 识别并合并配置 ✅
- `package.json dsh.client` → 识别客户端 bundle 入口，注入 `webserver/index-inject` ✅
- **尚无**：资产文件自动部署（assets/vendor 目录）❌
- **尚无**：安装后生命周期 hook ❌

t2 实测：cordis 生命周期注入点是 `internal/plugin`（create/destroy）和 `internal/status`（每次状态迁移），`apply()` 在 `state=LOADING` 时执行。

### 3.3 方案选项

---

#### 方案 C1：利用 npm postinstall 脚本（短期可行）

**思路**：在 `package.json scripts.postinstall` 中添加资产部署脚本，npm install 时自动执行。

```json
{
  "scripts": {
    "postinstall": "node scripts/deploy-assets.js"
  }
}
```

**deploy-assets.js 做什么**：
1. 检测 profile 路径（读 `DSH_PROFILE_PATH` 环境变量或默认路径）
2. 复制 `assets/` 到 profile 下的命名空间目录
3. 追加 `cordis.patch.yml` 条目（幂等）

**优点**：
- 无需 DSH 本体修改，今天就能用
- npm 生态标准做法

**缺点**：
- plugin-manager 的 build 脚本审批机制（`approvedBuilds`）会拦截此脚本，用户需要手动批准
- 部署路径硬编码，多 profile 场景下可能部署到错误位置
- 卸载时不自动清理（无 `preuninstall`）

---

#### 方案 C2：DSH Plugin Lifecycle Hook 扩展（独立插件实现，无需上游 PR）

**思路**：构建独立插件 `dsh-lifecycle-bootstrap`，在自身 `apply()` 中订阅 `plugin-manager/install-state` 和 `plugin-manager/install-log` 事件，当检测到其他插件安装完成时，自动执行该插件声明的 lifecycle 脚本。不修改 DSH 本体的 plugin-manager。

**工作原理**：
1. `dsh-lifecycle-bootstrap` 插件监听 `plugin-manager/install-state` 事件
2. 当某插件进入 `applied` 状态时，读取其 `package.json` 中的 `dsh.lifecycle` 字段
3. 在当前进程内（受 MemoryMax/TasksMax 限制）执行声明的脚本
4. 执行结果写入 `plugin-manager/install-log` 事件流（复用已有机制）

**插件侧声明（约定字段，由 bootstrap 插件读取）**：
```json
{
  "dsh": {
    "bundle": { "patch": "./cordis.patch.yml" },
    "client": { "inject": ["react", "@deepseek-ai/dsh-client-ui-slots"], "platform": "web" },
    "lifecycle": {
      "postInstall": "scripts/deploy-assets.mjs",
      "preUninstall": "scripts/cleanup-assets.mjs"
    }
  }
}
```

**优点**：
- 标准化，对用户透明（插件作者声明 lifecycle，bootstrap 插件自动执行）
- 插件作者不需要写文档教用户手动执行脚本
- 完全在插件层实现，无需修改 DSH 本体
- lifecycle 脚本在 bootstrap 插件的 ctx 内执行，受 sandbox 约束

**缺点**：
- 只能处理 bootstrap 插件加载之后的安装事件（需要 bootstrap 优先加载）
- 脚本执行需要受 TasksMax=32 约束（可能需要串行化）
- 插件作者需要在 `dsh.lifecycle` 中声明脚本路径，不能依赖 npm `postinstall`（plugin-manager 安装不走 npm install）

---

#### 方案 C3：声明式客户端 Bundle 注入增强（独立插件实现，无需上游 PR）

**思路**：构建独立插件 `dsh-asset-proxy`，订阅 `webserver/index-inject` 事件（DSH 已有此事件），在页面加载时自动注入其他插件声明的静态资源。不修改 DSH 本体的 webserver。

**工作原理**：
1. `dsh-asset-proxy` 插件监听 `webserver/index-inject` 事件
2. 扫描当前 profile 中所有已安装插件的 `package.json`
3. 读取 `dsh.client.assets` 声明
4. 在 `index-inject` 事件回调中追加 `<script>` / `<link>` 标签到 HTML 注入列表

**插件侧声明（约定字段，由 asset-proxy 插件读取）**：
```json
{
  "dsh": {
    "client": {
      "inject": ["react", "@deepseek-ai/dsh-client-ui-slots"],
      "assets": [
        { "type": "script", "src": "./assets/vendor/vcp-engine-v1.js" },
        { "type": "style",  "href": "./assets/fonts/fonts.css" }
      ],
      "platform": "web"
    }
  }
}
```

**asset-proxy 插件核心逻辑**：
```js
export const name = 'dsh-asset-proxy'
export const inject = ['webserver']

export function apply(ctx) {
  ctx.effect(() => {
    const off = ctx.on('webserver/index-inject', (event) => {
      const plugins = ctx.pluginManager?.plugins ?? []
      for (const plugin of plugins) {
        const assets = plugin.config?.dsh?.client?.assets ?? []
        for (const asset of assets) {
          if (asset.type === 'script') {
            event.inject.push(`<script src="${resolveAssetPath(plugin, asset.src)}"></script>`)
          } else if (asset.type === 'style') {
            event.inject.push(`<link rel="stylesheet" href="${resolveAssetPath(plugin, asset.href)}">`)
          }
        }
      }
    })
    return () => off()
  })
}
```

**优点**：
- 完全声明式，插件作者零代码（只需在 `package.json` 中声明 assets）
- `webserver/index-inject` 是 DSH 已有事件，不需要上游修改
- asset-proxy 插件本身是普通 cordis 插件，可独立安装/卸载
- DSH host-frontend-static 插件已有静态资源服务能力可复用

**缺点**：
- 需要处理资产路径解析（相对于插件安装目录）
- 需要处理资产版本/缓存问题（URL 加 query 参数或 hash）
- 插件更新后需要刷新页面才能加载新资产

**推荐路线图**：短期先用 C1（postInstall 脚本，审批通过）→ 中期构建独立插件 C2（lifecycle bootstrap）+ C3（asset proxy），全部在插件层实现，不依赖上游 PR。

---

## 4. 方案D：插件检测仓增强

### 4.1 问题定义

用户选择：扩展 `dsh-compat-platform` 现有能力。
t1 发现三大 gap：repair 词汇只有一个操作、无运行时活体冲突分析、无 layer attribution。

### 4.2 增强清单（优先级排序）

---

#### D1：Layer Attribution（高优，P1）

**目标**：显示每个 bundle 行来自哪一层（profile bundles / cordis.patch.yml / home patch / --patch）。

**实现**：扩展 `src/profile-dump.js`，解析各层 patch 文件，构建 `rowId → { layer, patchFile, lineNumber }` 映射表，输出到 combined report 和诊断 GUI。

**复杂度**：中（需解析 yaml 层叠逻辑）。

---

#### D2：Repair 词汇表扩展（高优，P1）

**目标**：从现有唯一的 `set-entry-flag on disabled` 扩展到：

| 操作 | 描述 | 写约束 |
|---|---|---|
| `set-entry-flag on disabled` | 现有 ✅ | fixture 目录 + digest |
| `set-entry-config` | 修改行的 config 字段（指定 key） | 同上 |
| `reorder` | 调整行的加载顺序（前移/后移） | 同上 |
| `disable-conflicting` | 检测到冲突时自动 disable 后装冲突方 | 同上，需冲突报告输入 |
| `patch-insert` | 插入新 patch 行 | 同上 |

**复杂度**：中（复用现有 fixture-applier.js 的写入机制）。

---

#### D3：运行时活体冲突分析（中优，P2）

**目标**：对真实 profile 执行一次受限加载，检测哪些插件实际 FAILED / PENDING，收集冲突报告。

**实现**：扩展 `trusted-extraction-supervisor.js`，在受限 bwrap 沙箱内启动最小 DSH profile，订阅 `internal/status` 事件，记录 FAILED fiber 及其错误（`service "X" has been registered at <A>`）。

**资源评估**：在现有 384MiB / TasksMax=32 下有压力（真实 profile 进程本身就需要 pids），需要独立 envelope 或最小化 profile。

---

#### D4：GUI 可交互增强（独立实现，无需上游 PR）

**目标**：在现有只读诊断页面上增加交互操作（触发 repair、查看 layer attribution、筛选冲突）。

**现状**：`packages/host/src/client.js` 已有 `settings.section` 注册，但功能仅展示静态信息。这些都是 dsh-compat-platform 自有代码，不依赖 DSH 本体修改。

**实现**：
- 增加 `/api/repair-preview` 端点（只读预览，不写文件）
- 增加 `/api/conflict-report` 端点（来自 D1 的冲突探测服务）
- 客户端 JS 增加交互控件
- 利用 Slot API 注入交互组件到 `settings.section`（与 D4 共用同一个 host 包）

**约束**：`packages/host/src/envelope.js` 的 1 MiB 上限和 5 个 ENVELOPE_* 理由不变。交互逻辑通过 `webserver/index-inject` 注入的 client bundle 实现，不走 DSH 本体修改。

---

## 5. 方案E：测试场增强（让 AI 感知 DSH 页面内容）

### 5.1 问题定义

用户希望 AI 能直接知道 DSH 页面显示的内容，获取更多信息。用户选择：DOM 访问 API、浏览器自动化、前端日志收集。

**t2 实测关键约束**：TasksMax=32 是浏览器自动化的硬障碍，默认 envelope 下无法启动 Chrome。

### 5.2 方案选项（两档）

---

#### 方案 E1：轻量档 — DOM 快照 API（推荐默认，零 envelope 改动）

**思路**：在 diagnostics-host 插件上新增两个端点：

**端点 1：`/api/page-snapshot`**
返回当前 DSH 页面的结构性快照（无需浏览器）：
- 从 session/event 流组装消息列表
- 读取 plugin-inventory 获取插件状态
- 读取 slots/changed 事件缓存获取已注册槽位
- 返回 JSON：`{ messages[], plugins[], slots[], activeSession }`

**端点 2：`/api/frontend-log`（WebSocket）**
- 在 `webserver/index-inject` 时注入轻量前端脚本
- 脚本捕获 `console.error`、`window.onerror`、React 渲染错误
- 通过 WebSocket 发送到 host 插件
- host 插件缓存最近 100 条日志，`/api/frontend-log` 端点读取

**资源评估**（基于 t2 domino 探针数据）：
- `/api/page-snapshot`：纯 Node.js，pids +0，内存 ~5 MiB
- WebSocket 日志：同进程，pids +0，内存 ~2 MiB（100 条缓冲区）

**优点**：
- 完全在现有 TasksMax=32 / 384MiB envelope 内工作
- AI 可立即获得插件状态、槽位注册情况、前端错误
- 实现简单，复用已有基础设施

**缺点**：
- 无布局信息、无 CSS 效果、无截图
- 只能反映"结构"，不能验证"视觉正确性"

---

#### 方案 E2：重型档 — Headless Chrome 真实渲染（可选，需独立 envelope）

**t2 验证结论**：内存层面可行（重负载 171 MiB / 44.5%），但需要：
- 独立 envelope：`TasksMax >= 256`
- Chrome 二进制预置到 `/data`（278 MB，冷装 9m30s）
- bwrap 参数：`--no-sandbox --disable-dev-shm-usage`
- **不在批次内安装**

**实现思路**：
- 新建独立批次 `scripts/browser-snapshot-batch/`，独立 envelope（TasksMax=256）
- 使用预装的 puppeteer-core + `/data/chrome-headless-shell`
- 提供：截图对比、DOM 断言、交互测试、CSS 验证

**优点**：真实渲染，可验证 CSS / 布局 / 交互

**缺点**：
- 根盘 97% 满，278MB 二进制需要放 `/data`，需要用户手动预装
- TasksMax=256 的 envelope 需要新建，不复用现有 bounded-runner 配置
- 冷启动开销大，不适合频繁 CI

**推荐路线图**：默认部署 E1（今天可做）→ 用户需要截图验证时按需启用 E2（需要用户预装 Chrome 并扩展 envelope）。

---

## 6. 方案F：开发技能（Skills）完善

### 6.1 现有技能状态

plugin-kit 已有（`scaffold/verify/migrate`），但：
- 无 client/combined 模板引导
- 无冲突诊断技能
- 无测试场景生成技能

### 6.2 新增技能清单

| 技能名 | 触发场景 | 核心指令 |
|---|---|---|
| `dsh-plugin-dev` | 用户说"创建一个 DSH 插件" | 引导选择类型(host/client/combined)→ scaffold → 本地测试 → 冲突检查 → pack → install |
| `dsh-conflict-diagnose` | 用户说"插件冲突了" / "某插件不加载" | 1) 收集 plugin-inventory 点快照 2) 看 fiber FAILED 信息 3) 识别冲突类型(C1-C11) 4) 给出 repair 建议 |
| `dsh-client-injection` | 用户说"如何在前端注入代码" | Slot API 模式(稳定) vs bundle 文本补丁(脆弱)对比 → 给出 `declare module SlotMap` 模板 → 注意 slot key 命名 |
| `dsh-plugin-test` | 用户说"如何测试我的插件" | bounded-runner 模板 → 资源预算计算(TasksMax 一等公民) → 证据落盘规范 |

### 6.3 技能来源建议

从高 star 参考插件学习的关键模式：
- **dsh-our-free-model**：多 adapter 抽象层（`src/adapter.js`）→ `dsh-plugin-dev` 技能中的"多 provider 设计"章节
- **dsh-raw-html-v2**：Slot API 使用（`lib/client.js`）+ `tryLoadConfigSchema()` 降级模式 → `dsh-client-injection` 技能
- 官方文档：`docs/capability-seams.md`（capability seam 模式）→ 所有插件技能的架构章节

---

## 6.5 四仓库开发工作分配

基于"独立插件、不提交上游 PR"的设计原则,4个仓库的开发任务如下:

### dsh-compat-platform (检测与修复平台)

**阶段1 (P0-P1)**
- **A1 冲突探测服务** → `packages/analyzer` 新增模块,订阅 `plugin-manager/changed` + `tools/change` + `slots/changed` 事件,实时构建占用表,检测 C1-C11 冲突
- **A2 安装前静态预检 CLI** → 扩展 `analyzer`,新增命令扫描 patch/peerDeps 交叉比对
- **D1 Layer Attribution** → 扩展 `src/profile-dump.js`,解析各层 patch 构建 `rowId → { layer, patchFile, lineNumber }` 映射
- **D2 Repair 词汇扩展** → `packages/repair` 新增 `set-entry-config`/`reorder`/`disable-conflicting`/`patch-insert` 操作
- **E1 DOM 快照 API** → `packages/host` 新增 `/api/page-snapshot` + `/api/frontend-log` 端点,前者从 session/event 流组装消息列表,后者通过 WebSocket 收集前端日志

**阶段2 (P2)**
- **D3 运行时活体冲突分析** → 扩展 `trusted-extraction-supervisor.js`,在受限沙箱内启动最小 profile,订阅 `internal/status` 收集 FAILED fiber

**阶段3 (独立插件实现)**
- **C2 lifecycle bootstrap 插件** → 新建插件包,监听 `plugin-manager/install-state`,执行其他插件的 `dsh.lifecycle` 脚本
- **C3 asset proxy 插件** → 新建插件包,监听 `webserver/index-inject`,注入其他插件声明的 `dsh.client.assets`
- **A3 conflict arbiter 插件** → 新建插件包,监听 `internal/status`,检测 FAILED 时自动 `ctx.isolate()` 创建遮蔽作用域
- **D4 GUI 交互增强** → `packages/host/src/client.js` 增加交互控件,新增 `/api/repair-preview` + `/api/conflict-report` 端点

### dsh-plugin-kit (插件开发工具)

**阶段1 (P1)**
- **B1 新增模板** → `templates/client-slot` (客户端 Slot 渲染器) + `templates/combined` (双端联合)
- **B1 CLI 扩展** → `cli/conflict-check.js` (调用 compat-platform analyzer),`cli/init.js` 新增 `--type client|combined|host` 选项
- **B1 开发工具** → `tools/hmr-watcher.js` (监听 lib/ 变化通知 profile reload),`tools/pack-audit.js` (包装 compat-platform publish-audit + tarball 结构检查)

**阶段1后合并 dsh-agent-test-driver**
- 将 `src/internal/driver-core.js`、`src/policy.js`、`src/provenance.js` 移入 `packages/test-driver/`
- 3 个工具注册逻辑变为新模板 `host-test-driver`
- policy allowlist 复用 plugin-kit 的 admission 机制
- 282 条测试同步迁移(driver-core 是纯函数,测试不需要 host)
- 理由: 该仓库定位"让 AI 通过 DSH 原生接口测试插件",与 plugin-kit 的 `scaffold`/`verify` 形成互补(plugin-kit 负责创建,test-driver 负责运行时测试)。合并后减少 4 仓 → 3 仓维护成本,工具链从开发到测试一体化

**已完成**
- **F 技能** → 4 个新技能 SKILL.md 已写入 `skills/` 目录 (plugin-dev, client-injection, conflict-diagnose, plugin-test)

### dsh-compat-spec (协议规范)

当前协议状态: 348行规范文档, 683行验证器实现, 105个测试全通过。导出 `validateDeclaration()`、`RESOURCE_KINDS=['tool','service']`、5个错误码。configSchema 外层检查 only(D-E 设计决策)。

**协议扩展(P0,方案硬依赖)**

**新增 resource kind `"slot"`**

当前 `RESOURCE_KINDS = ['tool', 'service']`,无法表达 Slot 占用声明。方案 A2(安装前静态预检)需要检测 C3 Slot key 冲突,前提是 declaration 能声明 Slot 占用:

```json
{
  "kind": "slot",
  "name": "settings.section",
  "scope": "plugin"
}
```

不加这个,静态预检只能扫描 patch.yml 里的 row id,无法发现两个插件注册了同一个 single slot。

实施清单:
- `src/index.js`: `RESOURCE_KINDS` 新增 `'slot'`
- `spec/declaration-protocol.md`: §4 resource 表格新增 `"slot"` kind 说明
- `conformance/positive/`: 新增 1-2 个包含 slot resource 的正向测试
- `conformance/negative/`: 新增 1 个 slot kind typo 的负向测试
- 测试: 确保 105 个测试 + 新增测试全通过

**协议扩展(P2,可选)**

**新增 resource kind `"event"`**

方案 A1 冲突探测服务可以从 declaration 中静态读取事件订阅关系,检测 C4 瀑布顺序冲突和 C10 事件字符串误用:

```json
{
  "kind": "event",
  "name": "plugin-manager/changed",
  "scope": "consume"
}
```

也可以让 A1 运行时动态发现,不是硬依赖,可延后到 A1 实现时再决定。

**稳健性加固(P1)**

当前验证器 105 测试全通过,但有 3 项实战加固:

1. **输入大小限制** → `validateDeclaration()` 加可选参数 `{ maxResources?: number, maxCapabilities?: number }`,超限返回 `INVALID_VALUE`。防止 10MB 巨型 JSON 在 384MiB 内存下 OOM。

2. **configSchema warning 输出** → 启用已存在的 `severity: 'warning'`。当 configSchema 外层检查通过但未做 schema 语义验证时,附加 warning: `"configSchema outer-shape only, not schema-validated"`。避免下游误把"外层通过"当"配置契约有效"。当前 `SEVERITIES` 已导出 `['error', 'warning']` 但 warning 从未使用,正好启用。

3. **补充 conformance 向量** → 新增 3-5 个向量:
   - 超大 `resources` 数组(性能边界)
   - `configSchema` 为复杂嵌套对象时的外层检查
   - `capabilities.required` 和 `optional` 交叉重复(代码有检查但无向量)

**不需要扩展的内容**

- **capability 语义**: spec §3 明确定义为 opaque label,无注册表无语义。方案 A3 需要的"支持 isolate 降级"通过 package.json 的 `dsh.conflicts` 字段表达,由独立插件直接读取,不改 spec。
- **dsh.conflicts/lifecycle/assets 约定字段**: 放在 package.json 的 `dsh` 对象里,不纳入 declaration 协议。spec 定位是"验证声明语法",不是"描述插件的一切元数据"。
- **深层嵌套栈溢出**: 验证器是迭代不是递归,每层只读已知字段,无风险。
- **DUPLICATE_FIELD 检测**: spec §8 已正确标注为 JSON 语言固有限制(JSON.parse 擦除重复键),4 个 structural 向量标记 `unimplemented`,这是设计决策不是缺陷。

### dsh-agent-test-driver (AI 测试驱动)

阶段1后合并进 dsh-plugin-kit。当前状态: host-only plugin, 3 个工具 (test_driver_status/enable/invoke), invoke 因 ownership 问题无法成功, src/internal/driver-core.js 使用 port-injection 模式(纯函数,可 mock), 11 个测试文件, 无 bin/CLI。合并方案见 dsh-plugin-kit 章节。

---

## 更新后的仓库职责

| 仓库 | 职责 | 变更 |
|---|---|---|
| **dsh-compat-spec** | 协议规范 + validator | 新增 `slot` resource kind(P0)、可选 `event` kind(P2)、3 项稳健性加固(P1) |
| **dsh-plugin-kit** | 插件开发工具 + 测试驱动 | 合并 test-driver,新增 client/combined 模板、conflict-check CLI、HMR、pack-audit |
| **dsh-compat-platform** | 检测/修复/诊断/冲突探测 | A1/A2/D1/D2/E1 + 阶段3 独立插件(C2/C3/A3/D4) |
| ~~dsh-agent-test-driver~~ | ~~AI 测试驱动~~ | → 合并进 plugin-kit |

---

## 6.5 四仓库开发工作分配

基于"独立插件、不提交上游 PR"的设计原则，4个仓库的开发任务如下：

### 1. dsh-compat-platform (检测与修复平台)

**阶段1 (P0-P1)**
- **A1 冲突探测服务** → `packages/analyzer` 新增模块，订阅 `plugin-manager/changed` + `tools/change` + `slots/changed` 事件，实时构建占用表，检测 C1-C11 冲突
- **A2 安装前静态预检 CLI** → 扩展 `analyzer`，新增命令扫描 patch/peerDeps 交叉比对
- **D1 Layer Attribution** → 扩展 `src/profile-dump.js`，解析各层 patch 构建 `rowId → { layer, patchFile, lineNumber }` 映射
- **D2 Repair 词汇扩展** → `packages/repair` 新增 `set-entry-config`/`reorder`/`disable-conflicting`/`patch-insert` 操作
- **E1 DOM 快照 API** → `packages/host` 新增 `/api/page-snapshot` + `/api/frontend-log` 端点，前者从 session/event 流组装消息列表，后者通过 WebSocket 收集前端日志

**阶段2 (P2)**
- **D3 运行时活体冲突分析** → 扩展 `trusted-extraction-supervisor.js`，在受限沙箱内启动最小 profile，订阅 `internal/status` 收集 FAILED fiber

**阶段3 (独立插件实现)**
- **C2 lifecycle bootstrap 插件** → 新建插件包，监听 `plugin-manager/install-state`，执行其他插件的 `dsh.lifecycle` 脚本
- **C3 asset proxy 插件** → 新建插件包，监听 `webserver/index-inject`，注入其他插件声明的 `dsh.client.assets`
- **A3 conflict arbiter 插件** → 新建插件包，监听 `internal/status`，检测 FAILED 时自动 `ctx.isolate()` 创建遮蔽作用域
- **D4 GUI 交互增强** → `packages/host/src/client.js` 增加交互控件，新增 `/api/repair-preview` + `/api/conflict-report` 端点

---

### 2. dsh-plugin-kit (插件开发工具)

**阶段1 (P1)**
- **B1 新增模板** → `templates/client-slot` (客户端 Slot 渲染器) + `templates/combined` (双端联合)
- **B1 CLI 扩展** → `cli/conflict-check.js` (调用 compat-platform analyzer)，`cli/init.js` 新增 `--type client|combined|host` 选项
- **B1 开发工具** → `tools/hmr-watcher.js` (监听 lib/ 变化通知 profile reload)，`tools/pack-audit.js` (包装 compat-platform publish-audit + tarball 结构检查)

**阶段1后合并 dsh-agent-test-driver**

当前 test-driver 仓库状态：host-only plugin，3 个工具 (test_driver_status/enable/invoke)，invoke 因 ownership 问题无法成功，src/internal/driver-core.js 使用 port-injection 模式(纯函数，可 mock)，11 个测试文件，无 bin/CLI。

合并理由：该仓库定位"让 AI 通过 DSH 原生接口测试插件"，与 plugin-kit 的 `scaffold`/`verify` 形成互补(plugin-kit 负责创建，test-driver 负责运行时测试)。合并后减少 4 仓 → 3 仓维护成本，工具链从开发到测试一体化。

合并方案：
- 将 `src/internal/driver-core.js`、`src/policy.js`、`src/provenance.js` 移入 plugin-kit 的 `packages/test-driver/`
- 3 个工具注册逻辑变为新模板 `host-test-driver`
- policy allowlist 复用 plugin-kit 的 admission 机制
- 282 条测试同步迁移(driver-core 是纯函数，测试不需要 host)

**已完成**
- **F 技能** → 4 个新技能 SKILL.md 已写入 `skills/` 目录 (plugin-dev, client-injection, conflict-diagnose, plugin-test)

---

### 3. dsh-compat-spec (协议规范)

**当前协议状态**

348行规范文档 + 683行验证器实现 + 105个测试全通过。导出 `validateDeclaration()`、`RESOURCE_KINDS=['tool','service']`、5个错误码。configSchema 外层检查 only(D-E 设计决策)。

**协议扩展(P0，方案硬依赖)**

**新增 resource kind `"slot"`**

当前 `RESOURCE_KINDS = ['tool', 'service']`，无法表达 Slot 占用声明。方案 A2(安装前静态预检)需要检测 C3 Slot key 冲突，前提是 declaration 能声明 Slot 占用：

```json
{
  "resources": [
    {
      "kind": "slot",
      "name": "settings.section",
      "scope": "plugin"
    }
  ]
}
```

不加这个，静态预检只能扫描 patch.yml 里的 row id，无法发现两个插件注册了同一个 single slot。

**实施清单**：
- `src/index.js`: `RESOURCE_KINDS` 新增 `'slot'`
- `spec/declaration-protocol.md`: §4 resource 表格新增一行 `"slot"` kind 说明
- `conformance/positive/`: 新增 1-2 个包含 slot resource 的正向测试
- `conformance/negative/`: 新增 1 个 slot kind typo 的负向测试
- 测试：确保 105 个测试 + 新增测试全通过

**协议扩展(P2，可选)**

**新增 resource kind `"event"`**

方案 A1 冲突探测服务可以从 declaration 中静态读取事件订阅关系，检测 C4 瀑布顺序冲突和 C10 事件字符串误用：

```json
{
  "resources": [
    {
      "kind": "event",
      "name": "plugin-manager/changed",
      "scope": "consume"
    }
  ]
}
```

也可以让 A1 运行时动态发现，不是硬依赖，可延后到 A1 实现时再决定。

**稳健性加固(P1)**

当前验证器 105 测试全通过，但有 3 项实战加固：

1. **输入大小限制** → `validateDeclaration()` 加可选参数 `{ maxResources?: number, maxCapabilities?: number }`，超限返回 `INVALID_VALUE`。防止 10MB 巨型 JSON 在 384MiB 内存下 OOM。

2. **configSchema warning 输出** → 启用已存在的 `severity: 'warning'`。当 configSchema 外层检查通过但未做 schema 语义验证时，附加 warning: `"configSchema outer-shape only, not schema-validated"`。避免下游误把"外层通过"当"配置契约有效"。当前 `SEVERITIES` 已导出 `['error', 'warning']` 但 warning 从未使用，正好启用。

3. **补充 conformance 向量** → 新增 3-5 个向量：
   - 超大 `resources` 数组(性能边界)
   - `configSchema` 为复杂嵌套对象时的外层检查
   - `capabilities.required` 和 `optional` 交叉重复(代码有检查但无向量)

**不需要扩展的内容**

- **capability 语义**：spec §3 明确定义为 opaque label，无注册表无语义。方案 A3 需要的"支持 isolate 降级"通过 package.json 的 `dsh.conflicts` 字段表达，由独立插件直接读取，不改 spec。
- **dsh.conflicts/lifecycle/assets 约定字段**：放在 package.json 的 `dsh` 对象里，不纳入 declaration 协议。spec 定位是"验证声明语法"，不是"描述插件的一切元数据"。
- **深层嵌套栈溢出**：验证器是迭代不是递归，每层只读已知字段，无风险。
- **DUPLICATE_FIELD 检测**：spec §8 已正确标注为 JSON 语言固有限制(JSON.parse 擦除重复键)，4 个 structural 向量标记 `unimplemented`，这是设计决策不是缺陷。

---

### 4. dsh-agent-test-driver (AI 测试驱动)

**阶段1后合并进 dsh-plugin-kit**

见 dsh-plugin-kit 章节的合并方案。

---

## 6.6 更新后的仓库职责

| 仓库 | 职责 | 变更 |
|---|---|---|
| **dsh-compat-spec** | 协议规范 + validator | 新增 `slot` resource kind(P0)、可选 `event` kind(P2)、3 项稳健性加固(P1) |
| **dsh-plugin-kit** | 插件开发工具 + 测试驱动 | 合并 test-driver，新增 client/combined 模板、conflict-check CLI、HMR、pack-audit |
| **dsh-compat-platform** | 检测/修复/诊断/冲突探测 | A1/A2/D1/D2/E1 + 阶段3 独立插件(C2/C3/A3/D4) |
| ~~dsh-agent-test-driver~~ | ~~AI 测试驱动~~ | → 合并进 plugin-kit |

---

## 7. 实施路线图

### 阶段 1（即时，不依赖 DSH 本体修改）

| 优先级 | 任务 | 方案 | 仓库 | 估时 |
|---|---|---|---|---|
| P0 | compat-spec 新增 `slot` resource kind | spec | dsh-compat-spec | 1d |
| P0 | compat-spec 输入大小限制 + warning 输出 + conformance 补充 | spec | dsh-compat-spec | 2d |
| P0 | 冲突探测服务（订阅事件建占用表） | A1 | dsh-compat-platform | 2d |
| P0 | 安装前静态冲突预检 CLI | A2 | dsh-compat-platform | 1d |
| P0 | Layer attribution 显示 | D1 | dsh-compat-platform | 2d |
| P0 | DOM 快照 API（`/api/page-snapshot`） | E1 | dsh-compat-platform | 1d |
| P1 | Repair 词汇表扩展 | D2 | dsh-compat-platform | 2d |
| P1 | 前端日志收集（WebSocket） | E1 | dsh-compat-platform | 1d |
| P1 | plugin-kit client/combined 模板 | B1 | dsh-plugin-kit | 3d |
| P1 | 合并 test-driver → plugin-kit | — | dsh-plugin-kit | 2d |
| P2 | dsh-conflict-diagnose 技能 | F | ~/.dsh/skills | 0.5d |
| P2 | dsh-plugin-dev 技能 | F | ~/.dsh/skills | 0.5d |

### 阶段 2（中期，需要用户决策/资源准备）

| 任务 | 方案 | 前置条件 | 估时 |
|---|---|---|---|
| Headless Chrome 测试场 | E2 | 预装 Chrome 到 /data，根盘清理至 ≥3GB | 3d |
| 运行时活体冲突分析 | D3 | 独立 envelope 设计 | 3d |
| npm postInstall hook | C1 | plugin-manager 审批流程确认 | 1d |

### 阶段 3（独立插件实现，不依赖 DSH 上游）

| 任务 | 方案 | 仓库 | 估时 |
|---|---|---|---|
| Lifecycle hook bootstrap 插件 | C2 | dsh-compat-platform 或独立包 | 3d |
| 声明式 assets 注入代理插件 | C3 | dsh-compat-platform 或独立包 | 2d |
| 冲突消解策略层（isolate 仲裁） | A3 | 独立插件 `dsh-conflict-arbiter` | 5d |
| GUI 可交互增强 | D4 | dsh-compat-platform host 包 | 3d |

**设计原则**：阶段 3 全部以独立插件形式实现，不提交 DSH 上游 PR。利用 DSH 已有的事件系统（`plugin-manager/install-state`、`webserver/index-inject`、`internal/status`）和 cordis API（`ctx.isolate()`、`ctx.on()`、`ctx.effect()`）在插件层完成所有功能。

---

## 8. 关键技术选择建议

**Q：方案 C（raw-html 自动安装）优先用 C1（postInstall）还是 C2（DSH lifecycle hook）？**
推荐先 C1：postInstall 脚本 + plugin-manager 审批流，今天就能用，不阻塞用户。C2 作为独立插件（`dsh-lifecycle-bootstrap`）同样不依赖上游 PR，可在 C1 验证后作为标准化方案构建。C3（asset-proxy）也是独立插件，与 C2 并行推进。

**Q：浏览器自动化要不要现在做？**
建议暂不做 E2 重型档：根盘仅剩 1.4GB，Chrome 需要 278MB，安装后只剩 ~1.1GB 空余，风险高。先做 E1 轻量档，等根盘有更多空间时再启用 E2。

**Q：工具仓是扩展 plugin-kit 还是新建 dsh-dev-kit？**
推荐 B1 扩展 plugin-kit：现有 189 条测试、admission 机制、scaffold 基础设施都是有价值的基础。除非 plugin-kit 的 private 和 admission 约束与开发体验产生不可调和的矛盾。

---

## 附录：关键事实锚点

- 冲突原语：`ctx.provide()` 重复 = 硬 FAILED；`ctx.isolate()` = 静默遮蔽；`inject` 缺依赖 = 软 PENDING
- 注入点：`internal/plugin`（创建/销毁）/ `internal/status`（每次状态迁移）/ `internal/update`（否决热更新）
- 资源紧约束：TasksMax=32（基线峰值 27，余量 5 槽），内存 384MiB（峰值 45MiB，余量 8.5×）
- Chrome 启动：TasksMax=32 下 pthread_create EAGAIN 硬失败，最低需 TasksMax=64
- domino DOM 快照：34.6MiB / 8pids，零 envelope 改动
- FiberState const enum 运行时擦除，SDK 需自带映射表
- Layer attribution 目前是 plugin-inventory 明确声明的 gap

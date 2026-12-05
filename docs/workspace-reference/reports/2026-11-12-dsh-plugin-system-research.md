# DSH 插件系统与现有工具研究报告（t1）

- 时间：2026-11-12
- 作者：code-reader（t1，attempt 335243d9）
- 来源：`/data/dsh-source-v0.2.2-rc.1/`（DSH v0.2.2-rc.1 源码）、`/data/dsh-plugins-reference/`（参考插件）、`/root/dsh-ecosystem-spec/projects/`（plugin-kit / compat-platform / compat-spec / agent-test-driver）
- 用途：为「插件冲突解决 / 工具仓 / 插件 SDK 扩展 / 检测仓增强 / 测试场 / 开发技能」提供事实底座

---

## 0. 一句话结论

DSH 的一切都是 Cordis 插件，运行态由「profile → 有序 bundle → cordis.patch.yml → home patch → --patch 叠加」逐层拼装；扩展点在 **Host 侧 = Service(ctx.X) + 类型化事件 + 可逆 effect**、**Client 侧 = SlotMap 声明合并的槽位** 两类。现有工具（plugin-manager / plugin-market / plugin-inventory / compat-platform / plugin-kit）覆盖了「安装—启停—只读盘点—静态声明校验」，但在**运行期冲突检测、依赖/槽位/事件竞争分析、冲突消解与自动修复、插件组合的可复现测试**上存在明显 gap。

---

## 1. 插件系统扩展点清单（hooks / slots / events）

### 1.1 插件模型与加载机制（Host）
- 插件 = 实现 `Service` 的对象：`{ name, inject?, apply(ctx, config)? }` 或 Service 子类。`inject` 声明依赖服务，**由依赖关系决定加载顺序**，缺服务则 fiber 保持 pending（这是参考插件 dsh-our-free-model 只在 `inject` 里写 `['llm']` 的原因：多写一个宿主没有的服务会让整个插件永久不激活）。
- 一切注册都是**可逆副作用**：`ctx.effect()` / `ctx.on()` 返回 disposer，reload/teardown 时反序回卷 → 这是「安全卸载」的基础，也是插件冲突（重复注册、泄漏）的关键点。
- 组合层次：**Profile**（home 中命名的组合，含 bundles + 树外插件 + 用户 `cordis.patch.yml`）→ **Bundle**（`dsh.bundle.patch` 指向补丁文件，patchable）→ 行按 `id` 定位，操作 = 替换整行 config 或插入新行。叠加顺序：profile 的 bundles → `cordis.patch.yml` → home patch → `--patch`；preset patch 在 `config.plugins` 内部以相同优先级应用。
- HMR：base 默认开 `dsh-hmr`（仅配置热更），headless/SDK/ACP 关闭。
- Bundle group：`base`（共享核心，仅 patch）、`acp-app`、`web-app`、`headless`、`sdk-app`、`sdk-minimal`（独立完整树）。安装外部 bundle：`dsh plugin --profile <name> add <pkg>`。

### 1.2 服务扩展点（ctx.<key> 一览，来自 architecture.md「新行为放哪里」表）
| 需求 | 扩展点 |
|---|---|
| 模型 provider | `ctx.llm` adapter |
| 面向模型的能力 | `ctx.tools`（schema 汇入 prompt） |
| 单会话能力集 | agent preset（可选 isolate realm） |
| Shell 后端 | `ctx.shell` |
| 终端 | `ctx.terminals` |
| 人类命令 | `ctx.commands` |
| 后台任务 | `ctx.jobs` |
| Webhook | `ctx.webhookRuntime` |
| FS 访问/策略 | `ctx.fs` / `fs/*` 事件 |
| 沙箱 | `ctx.sandbox` |
| 拦截 request/tool/turn | `agent/*`、`tools/*` 事件（`agent/turn-stopping` 可终止回合） |
| 注入模型可见上下文 | `agent.inject()` |
| UI/编辑器集成 | 驱动 `ctx.agents` + 从 `session/event` 渲染 |
| Web Chat 节点 | `ConversationNodeDefinition` + keyed renderer |
| 持久状态 | 扩展 `SessionEventMap` |
| 会话标题/目标/分叉/持久化 | `ctx.sessionTitle` / `ctx.goals` / `ctx.agents.create(...)` / `SessionPersistence` |
| 面向单 agent 注册 | `agent.ctx`（scoped） |

**能力缝（capability seam）**：= 可替换能力，含三角色（Service Definition / Provider / Consumer）。换一个 provider 即换掉整个产品（fs+subprocess 共享执行世界 → 远端沙箱同时移动 Bash/PTY/LSP）。subagent provider 也是同一接口多实现。

### 1.3 事件系统（hooks/events）
派发 5 种模式（模式是公共契约，带 `@mode` 标注）：
- **emit**：不 await，按注册序观察，无返回
- **waterfall**：不 await，环绕中间件，监听器 `(...args, next)`，`next()` 委托、不调 `next()` 即短路（拦截/改写主通道，如 `system-prompt/assemble`、`llm/stream`、`approval/request`、`fs/*-intent`）
- **parallel**：await，全部并发，无返回
- **serial**：await，按注册序，有返回
- **bail**：不 await，按注册序直到某监听器 bail

**插件管理相关事件（重点，全部在 `packages/boot/plugin-manager/src/types.ts` 声明）**：
| 事件 | 模式 | 含义 |
|---|---|---|
| `plugin-manager/operation` | parallel | 每次服务调用 started/settled/unknown，带 operation id |
| `plugin-manager/changed` | emit | profile 的 plugins/bundles/组合变更完成（外部 HMR 改动不触发） |
| `plugin-manager/install-log` | emit | 安装 run 输出分块（stdout/stderr/exitCode） |
| `plugin-manager/install-state` | emit | 安装阶段 installing/cancelling/applying（按 registry attempt） |
| `plugin-manager/update-state` | emit | 更新步骤 checking/removing/installing/restoring |
| `plugin-market/changed` | — | 市场变更（`plugin-market/src/types.ts:168`） |

**其它相关事件**：
- 生命周期/热更：`hmr/change`、`hmr/reload`（`boot/hmr/src/index.ts`）
- 动态包/内省：`cordis/dynamic-package`、`cordis/dynamic-retract`、`cordis/inspect-query(-resolved)`、`cordis/request-run(-resolved)`（`extensions/cordis-host-runner/src/types.ts:383-401`）
- 工具管线：`tools/pre-execute`、`tools/execute`、`tools/post-execute`、`tools/result`、`tools/change`（`core/tools/src/events.ts`）
- Agent：`agent/pre-step`、`agent/request-error`、`agent/turn-stopping`、`agent/created/status/error`
- Prompt：`system-prompt/assemble`(waterfall)、`system-prompt/change`
- FS：`fs/write-intent`、`fs/edit-intent`、`fs/delete-intent`(waterfall)、`fs/observed`
- LLM：`llm/stream`(waterfall)、`llm/adapters-updated`、`llm/models-updated`
- 审批/问答：`approval/request`、`user-questions/request`（均 waterfall）
- 会话：`session/created/disposed/event/flush`
- 其它：`skills/change`、`settings/document-updated`、`subagent/start|end|provider-added|removed`、`webserver/index-inject`（emit，Web index 注入 tap：connection/inspector/modules/remote-access/shortcuts/ui-*）
- **未正式声明的 infra 字符串**：`internal/plugin`、`internal/service`、`internal/status`、`loader/volatile-update`、`slots/changed`（UI 渲染器发出）、`theme/change`、`locale/change`、`connection/reset`、`internal/config`

### 1.4 客户端 Slot 体系（渲染槽位 = 前端扩展点）
- 每个 UI 包通过 `declare module '@deepseek-ai/dsh-client-ui-slots' { interface SlotMap { ... } }` **声明合并**槽位契约；槽位定义含 `kind: 'single' | 'keyed'`、`scope: 'root' | 'session' | 'session-maybe'`、`owner`（props 类型）、可选 `inline`、`keyProps`。
- 注册：`register()` 一次贡献组件 + 可声明子槽位/状态座位/业务面；keyed 槽按 `key` 分派（如 `tool.call.toolview` 按工具名分派，typo 永不渲染）。
- 运行时可观测：`slots/changed` 事件；`ctx.slots` 的 `inject(key)`/`entries`/`spec`/`subscribe`/`getVersion`。
- 已确认的实际槽位名（节选）：`conversation.chat.node`、`conversation.session`、`conversation.header`、`conversation.session.header(.utilities)`、`conversation.user.text.node`、`conversation.input.overlay`、`conversation.view`、`conversation.hero.agentPreset`、`tool.call.toolview`、`settings.section`、`settings.general.item`、`settings.launcher`、`settings.trigger`、`sidebar.*`（brand.mark/brand.name/toggle.badge/workspaces/sidebar.right.pane.tab/…）、`shell.overlay`、`plugins.item`、`workspace.toast`、`main.conversation`、`root`（运行时内建）。
- 旧式补丁（bundle 内联 `case"html"`）在新版本变量名漂移下会失配 —— 这正是 dsh-raw-html-v2 改用 Slot API 的背景：**Slot 是稳定扩展点，bundle 文本补丁是脆弱扩展点**。

### 1.5 配置系统
- 每个插件可有 Schemastery `Config`（`apply(ctx, config)` 第二参）；参考插件证明「schema 不可用时降级」模式（dsh-raw-html-v2 用 `tryLoadConfigSchema()`，静态 import 链只剩 `node:` 内建 → 依赖残缺也能加载）。
- 配置修改来源：plugin-manager 只翻转 `cordis.patch.yml` 里最后一处匹配 override 的 `disabled`（bundle 层 + 剩余 profile patch 已给出目标状态时不写），home/invocation patch 优先级更高、不被记录。
- 运行时配置目录：见 `docs/config-catalog.md`。

---

## 2. 常见冲突类型与检测方法

从源码、参考插件与现有工具能力归纳出的冲突谱系：

| # | 冲突类型 | 典型成因 | 现有可探测手段 | 检测缺口 |
|---|---|---|---|---|
| C1 | **依赖缺失/版本不满足** | `inject` 声明的服务在该组合里不存在 → fiber 永久 pending | plugin-inventory 的 `fiberPhase=pending`；startup 检查 `engines.dsh`/peer 不满足直接拒绝 | 「pending 是缺依赖还是上游慢」无法区分；无依赖图闭包校验 |
| C2 | **同一 row id / 同一服务被重复注册** | 两个 bundle 声明同 `id` 行；两插件都 `ctx.effect` 注册同名 tool/service | tools/change、slots/changed 事件；plugin-inventory 只读快照 | **无跨插件注册冲突检测**（谁抢占了同名 tool/service/slot key 无告警） |
| C3 | **Slot key 冲突 / 覆盖** | 两个插件 keyed 到同一 `tool.call.toolview` key，或都占 single 槽（后者替换前者） | 无 | 无「槽位占用者清单 + 覆盖关系」检测 |
| C4 | **瀑布事件顺序敏感 / 互相短路** | 多个 provider 同时拦截 `llm/stream`、`system-prompt/assemble`、`fs/*-intent` | 无 | 无事件订阅者拓扑与顺序可视化；无法预测短路后果 |
| C5 | **配置覆盖优先级混淆** | bundle 层 vs profile patch vs home patch vs --patch 叠加，禁用/覆盖互相抵消 | `dsh --profile web --dump-config` 可看最终树；compat-platform `profile-dump` 汇总行窗口 | **dump 是最终态，不显示「哪一层贡献了哪一行」**（plugin-inventory 明确「No layer attribution」） |
| C6 | **平台不兼容** | bundle 声明只支持某 Host（web/desktop） | plugin-manager `unsupported-platform` 检查 | 仅平台位，无更细的 Host 能力/API 版本矩阵 |
| C7 | **宿主版本/API 漂移** | DSH 升级后插件 import 的模块/导名消失、bundle 文本补丁锚点失配 | compat-platform 静态分析 + runtime 提取（import vs activation 失败分离）；plugin-manager `incompatible-version` + 版本豁免 | 版本豁免默认不授权、需人工 `accept-risk`；无「自动匹配可用版本区间」 |
| C8 | **资源泄漏 / teardown 顺序竞态** | Cordis 并发销毁顶层 effect，非反序 → cleanup 与宿主 effect 竞争（plugin-kit 明确记录该限制） | 无 | 无「卸载后残留注册」检测 |
| C9 | **命名空间污染** | 状态文件/RPC 通道/配置命名空间未隔离（raw-html v1/v2 刻意隔离） | 无 | 无命名空间占用冲突检测 |
| C10 | **事件/infra 字符串误用** | 插件发出 draft 未声明的事件串（`internal/*` 等），订阅方匹配不到 | 无 | 无事件契约符合性检查 |
| C11 | **pkg 结构非法** | 缺 `dsh.bundle.patch`、exports 子路径缺失、plugin 行 id 未按「包名前缀」规则 | plugin-manager `not-bundle`；plugin-kit 生成时保证行 id = `<package-name>:<plugin-id>` | 无通用「包清单 lint」（peer 版本组合、files 漏项） |

**检测方法现状**：
- **静态**：compat-platform analyzer（声明 JSON 校验，59 测试）、compat-spec validator（`validateDeclaration`，协议 `0.1.0-draft.1`/`0.2.0-draft.1`，能力 `required/optional`、`resources[].{kind,name,scope}`）。
- **只读运行态**：plugin-inventory（`pluginInventory/list`，点快照、无历史、无层归属）、compat-platform profile-dump（行窗口 + guard 列表 + 可选 identity）。
- **受限执行**：compat-platform runtime（bwrap 沙箱 5 阶段，import vs activation 失败分离，隔离网络）。
- **安装期**：plugin-manager 的 `inspect`（registry/path/git/tarball 形态预检）、版本/引擎兼容检查、平台检查。

---

## 3. 现有工具能力 gap

### 3.1 plugin-manager（`packages/boot/plugin-manager`）
- ✅ 提供：列表/启停/安装/移除/更新/版本列举/版本豁免/registry 回退/Build 脚本审批/诊断日志事件流。
- ❌ 缺口（README 自陈 + 观察）：
  - 无**冲突检测**：安装前后不校验与现有插件的服务/工具/槽位/id 竞争。
  - 无**依赖图**：不做 bundle→row→module→service 的闭包与环检测。
  - 更新=remove+install 两步，中间可被其它操作插入（非原子）。
  - 无更新回滚细粒度（失败后只能重装旧版本）。
  - 「package-moved」等仅报 restart-required，不自动修复。
  - Web 端整组审批、无按包选择。

### 3.2 plugin-market / plugin-inventory
- ✅ market 提供官方目录；inventory 提供只读快照（entryId、moduleName、enabled、fiberPhase、preset 组合行、`conditional` 门）。
- ❌ **无层归属**（哪层引入该行）、**无历史/订阅**、**不可变更**、**不标冲突**。

### 3.3 compat-platform（检测仓）
- ✅ 静态分析、admission 诊断、combined report、快照比较、profile-dump、repair（仅 `set-entry-flag` on `disabled`，写仅限调用方指定 fixture 目录）、trusted extraction、打包审计、bounded-runner。
- ❌ 缺口：
  - **repair 词汇表只有一个操作**（`set-entry-flag` on disabled）——不能修依赖/版本/槽位冲突。
  - **无运行期活体冲突检测**（analyzer 从不执行插件；runtime 只观察合成 fixture，非真实插件 loadability 判定）。
  - **无跨插件竞争分析**（服务/tool/slot 同名、瀑布顺序）。
  - **无 GUI 可交互修复**（client 包为空，显示页只读、未真浏览器验证）。
  - **无版本矩阵/兼容证书**（明确「不认证任何组合」）。

### 3.4 plugin-kit（脚手架/协议）
- ✅ 三模板（host-tool / host-tool-managed / host-tool-admitted）、声明 `0.1.0-draft.1`、cleanup/admission 协调器、scaffold/verify/migrate 技能。
- ❌ **仅 3 个 JS Host 模板**；`client`/`combined` 模板 deferred 且拒绝；无 TS/构建；admission 是**协作式**（不拦截未托管注册、不跨进程）；teardown 顺序非保证。

### 3.5 compat-spec
- ✅ 声明协议 + 参考验证器 + JSON Schema + 一致性向量。
- ❌ **未做 Host/活体验证**；`scope` 无语义词汇表（只是静态标签）；config schema 关键字未求值。

### 3.6 agent-test-driver（测试场雏形）
- ✅ 向 agent 暴露「读隔离测试 DSH 状态 / 请求启停 allowlist 行 / 请求调用 allowlist 工具」三类工具，fail-closed provenance。
- ❌ **invoke 因 ownership 无法成功**；校验者=模型（不验证会话审批）；只能启停既定 entry，不能编排多插件冲突场景 / 断言渲染与槽位。

**总体 gap 概括**：现有工具是「安装器 + 只读望远镜 + 静态体检」，缺少「**冲突的运行时探测与自动消解**」「**依赖/服务/槽位/事件的拓扑分析**」「**可复现的多插件冲突测试场**」「**层归属与优先级可视化**」。

---

## 4. 可行的扩展方向

按团队目标（冲突解决 / 工具仓 / SDK 扩展 / 检测仓增强 / 测试场 / 开发技能）给出可落地方向，尽量复用官方 seam：

### 4.1 插件冲突解决
1. **冲突探测服务（新 Host 插件）**：订阅 `plugin-manager/changed` + `tools/change` + `slots/changed` + `loader` 状态，构建「注册占用表」（tool 名 / service key / slot(key) / row id / 状态文件路径），产出冲突报告；只读、可并入 plugin-inventory 投影。
2. **依赖拓扑与环检测**：静态解析各插件 bundle patch 行 + `inject` + module import，构建 bundle→row→module→service 图，检测环、悬空依赖、版本交集。
3. **瀑布事件订阅者注册表**：从事件矩阵生成「某事件的所有订阅者与顺序」，预测短路后果（复用 `docs/event-producer-consumer.md` 生成机制）。
4. **冲突消解策略**：优先级仲裁（谁 wins 的声明式规则）、命名空间自动隔离建议、失败隔离（一个插件失败不影响宿主 fiber）。
5. **可逆修复**：扩 compat-platform repair 词汇表：从当前唯一 `set-entry-flag` 扩展到 `set-entry-config`、`reorder`、`disable-conflicting` 等，仍受「写仅限调用方指定目录 + digest 绑定审批 + 写后校验」约束。

### 4.2 工具仓（tool repo）设计
- **目录元数据增强**：参照 awesome-dsh-plugin 的索引构建器（npm 下载/star/readme/capability 探测），补全「能力声明（capabilities.required/optional）、槽位占用、事件订阅、平台、Host 版本区间」字段，供安装前冲突预判。
- **安装前预检**：把 plugin-manager `inspect` 与 analyzer 结合，在 `add` 前给出「与当前 profile 的潜在冲突清单」。

### 4.3 插件 SDK 扩展
1. 补 plugin-kit 的 **client / combined 模板**（Slot 渲染器 + Host 半身），解决「前端扩展无脚手架」的空白。
2. **声明式槽位/事件契约**进 declaration.json：把插件占用的 slot key、订阅的事件、注册的 tool/service 名纳入 `capabilities/resources`，让静态分析能算冲突（当前 declaration 只有 `capabilities` 与 `resources[].kind/name/scope`，未覆盖 slot/event）。
3. **admission 升级为非协作可观测**：用事件镜像（监听 tools/change、slots/changed）做「影子账本」，不必拦截即可发现未托管抢占（仍不跨进程，但覆盖面更大）。
4. **版本区间语义**：把 `engines.dsh` 从「精确字面量」升级为可校验的兼容区间 + 自动豁免建议。

### 4.4 检测仓（compat-platform）增强
- 增加 **运行时活体分析**（real profile loadability，而非仅 fixture）；
- 增加 **layer attribution**：解析 layering 各层，标注「该行/该 disabled 来自哪一 patch」；
- 增加 **冲突/拓扑分析器**与 **repair 扩展**；
- 把 **GUI 只读页** 升级为可交互诊断（需要 client 包 + bundle + build，这是明确缺口）；
- 复用 bounded-runner 做可复现批量校验。

### 4.5 测试场
1. 扩 agent-test-driver：突破 ownership 限制，支持**编排多插件冲突场景**（脚本化 load/enable/invoke/slot-render + 断言），fail-closed provenance 保留。
2. **隔离 profile 快照测试**：一键用临时 profile + home 跑「安装一组冲突插件 → 采集 registry/事件/槽位 → 断言冲突被检出/被消解」，输出可复现 receipt。
3. 渲染测试：DOM shim 内执行 slot 渲染器（compat-platform 已有页面脚本 DOM shim 先例）。

### 4.6 开发技能（Skills）
- **scaffold/verify/migrate** 已存在，可追加：`diagnose-conflict`（给冲突报告解读+修复建议）、`test-scenario`（生成测试场脚本）、`declare-capabilities`（从代码推导 declaration 的 slot/event/tool 资源）。

---

## 附：关键事实锚点（供后续引用）
- 插件 = `{name, inject, apply(ctx,config)}`；inject 缺服务 → pending（`packages/core`，cordis-primer）。
- 五派发模式 @mode：emit/waterfall/parallel/serial/bail；waterfall=环绕中间件可短路。
- 层叠：bundle 层 → cordis.patch.yml → home patch → --patch；patch 按 row id 操作。
- plugin-manager 事件：`plugin-manager/{operation,changed,install-log,install-state,update-state}`。
- Slot 声明：`declare module ui-slots { interface SlotMap }`，kind=single/keyed，scope=root/session/session-maybe。
- plugin-manager 管理操作只翻转 `disabled`（最后一处匹配 override）。
- plugin-inventory：点快照、无层归属、无历史、不可变更。
- compat-platform repair 词汇表仅 `set-entry-flag` on `disabled`，写限 fixture 目录。
- plugin-kit 仅 3 个 JS Host 模板，client/combined deferred；admission 协作式、teardown 顺序非保证。
- agent-test-driver：invoke 因 ownership 不可成功；fail-closed provenance。

## 参考文件索引
- 架构/模型：`docs/architecture.md`、`docs/cordis-primer.md`、`docs/capability-seams.md`、`docs/event-producer-consumer.md`
- 插件管理：`packages/boot/plugin-manager/{README.md,src/types.ts,src/install-spec.ts}`、`packages/boot/hmr/src/index.ts`、`packages/boot/plugin-market`
- 盘点：`packages/host/plugin-inventory/{README.md,src/types.ts}`
- 槽位：`packages/client/ui-slots/src/index.ts`、`packages/client/ui-{layout,sidebar,settings,tool,conversation}/.../slots.ts`
- 参考插件：`dsh-raw-html-v2/{package.json,lib/index.js,lib/client.js,cordis.patch.yml,README.md}`、`dsh-our-free-model/{package.json,index.js,cordis.patch.yml}`
- 平台：`projects/dsh-plugin-kit/README.md`、`projects/dsh-compat-platform/README.md`、`projects/dsh-compat-spec/README.md`、`projects/dsh-agent-test-driver/README.md`

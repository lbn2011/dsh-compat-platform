# 插件增强基线测试记录（2026-11-12）

任务：`t2 — 验证现有能力与探索扩展可行性`
执行人：tester　机器：`/root/dsh-ecosystem-spec`　Node `v24.21.0`　cordis `4.0.5`

本文件是三件事的实测记录：**（1）现有批次 baseline 与资源余量**、**（2）插件生命周期可注入点清单（含可运行片段）**、**（3）浏览器自动化可行性结论**。
所有结论都来自本机实跑，命令与原始数字可复现；探针脚本收录在 `docs/testing/probes/`。

---

## 0. 结论速览（TL;DR）

| 项 | 结论 |
|---|---|
| 基线批次 | **绿**：`acceptance_exit=0`，5 项断言全 pass，TAP **22/22**，约 **3.2 s** |
| 内存余量 | 峰值 **45.0 MiB / 384 MiB = 11.7 %**，余量约 **8.5×** |
| 任务/线程余量 | pids 峰值 **27 / 32 = 84 %** —— **这才是真正的紧约束，只剩 5 个槽位** |
| cordis 生命周期 | **没有** `ready` / `dispose` 事件；释放走 `ctx.effect()` 清理函数，时序观测走 `internal/status` / `internal/plugin` |
| 服务冲突 | 同名服务重复 `ctx.provide()` **硬抛错**并令该 fiber 进入 FAILED；**不是** last-wins，也没有内置仲裁 —— 冲突解决必须由上层策略插件实现 |
| 浏览器自动化 | Playwright 未装、Puppeteer 未装、系统无 Chrome。**实测 headless Chrome 在 384 MiB 内可跑通**（96 MiB 常规 / 171 MiB 重负载），但**必须放宽 `TasksMax=32`** 且需 `--no-sandbox` |
| 推荐 | 检测场分两档：`domino` DOM 快照档（34.6 MiB、8 pids，**零 envelope 改动**）为默认；headless Chrome 档为可选重型档，需要独立 envelope（`TasksMax>=256`） |

---

## 1. 基线批次：现有环境与资源峰值

### 1.1 执行

```bash
bash /root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/diagnostics-gui-run/run.sh
```

```
run_dir=/data/dsh-ecosystem-test-artifacts/runs/20261111T163601Z-diagnostics-gui-1538510-26214
acceptance_exit=0
real 0m3.177s
```

### 1.2 逐项断言（`case-verdict.txt`）

```
acc_smoke_verdict=pass
acc_envelope_verdict=pass
acc_carrier_verdict=pass
acc_refusal_verdict=pass
acc_test_file_verdict=pass
acc_yaml_snapshot=identical
acc_origin=http://127.0.0.1:40983
```

### 1.3 测试文件（`test-file/summary.txt`）

```
test_file=tests/client.test.js tests/gui.test.js
cwd=/root/dsh-ecosystem-spec/projects/dsh-compat-platform/packages/host
exit=0
tap_tests=22  tap_pass=22  tap_fail=0
```
`tap-fields.txt`：`tests=22 pass=22 fail=0 cancelled=0 skipped=0 todo=0` → **22/22 通过**，与预期一致。

### 1.4 资源峰值与限制

`peaks.txt` / `requested.txt` / `status.txt`：

| 指标 | 实测峰值 | envelope 限制 | 占比 |
|---|---|---|---|
| 内存 `memory_peak` | `47181824` B = **45.0 MiB** | `MemoryMax=402653184` (384 MiB) | **11.7 %** |
| 任务数 `pids_peak` | **27** | `TasksMax=32` | **84.4 %** |
| CPU | 50 % quota，`nr_throttled` 少量 | `CPUQuota=50%` | — |
| 运行时 | 3.2 s（含两次 carrier 启停） | `RuntimeMaxUSec=120000000` (120 s) | 2.7 % |
| Node heap 上限 | — | `NodeHeapMiB=192` | — |

`memory_peak_state=measured`、`pids_peak_state=measured`，`oom_events: oom 0 oom_kill 0`，`terminal_ok=yes`、`phase=completed`、`write_failures=0`。
内存门禁：`MemAvailableKiB=2116684` ≫ `minimum_kib=819200`，通过。

### 1.5 对扩展方案的含义（重要）

1. **内存不是瓶颈，PIDs 才是。** 现有批次只用了 11.7 % 内存，但已吃掉 84 % 的 `TasksMax`。任何"多起一个宿主进程 / 多开一组 worker 线程"的扩展，会先撞 `TasksMax=32`，而不是先 OOM。
2. `TasksMax=32` 的实测行为是 **`pthread_create: Resource temporarily unavailable (11)`**（见 §3.3），即**启动即失败**，不是优雅降级。
3. 想在同一批次里跑浏览器自动化，必须**新开 envelope**（提高 `TasksMax`），或走 §3.4 的轻量替代路线。

---

## 2. 插件生命周期 hook 清单

### 2.1 事实修正：cordis 4.0.5 没有 `ready` / `dispose` 事件

在 `@deepseek-ai/cordis@4.0.5` 的 `src/events.ts` 中，公共事件只有一组 `internal/*`：

| 事件 | 签名 | 派发方式 | 用途 / 可注入点 |
|---|---|---|---|
| `internal/plugin` | `(fiber)` | emit | fiber **创建**（uid 已分配，state 仍 PENDING）与**销毁**（`uid=null`）各一次。唯一的"插件已挂载 / 已卸载"广播点 |
| `internal/status` | `(fiber, oldValue)` | emit | **每一次**状态迁移：`PENDING→LOADING→ACTIVE`、`ACTIVE→UNLOADING→PENDING/DISPOSED`、`→FAILED` |
| `internal/config` | `(this: Fiber, config, next)` | **waterfall** | 注入生效、激活前解析原始 config；`next()` 可改写/否决 config |
| `internal/update` | `(this: Fiber, config, noSave, next)` | **waterfall** | config 热更新；**不调用 `next()` 即否决更新**（HMR / 重载钩子） |
| `internal/get` | `(ctx, name, error, next)` | waterfall | 服务读取拦截（缺服务时 `error` 非空，可代偿提供） |
| `internal/set` | `(ctx, name, value, error, next)` | waterfall | 服务写入拦截（返回 boolean） |
| `internal/service` | `(name, value)` | emit | 服务绑定观察（核心无生产者，纯扩展点） |
| `internal/listener` | `(name, listener, prepend)` | **bail** | 监听注册拦截；返回非空值**替换**原注册 |
| `internal/dispatch` | `(mode, name, args, thisArg)` | emit | 事件派发前观察（仅非 `internal/*` 事件） |

`FiberState`：`0=PENDING, 1=LOADING, 2=ACTIVE, 3=FAILED, 4=DISPOSED, 5=UNLOADING`。
⚠️ **踩坑**：`FiberState` 是 `const enum`，**运行时被擦除、不可 import**（`does not provide an export named 'FiberState'`）。SDK 若要暴露状态名，必须自带映射表。

### 2.2 三个真正的"安装 / 激活 / 释放"注入点

| 阶段 | 机制 | 说明 |
|---|---|---|
| **install**（注册） | `ctx.plugin(plugin, config)` → 返回 `Fiber` | 同步返回即已触发 `internal/plugin`（state=PENDING），随后 `_refresh()` 解析依赖 |
| **activate** | 插件体 `apply(ctx, config)` / class `constructor`+`[symbols.init]` | **在 `state=LOADING` 时执行**，`await fiber` 完成后才是 ACTIVE |
| **dispose** | `ctx.effect(body)` 返回的清理函数；以及 `fiber.dispose()` | 清理按 fiber 树**由内向外**执行；`ctx.on()` / `ctx.provide()` 注册的东西自动随 fiber 释放 |
| 依赖门控 | 静态 `inject: ['svc']` | 服务缺失时 fiber **停在 PENDING 不报错**，服务一出现自动激活 |
| 服务导出 | `ctx.provide(name, value, check)` | ⚠️ 静态 `provide: [...]` **只是元数据**，不注册任何东西；实际注册必须调 `ctx.provide()` |

### 2.3 实测时序（`probes/cordis-lifecycle.mjs` 原始输出）

```
    2.22ms  internal/plugin  uid=1 state=PENDING          ← install
    2.37ms  internal/status  uid=1 PENDING -> LOADING
    2.38ms  root.plugin() returned  uid=1 state=LOADING
    2.51ms  apply() enter  config={"a":1}                  ← activate 体，此时 state=LOADING
    2.55ms  effect() body
    2.70ms  service provided  probeService=42
    2.79ms  microtask after apply  uid=1
    2.83ms  internal/status  uid=1 LOADING -> ACTIVE       ← 激活完成
    2.98ms  await fiber resolved (ACTIVE)  state=ACTIVE
    3.01ms  probe/ping received  n=7
    3.12ms  internal/plugin  uid=2 state=PENDING           ← 动态消费者 ctx.inject()
    3.22ms  consumer inject callback  value=42
    3.24ms  consumer active  uid=2
    3.41ms  internal/plugin  uid=null state=ACTIVE          ← dispose 开始（uid 已清空）
    3.53ms  internal/status  uid=null ACTIVE -> UNLOADING
    3.57ms  internal/status  uid=2 ACTIVE -> UNLOADING
    3.67ms  effect() cleanup (dispose)                     ← 真正的释放点
    3.70ms  internal/status  uid=2 UNLOADING -> PENDING
    3.72ms  internal/status  uid=null UNLOADING -> DISPOSED
    3.73ms  fiber.dispose() await done  state=DISPOSED uid=null
    3.73ms  service after dispose  has=false               ← 服务随 fiber 消失
```

关键结论：
- `apply()` 内 `ctx.fiber.state === LOADING`（`{"fiberStateDuringApply":"LOADING"}`）→ **不要在 `apply` 里假设自己已 ACTIVE**；需要"已激活"语义时用 `ctx.on('internal/status')` 或 `await fiber`。
- 释放**先于**状态变 DISPOSED，顺序稳定：`internal/plugin(uid=null)` → `UNLOADING` → effect cleanup → `DISPOSED`。
- 服务**自动反注册**，无需手工清理（`service after dispose has=false`）。

### 2.4 冲突语义实测（`probes/cordis-conflict.mjs`）

```json
{
  "afterA": "A",
  "duplicateProvide": { "threw": true, "message": "service \"svc\" has been registered at <A>", "code": null },
  "afterB": "A",
  "bFiberState": 3,
  "bothAlive": { "a": 2, "b": 3 },
  "bStore": [],
  "isolatedChild": "C",
  "rootStill": "A",
  "dState": 0,
  "dStateAfterProvide": 2,
  "dApplied": true
}
```

- **同名服务重复 provide = 硬失败**：后到者抛 `service "svc" has been registered at <A>`，其 fiber 变 `3=FAILED`，先到者保持不变（`a=2`）。**框架不做 last-wins，也不做仲裁** —— 这正是"插件冲突解决"必须在新 SDK 里补的一层。
- **`ctx.isolate('svc')` 可静默遮蔽**：子作用域内 `C` 生效，父作用域仍是 `A`（`isolatedChild="C"`, `rootStill="A"`）。这是**无冲突共存**的现成原语，可作为"冲突降级为作用域隔离"的实现基础。
- **`inject` 门控是软等待**：`inject: ['missingSvc']` 时 `dState=0`（PENDING，不报错）；提供者出现后自动转 `2=ACTIVE` 并执行 `apply`。这对"可选依赖 / 后装插件"非常友好。

### 2.5 DSH 侧的扩展命名空间（本机扫描所得，供 SDK 扩展对齐）

- **loader（配置式安装，plugin-manager 走这条）**：`loader/entry-init`、`loader/partial-dispose`、`loader/patch-context`；loader 自身监听 `internal/plugin`、`internal/config`、`internal/update`。
- **host**：`webserver/index-inject`（多个 client 包消费，页面注入点）、`app-boot/config-reload`、`cordis/request-run` / `cordis/dynamic-package` / `cordis/dynamic-retract`（动态装/卸包）。
- **agent / session / tools**：`turn/start`、`turn/end`、`step/start`、`step/end`、`tools/pre-execute`、`tools/post-execute`、`tools/execute`、`session/created`、`session/disposed`、`session/flush`、`request/context`。
- 结论：**插件 SDK 扩展不必自造总线**，`internal/plugin` + `internal/status` + `internal/update` 已能覆盖 install/activate/dispose/reload 四个时机；缺的是"冲突仲裁 + 能力声明 + 版本兼容"这三件策略层的事。

---

## 3. 浏览器自动化可行性

### 3.1 现状盘点

| 检查项 | 结果 |
|---|---|
| `playwright` (npm) | **未安装** |
| `puppeteer` / `puppeteer-core` | **未安装**（本次实测临时装到 `/data/pw-probe`） |
| `~/.cache/ms-playwright` | **不存在** |
| `chromium` / `google-chrome` / `chrome` / `headless_shell` | **系统中均无** |
| `jsdom` | 未安装 |
| `@mixmark-io/domino` | **已安装**（`/www/server/nodejs/v24.21.0/lib/node_modules/@mixmark-io/domino`，随 turndown 引入） |
| `@xterm/headless` | 已安装 |
| 磁盘 | `/` 28G/30G（**97 % 已用，仅剩 1.1 GB**）；`/data` 有 8.6 GB 空余 |
| 网络 | `registry.npmjs.org` HTTP 200 可达 |
| CPU | 2 核 |

### 3.2 实测方案与带宽

- `npm i puppeteer-core@24`：**6 s**，57 MB（`/data/pw-probe`）。
- `npx puppeteer browsers install chrome-headless-shell`：**9 分 30 秒**，下载 `chrome-headless-shell@157.0.8103.50`，落地 `/root/.cache/puppeteer/...`，**278 MB**（二进制本身 211 619 152 B）。
  → 冷启动成本高且吃根盘（已 97 %），**任何 CI 批次都不应在线现装**；如采用必须预置到镜像并放 `/data`。

### 3.3 384 MiB 内实跑结果（统一起见：`MemoryMax=402653184`、`MemorySwapMax=0`、`CPUQuota=50%`）

| 场景 | `TasksMax` | 结果 | `memory_peak` | `pids_peak` |
|---|---|---|---|---|
| runner 现行 envelope 原样 | **32** | ❌ **启动失败** | 35.7 MiB（未真正起来） | **32（撞顶）** |
| 单进程 + `--single-process --no-zygote` | 64 | ✅ ok，856 ms | 53.3 MiB（13.9 %） | 50 |
| 单进程 | 128 | ✅ ok，773 ms | 54.2 MiB（14.1 %） | 52 |
| **多进程（默认）** | 128 | ✅ ok，1 049 ms | **92.8 MiB（24.2 %）** | 88 |
| 多进程 | 256 | ✅ ok，987 ms | 93.2 MiB（24.3 %） | 91 |
| **重负载**（5000 DOM + canvas 3000 图元 + 1280×2000 截图） | 256 | ✅ ok，1.5 s，PNG 109 KB | **171.0 MiB（44.5 %）** | 86 |

失败原文（`TasksMax=32`）：

```
ERROR:base/threading/platform_thread_posix.cc:162] pthread_create: Resource temporarily unavailable (11)
ERROR:base/task/thread_pool/worker_thread.cc:190] Check failed: !thread_handle_.is_null().
```

**结论：**
1. **内存层面可行**：即便 5000 节点 + canvas + 截图，峰值 171 MiB = 384 MiB 的 44.5 %，`oom_events: oom_kill 0`。
2. **PIDs 层面不可行（在现行 envelope 下）**：Chrome 至少要 ~88 个任务槽，`TasksMax=32` 直接 `pthread_create` 失败。这是**硬阻塞**，不是调参能绕过的（单进程 + 64 也还是要 50 个槽）。
3. **沙箱可行性已验证**：在 runner 同形状的 bwrap 下（`--ro-bind / / --dev /dev --proc /proc --tmpfs /tmp --unshare-pid --unshare-ipc --unshare-uts`）headless shell **正常跑通**（`ok:true`，204 ms，含 click 交互），前提是 `--no-sandbox`（与现有 carrier 做法一致）+ `--disable-dev-shm-usage`。

### 3.4 推荐路线（按优先级）

**第一档（默认，零 envelope 改动）—— DOM 快照 + 结构断言**
用已装好的 `@mixmark-io/domino` 解析渲染后 HTML，断言结构/类名/文本/属性，验证"这份 HTML 该渲染成什么"。

`probes/domino-snapshot-probe.mjs` 实测（5000 节点，`TasksMax=32` 不动）：
```
{"title":"probe","lis":5000,"firstLiClass":"r0","textSample":"row 2","htmlBytes":207855,"ms":690,"ok":true}
memory_peak=36278272  (34.6 MiB = 9.0 %)
pids_peak=8
```
→ **34.6 MiB / 8 pids**，完全落在现有 envelope 内，可随现有批次同进程跑。局限：无布局、无 CSS 生效、不执行 JS —— 因此要配"渲染前 DOM"与"期望结构"的 diff，而不是像素比对。

**第二档（可选重型，需独立 envelope）—— headless Chrome 真实渲染**
条件：`TasksMax>=256`、`MemoryMax` 维持 384 MiB 可行但建议留到 512 MiB 以吸收大型页面抖动、Chrome 二进制预置（278 MB，放 `/data` 而非 `/`）、`--no-sandbox --disable-dev-shm-usage --disable-gpu`，且**不要在批次内安装**。
适用：需要验证真实布局/点击/CSS 交互（本实测已验证 `page.click()` → DOM 变更生效）。

**不推荐**：Playwright 完整包（带浏览器管理 + 更多常驻依赖），在 97 % 满的根盘和 32 槽 envelope 下只会更糟。

---

## 4. 给下游任务的输入

- **检测仓/测试场**：默认走 domino 快照档（零改动）；需要真渲染时新开 envelope 并把 TasksMax 抬到 ≥256。
- **插件 SDK 扩展**：生命周期只需暴露 `install`(=`internal/plugin`, state=PENDING) / `activate`(apply 内 state=LOADING，`await fiber` 后 ACTIVE) / `dispose`(effect cleanup，`internal/plugin uid=null` 起头)。**不要**去找 `ready`/`dispose` 事件，它们不存在。
- **插件冲突解决**：框架只提供"重复 provide 即 FAILED"和"`ctx.isolate` 遮蔽"两个原语，**仲裁策略必须在 SDK 层实现**（建议：能力声明 + 版本约束 + 冲突时降级为 isolate 作用域，而不是让后装插件整体 FAILED）。
- **测试场资源模型**：把 `TasksMax` 当作一等预算；现有批次 27/32 已很紧，任何"多进程"扩展都要显式重新标定。

## 5. 复现方式

```bash
# 1. 基线批次
bash /root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/diagnostics-gui-run/run.sh

# 2. 生命周期 / 冲突探针（无需额外依赖）
node /root/dsh-ecosystem-spec/docs/testing/probes/cordis-lifecycle.mjs
node /root/dsh-ecosystem-spec/docs/testing/probes/cordis-conflict.mjs

# 3. 轻量档（无额外依赖）
node /root/dsh-ecosystem-spec/docs/testing/probes/domino-snapshot-probe.mjs

# 4. 重型档（需 /data/pw-probe 下的 puppeteer-core 与已下载的 headless shell）
systemd-run --scope --collect -q -p MemoryMax=402653184 -p MemorySwapMax=0 \
  -p TasksMax=256 -p CPUQuota=50% /bin/bash /data/pw-probe/measure.sh

# 5. bwrap 兼容性复核
bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp \
  --unshare-pid --unshare-ipc --unshare-uts --die-with-parent \
  --chdir /data/pw-probe -- /usr/bin/env -i PATH=/usr/bin:/bin HOME=/tmp TMPDIR=/tmp \
  node /data/pw-probe/probe-mp.mjs
```

### 现场残留物（供清理参考）

| 路径 | 大小 | 说明 |
|---|---|---|
| `/root/.cache/puppeteer/` | 278 MB | 本任务下载的 chrome-headless-shell；`rm -rf` 可回收（根盘仅剩 1.1 GB） |
| `/data/pw-probe/` | 57 MB | puppeteer-core 探针工程，位于 `/data`，不影响根盘 |
| `/data/dsh-ecosystem-test-artifacts/runs/20261111T163601Z-diagnostics-gui-1538510-26214` | 240 KB | 基线批次原始证据 |

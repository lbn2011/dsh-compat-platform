# 单插件 shim 实验独立静态验收（verifier / t2）

审查日期：2026-11-28 UTC；本地会话日期：2026-11-29（UTC+08:00）。
任务：`t2`；执行尝试：`05477d2c-7a4b-49ac-acf9-f592495b151c`。

**结论：静态审查交付完成；运行验收仍受环境阻塞，没有兼容性通过结论。** 本次未运行测试、未启动实验插件、Node 实验臂、DSH、shim 或 bubblewrap，未提交或推送。不能用本报告批准在当前环境运行实验。

## 审查范围与证据等级

对 [shim-experiment 目录](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment)、其直接接入的 bounded-runner、kit 调用驱动和已安装宿主相关实现进行只读静态核对；唯一新增文件是本报告。dsh-CTF 仅核对 captain 指定的 S2 清单，没有读取或执行其入口实现。

独立执行的检查只包含标准库读取、SHA-256 重算、Python AST 解析和本地文档链接存在性检查，不导入项目模块。实现方运行的单元测试及入口调用，以下均明确列为他方既有证据，不视为本轮独立重跑。

静态审查未发现可确认的、使所有合格环境必然在两臂启动前失败的实现缺陷；这个结论不保证 JS 依赖闭包、bubblewrap 挂载、Cordis 生命周期或实际原生调用能够在目标环境成功。它们没有运行证据。

## 冻结版本与哈希适用范围

以实现方冻结的 [源码清单](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/final-source-sha256.json) 为基准，独立复核时间为 `2026-11-28T18:44:38.260320Z`。

- 清单文件 SHA-256：`a47aaca4390473984ff3d5973e8c6499e01eb87033586a1a3e9482eafab13f6b`，与实现方通知及 [冻结检查账本](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/frozen-verification.json) 一致。
- 13 项平台条目、48 项依赖条目合并后为 57 个不同文件；全部重算匹配，缺失和不匹配均为 0。该数目表示字节校验范围，不表示逐行审计了所有依赖或二进制。
- 两个实验说明文档中的 23 个本地链接均存在；两个 Python 源文件可被 AST 解析，未执行其代码。
- bounded-runner 核心清单中的 5 个控制文件全部独立重算匹配；这只证明清单与文件字节一致，不替代运行时隔离验证。
- 结论仅适用于本报告列出的冻结哈希。后续改动实现、依赖、宿主或隔离配置后应重新审查，不能沿用本报告签署。

最终 [preflight 清单](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/manifest.json) 与冻结版本之间，仅 [arm.mjs](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/arm.mjs) 的哈希不同：preflight 为 `dee943d3ae928ad49b793a2f6121fe1b683d6591e066d2e3da7bd34637449c94`，冻结版为 `60751fff749538d862c24f8cebe9ea94832a5d5cea564e773d81391dae8b58ab`。实现方说明为来源/授权标签补充；独立读取现版确认其明确标记合成 Agent 和未验证的完整授权。旧 preflight 从未执行实验臂，不能当作任一版本的两臂运行结果。

## 逐项静态核对

| 项目 | 核对结果 | 证据与界限 |
| --- | --- | --- |
| 默认关闭 | 已实现 | [run.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/run.sh) 仅接受精确的五参数启用请求；默认、任意插件或不同宿主请求退出 70，拒绝发生在创建 run 目录前。没有默认导入插件路径。 |
| 固定身份及元数据门禁 | 已实现 | [policy.py](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/policy.py) 固定 `shim-serial-fixture@1.0.0`、宿主 `0.2.2-rc.1`，要求 fixture 的精确 `engines.dsh`，拒绝非空脚本和依赖声明。实际只做本地合成 fixture 的元数据准入，不是安装到 profile 的完整验收。 |
| 两臂顺序与失败收敛 | 有真实启动接线，未运行 | 控制面先验证自身任务 cgroup，再逐臂复查限制、文件哈希和元数据。`subprocess.run` 等待 off 结束后才进入 on；off 非零则拒绝下一臂。两个子进程独立，使用不同输出文件。 |
| off 臂含义 | 预期差异写明 | [fixture](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/fixture/index.mjs) 在注册工具前调用旧 `executionMode`。off 预期导入成功、挂载失败、注册表为空，原生调用标记 `not-reached`。因此“两臂”不等于“两臂都进行原生工具执行”。 |
| on 臂及研究 shim | 接线存在，未运行 | 调用研究 [mountCompat](/root/dsh-ecosystem-spec/projects/dsh-compat-spec/research/compat-shim/src/runtime.js)，把旧单项请求适配为原生批次；不传 Fiber/EventsService 补丁类。fixture 自己顺序 await 两次调用，证明目标是协作式串行调用，不是任意并发调用的全局串行保证。 |
| 真实原生执行器 | 静态确认引用真实实现 | [arm.mjs](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/arm.mjs) 从已安装路径导入真实 Cordis、ToolsService 和 NativeToolExecutor，观测器仍调用绑定的原始 `execute`；不是复制的执行器。 |
| kit 调用驱动 | 静态确认无直接调用工具体的替代路径 | 直接导入 kit 的 [createSingleToolInvoker](/root/dsh-ecosystem-spec/projects/dsh-plugin-kit/packages/test-driver/src/invoke-tool.js)，经过 allowlist、精确工具定义身份校验，调用 `tools.execute`，每批一项且 `maxParallelToolCalls=1`。 |
| 原生策略分发点 | 静态存在；完整授权未接入本实验 | 已安装 [ToolsService](/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js) 选择原生执行器；[NativeToolExecutor](/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-executor-native/lib/index.js) 转到 [ToolExecutionPipeline](/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/pipeline.js)，后者执行 `tools/pre-execute`、guards 和原生工具体。实验未挂载完整应用的权限插件、身份配置和审批配置，未提供 allow/deny/ask 观测。 |
| 任务隔离与拒绝 | 检查已写出，执行有效性未验证 | [payload.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/payload.sh) 先进入 runner envelope；[envelope.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/envelope.sh) 验证任务归属、InvocationID 和精确硬限制；[host.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/host.sh) 创建独立 systemd 单元并使用共享独占锁，无复用 GUI cgroup 的分支。 |
| 文件、网络和环境隔离 | 计划和前置断言存在，未测量 | 单文件只读挂载，替换环境，不挂载整个根目录、home 或依赖目录；bubblewrap 请求独立命名空间和能力清零。[verify-sandbox.mjs](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/verify-sandbox.mjs) 在动态导入 DSH/fixture/shim/driver 前检查任务限制来源、成员身份、mountinfo、网络命名空间、接口/路由、环境、凭据路径、能力和 NoNewPrivs。没有合格沙箱运行快照。 |

必须分开保留三项结论：**引用真实原生服务与执行器：是；宿主管理的真实 Agent：否，仅 `{ ctx }`；完整宿主授权行为通过：未验证。** 合成 system-prompt 服务只是无模型占位。即使未来合成原生调用通过，也不能据此宣称完整宿主身份、Agent 生命周期、权限 hooks 或审批流程已通过。

## 既有运行证据与环境阻塞

[最终入口账本](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/final-verification.json) 记录：默认调用退出 70；错误宿主 `0.2.2` 退出 70；精确启用请求也退出 70。最后一次启用请求的 [准入记录](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/installation-gate.json) 接受 fixture 元数据，随后在任务 envelope 处拒绝。

[环境记录](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/environment.json) 明确区分了以下事实：

- system bus 调用退出 1：`Failed to connect to system scope bus via local transport: No data available`。
- cgroup2 在当前挂载视图为只读；当前进程属于 GUI 的 `0::/system.slice/dsh-web.service`。
- 当前限制为 `cpu.max=max 100000`、`memory.max=max`、`memory.swap.max=max`、`pids.max=4652`，不是实验要求的专属硬限制。
- `delegatedExperimentCgroup=false` 表示没有提供并验证任务专属的可写 delegated cgroup 能力；不能仅凭 system bus 错误推断一切 delegation 机制都不存在。

[拒绝结果](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/result.json) 为 `stage=task-envelope`、`pluginImported=false`、`armsStarted=0`。这是环境门禁拒绝证据，不是 off/on 导入、挂载、执行、授权或隔离测量结果。代码要求的硬限制仍为内存 `402653184` 字节、swap `0`、PID `32`、CPU `50000 100000`、任务墙钟 `120` 秒；Node 堆上限 `192` MiB 不能替代 cgroup 限制。

实现方 [冻结控制面测试日志](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/frozen-control-tests.stderr) 显示 11 项测试通过；[冻结检查账本](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/frozen-verification.json) 记录对应命令及状态。本轮仅阅读这些日志。两臂顺序测试 mock 了子进程；它们不证明真实 bubblewrap、Cordis 挂载或原生授权有效。

## dsh-CTF 静态清单核对

只读检查 [S2 package.json](/root/dsh-ecosystem-spec/.reference-audit/scout/t2/samples/s2/package.json)：`dsh-ctf@0.7.3`，ES module，声明 bundle patch 和测试脚本；仅声明 `engines.node >=22`，没有 `engines.dsh`。不能从该清单推出当前 DSH 兼容性。

S2 名称和版本不符合本实验的精确 fixture 白名单，其脚本和缺失的固定宿主声明也不符合本地 fixture 门禁。当前入口没有接纳 S2 的选项。未运行 S2 的测试、入口、patch、插件或任何 CTF 自动化。

## 缺失实现、环境阻塞与后续验收的区别

1. **本次可确认的静态实现缺陷：未发现。** 两臂、真实原生执行器和隔离拒绝分支不是仅有文档描述，已有对应实现；不因此保证它们能在合格环境运行。
2. **完整宿主授权接入：当前合成实验未提供。** 这是已说明的范围边界；若验收目标包含完整身份、权限及审批行为，需要另外接入真实宿主管理的 Agent 和授权配置并观察允许/拒绝结果，不能靠驱动 allowlist 替代。
3. **两臂运行、沙箱实效和原生调用结果：环境阻塞，未验证。** 当前环境拒绝不构成 shim 行为失败，也不构成兼容性成功。不得据此开启默认功能、推广到其他插件或宣称 dsh-CTF 可运行。

后续仅在另行提供的合格隔离环境内产生新证据：独立任务及四项硬限制、两臂按序启动/结束、off 预期失败阶段、on 的三组真实原生批次输入和结果、批宽/并发参数、`start:1,end:1,start:2,end:2`、`maxActive=1`，以及沙箱前置验证快照。完整授权仍须单独观察其真实配置下的决策。本报告不授权执行该后续运行。

## 主要已审文件的 SHA-256

| 文件 | SHA-256 |
| --- | --- |
| [run.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/run.sh) | `29778e7a9e61e08fa2e5153c52e003ba52f3ea0cabec278826ebdd5486af79d8` |
| [policy.py](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/policy.py) | `d36edd5737a50923daf7b03b0bbd7ed4e730777c74add3f6e1d7bc403a598753` |
| [payload.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/payload.sh) | `a2b636eec365ea7ae0548719f452e178037aa2e5f9f047d02a2e02fb8920a541` |
| [arm.mjs](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/arm.mjs) | `60751fff749538d862c24f8cebe9ea94832a5d5cea564e773d81391dae8b58ab` |
| [verify-sandbox.mjs](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/verify-sandbox.mjs) | `980482eb0904c2871803cbfba9c2dd014e05a700fbb6b05eeba122590f2cf4c6` |
| [fixture/index.mjs](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/fixture/index.mjs) | `8d6afc3517205dc76ce401de96b3ddd750c58d8361c3c6b2bbc4b0305af4744a` |
| [fixture/package.json](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/fixture/package.json) | `a665fa009f6eb23f468f02ceaa1d1e068e74ac76538e40da5320577a8ca59e31` |
| [test_policy.py](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/tests/test_policy.py) | `6e508732c037a3c5c5cdeee3591f55f7edb6264d12e53cb326e79fa78e74b4e6` |
| [实验 README](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/shim-experiment/README.md) | `ff4e28c7f206a1fe6bd822e691d1368f8f24098db2f8f48afff03355aef447d9` |
| [实现及拒绝报告](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/2026-11-28-single-plugin-shim-experiment.md) | `30a8d85979fb2572b234aab3f538b6fb8135d8896577cce408c4b360d3e53c57` |
| [runner policy.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/policy.sh) | `885898f966f7058ec316bb0f3b68c000445f9ff5b2d3f6f389d6b0ed1aa88764` |
| [runner core.manifest](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/core.manifest) | `334097f069a9253e9c2264abdd7969bd4e273c83c743dcc81a32011f299478c8` |
| [runner host.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/host.sh) | `3e0c9afcc64b0a614ec6c7996692985a2bbd41b0a10dd2a29af9079c5aa26651` |
| [runner envelope.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/envelope.sh) | `03fb36efe81d2985930d76be9be1d0273e42ce5d74602d308ce5e08d19f7857f` |
| [kit invoke-tool.js](/root/dsh-ecosystem-spec/projects/dsh-plugin-kit/packages/test-driver/src/invoke-tool.js) | `45b5b52ccb92728517a793c7e951ab0b94612352026e4979dba026be881556c0` |
| [research runtime.js](/root/dsh-ecosystem-spec/projects/dsh-compat-spec/research/compat-shim/src/runtime.js) | `0ff9c8d1a8c3c15d1b89af9fe8d0bdcd63ee9718ff3c5c62e1d3c19eb568f02f` |
| [宿主 ToolsService](/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js) | `1889cbf718d64518dd83245d4dba1e1f080b2c5326259c3ed5b1be7a7666a2bd` |
| [宿主 NativeToolExecutor](/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tool-executor-native/lib/index.js) | `db667cb6545bb642bc2609d49f797b1d7e852e4197d5d38bf541abc7ec078599` |
| [宿主 ToolExecutionPipeline](/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/pipeline.js) | `f6c850cefce30831c4c5f160e831856b105935331bacd1ae0823129001614bc6` |
| [宿主 Cordis](/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/cordis/lib/index.js) | `627409afa06a265f7253200d3bc4648e88805c39fd3768568eb9b9518a31fe8f` |
| [S2 package.json](/root/dsh-ecosystem-spec/.reference-audit/scout/t2/samples/s2/package.json) | `af857c14e346671930407ce0ed2f5a608b8b52505807342670737c0d2c47d3c0` |

其余冻结文件的精确路径和哈希见上述冻结源码清单，已独立全量重算。runner 的额外完整性检查还覆盖了 [common.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/common.sh)（`b99d70e898bcaa5ece54b7c08759176d081e26b7fab1eff5fe47a411454ac872`）和 [tap.sh](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/scripts/bounded-runner/tap.sh)（`bae622fb3814c2327be76b94796e1a18745077c824a7c348aaa50aaf519dc1a0`）；本报告不声称对这两个支撑模块完成全面语义审计。

## 关键证据文件的 SHA-256

| 证据 | SHA-256 |
| --- | --- |
| [冻结检查账本](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/frozen-verification.json) | `4b9940af7fb8fea41bddf3b6d9b134d3b0e6617ee4d0e7af3368302354f99cb9` |
| [冻结控制面日志](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/frozen-control-tests.stderr) | `af859a5a359c3b13973877fb20513d050165f35849055274d400c9723ae3b21f` |
| [最终入口账本](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/20261128-shim-experiment-implementation/final-verification.json) | `e71f8d093041a92ca6c7d216da09e133c7ec789e9cf98f3645c63cfbec326e6c` |
| [最终 preflight 清单](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/manifest.json) | `9be06525946eb7eca568adc899f6a36934298209e9d7cd06ba49e3c2b219f4d5` |
| [准入记录](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/installation-gate.json) | `2e872ef43f7e792c49981886a9b0fa02dc8e21d1e28368a43c7045cdd8fa8010` |
| [环境记录](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/environment.json) | `57c739ba45b949cd807bc7333f5082d96e67300f225ce75a53c9cd78bd42a68d` |
| [拒绝结果](/root/dsh-ecosystem-spec/projects/dsh-compat-platform/docs/testing/runs/shim-preflight-UVQtKdAt/result.json) | `1d0548f748ba3570a03d05e3848b4f92240e04f3313b020eddf127a55de8889e` |

独立验收方：`verifier`。本报告只签署上述静态核对及证据范围，不签署运行兼容性或完整授权通过。

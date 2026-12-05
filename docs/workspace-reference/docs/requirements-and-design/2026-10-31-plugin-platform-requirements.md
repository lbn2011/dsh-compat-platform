# DSH Plugin Development Platform — Requirements

Date: 2026-10-31. Status: requirements draft; implementation and repository migration not started.

> **Source review (2026-10-31):** Two ds4.1flash audits have returned and their decisive claims were reviewed against official source. Reuse Cordis/DSH registrations, configuration, approval and plugin management; the proposed author library adds protocol-specific helpers rather than a replacement plugin system. This is source-backed requirements analysis, not execution certification. Package boundaries and new fields remain proposals; client registration signatures, packed artifacts and real-version integration still need verification.

> **[Decided by user, 2026-10-31]**
> - Create a new independent Git repository in a new directory; migrate selected artifacts and preserve the original checkout.
> - Deliver an independent compatibility protocol, a developer dependency library, Forge-like analysis and explicitly approved remediation, and TypeScript/JavaScript development Skills.
> - Use SDK + optional shared host runtime. Basic development must not require installing that runtime; cross-plugin coordination does.
> - Cover host and client plugin development, migration, testing, debugging and release.
>
> **[Proposed]** Use a modular monorepo with separately published packages. Names, npm scope, target directory, license and supported host releases are pending. This document does not authorize installation into the current running DSH profile or Git history replacement.

## 1. Product objective

Make the protocol executable and convenient: developers should install a small SDK, generate a working plugin, declare resources and permissions, test lifecycle and coexistence, diagnose integration failures, and publish a verifiable artifact. Operators should inspect combinations and approve concrete repair plans. Skills should guide agents through these same APIs and commands, not implement a competing system in prompts.

The product is not merely a rewritten specification or a clone of Forge. Its three reinforcing loops are:

1. Development: requirement → Skill → scaffold → SDK → tests → package.
2. Runtime: declarations → admission/reservations → activation → diagnostics → bounded teardown.
3. Operations: snapshot → analysis → simulation → approved plan → apply → verification → receipt/recovery.

## 2. Current state and evidence

### 2.1 Local evidence

The existing repository is an ecosystem index, with an upstream remote and vendor submodules, not a distributable developer platform. The previous design records source evidence and scope at `docs/requirements-and-design/2026-10-31-plugin-compatibility-design.md:17-44`.

The isolated lab validates selected mechanisms, not a production runtime. `experiments/compatibility-lab/test/review-gaps.test.js` reproduces three blockers: concurrent teardown returns early; failed same-owner replacement loses the old service; broker shutdown alone leaves resources live. The original-source audit reproduces late conflict detection and cleanup short-circuiting. Preserve these tests as historical baseline evidence, then introduce repaired-behavior assertions; do not count successful defect reproduction as a passing production acceptance test.

### 2.2 Forge reference — documentation evidence only

Inspected upstream master README, architecture and package metadata on 2026-10-31; did not install or execute Forge. README identifies 0.1.15 with DSH baseline 0.1.7-rc.2, while the locally inspected DSH is 0.2.1-rc.2. Compatibility must be revalidated rather than inferred.

Documented architecture:

```text
CLI / DSH tools / dashboard
  → core/index.js::runAnalysisAsync
  → truth.js::loadTruthEcosystem (dump-config preferred, scan fallback)
  → dependency graph / conflicts / evidence / simulation / upgrade planning
```

Useful reference capabilities: dependency analysis, scope-aware collisions, configuration audits, loadability checks, snapshots/diffs, combination simulation, upgrade planning, evidence-graded findings, CLI/JSON and dashboard. Forge separates pure analysis from host/client shells. Its analysis does not modify the combination; optional reports and history can write files. Our approved remediation executor is a separate product capability, not something claimed to exist in Forge.

Do not equate a resolved configuration with successful live activation. Preserve requested configuration, effective configuration, installed packages and runtime observations as separate evidence.

Name disambiguation: `mkiea/dsh-forge` is the ecosystem-analysis reference requested here. The official [`@deepseek-ai/dsh-experimental-forge`](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/experimental/forge/README.md#L6-L12) instead provides code-host-neutral pull/merge request operations. Do not substitute that package for the requested analyzer or infer a relationship from the shared name.

### 2.3 Official-source review and correction of delegated conclusions

The runtime audit used official commit `ce7073d51254c26cd63b22a60835b8f948deb447`. The tooling audit reported the release tag `dsh-v0.2.1-rc.2` / `687f282e8625c6b8d11ff58211a90524be2e4317` and installed artifacts; matching a version label alone does not prove byte identity with an installed package. The following reviewed upstream references use the former pin unless stated otherwise.

| Area | Verified existing behavior | Platform consequence |
|---|---|---|
| Tools | `packages/core/tools/src/index.ts:120-188`, `register` returns an exact disposer, rejects duplicates within a layer, supports `when`; `restrict` requires agent scope | Use official registration and scope semantics; add declaration checking, not another tool registry |
| Fiber cleanup | `vendor/cordis/src/fiber.ts:712-745`, `_unload` waits for dependents, independently attempts effects through `Promise.all`, logs errors | Reuse native ownership; logging errors is not an aggregate error receipt, and this does not make a sequence inside one disposer failure-safe |
| Old adapter defect | `vendor/meta-protocols/dsh-std/packages/adapter-dsh/src/index.ts:1437-1447`, returned unmount calls product cleanup before endpoint/deactivation without independent protection | H2 remains an old-adapter defect demonstrated by tests, NOT a claim that Cordis skips independent effects |
| Schema inspection | `apps/cli/src/dump-config-schema.ts:1-3,15-18,25-47`, `runDumpConfigSchema` collects diagnostics without apply or `!!js` evaluation, but imports modules and may initialize profiles | Reuse structured diagnostics only in an appropriately trusted/isolated inspection tier; do not describe this as zero-execution or zero-write scanning |
| Application of changes | `packages/boot/plugin-manager/src/index.ts:1260-1285`, `change` distinguishes `applied` from `restart-required` / `no-hmr` | Persist the actual application status; saved configuration is not evidence of live activation |
| Approval | `docs/subsystems/approval.md:5-33`, only `allowed-once` grants the action | Reuse native approval for agent-originated actions; design GUI/operator entry separately rather than inventing a session or an automatic grant |
| Child-route helpers | `packages/subagent/tool-subagent/package.json:16-35`, runtime entry and model-selection-settings are shipped; source wildcard does not establish a published standalone model-selection runtime entry | Use supported configuration/tool/service paths; no deep import of compiled private helpers |

Review corrections: subagent capacity reservation is useful prior art, not an already-existing general plugin-claim allocator. `Context.is` recognizes compatible contexts but does not merge duplicate coordinator state. `ctx.isolate(name, label?)` isolates a named service, not an entire plugin or security domain. A historical single-file executable limitation must not be generalized to every npm-host plugin deployment. Static analyzer output is not certification that an arbitrary combination runs. A successful LLM configuration preflight is not a receipt that a child actually used that route.

The requested author dependency remains justified as a thin library of protocol types, validation, helpers and test utilities compatible with ordinary Cordis `apply`/`Config` exports. The absence of an official author wrapper is not a reason to delete this user requirement. Conversely, no new ownership manager is justified merely by calling it an SDK: retain native effects and introduce coordinator state only for explicitly managed multi-plugin claims, plan revisions and diagnostics.

### 2.4 Gap table

| ID | Current state | Required state |
|---|---|---|
| D1 | Index repository, upstream history and submodules | Independent product repository and release ownership |
| D2 | Protocol proposal and experimental broker | Typed public SDK and stable, versioned contracts |
| D3 | Lifecycle gaps in both baseline adapter and prototype | Adversarially verified resource ownership and failure handling |
| D4 | Analysis reference exists separately | Shared analysis engine consumed by CLI, plugin tools and UI |
| D5 | Suggestions only | Approval-bound execution with stale-plan rejection and honest recovery |
| D6 | No protocol-specific development Skills | Versioned, executable TS/JS development workflow |
| D7 | Single installed runtime and simulated routing | Explicit support matrix, real host tests and authorized model routing |

## 3. Users and workflows

- Plugin author: scaffold host/client/combined plugin → use SDK → validate locally → package and publish.
- Migrating author: inspect old plugin → report unsupported surfaces → generate explicit adapter → run regression tests.
- Operator: inspect active combination → compare candidate change → approve exact plan → observe verification and recovery status.
- Agent: load relevant Skill → discover actual host capability → use SDK/CLI tools → report evidence; request authorization for mutations.
- Maintainer: version protocol, SDK and runtime together where needed; publish compatibility tables and conformance vectors.

## 4. Functional requirements

### 4.1 Protocol and dependency library (D2, D3)

Proposed package roles; names are placeholders, not registered package names:

| Package role | Responsibilities | Installation role |
|---|---|---|
| protocol | Schemas, types, error codes, feature negotiation and conformance vectors | Lightweight common dependency |
| sdk | Thin protocol types, declaration validators and helpers preserving ordinary Cordis apply/Config and native effect ownership; no replacement Loader or tool registry | Developer dependency |
| adapter-dsh | Public DSH/Cordis integration and version-specific bindings | SDK/runtime integration boundary |
| runtime | One shared coordinator per defined host/domain; reservations, ownership, lifecycle and diagnostics | Optional host plugin |
| analyzer | Graph, findings, simulation and repair-plan generation | Standalone library, no UI or runtime singleton |
| testing | Harnesses, fault injection, lifecycle/concurrency assertions | Development dependency |
| cli | Scaffold, inspect/check, test, plan and approved apply | Development/operations tool |
| devtools-host / devtools-client | Tools, authorized execution gateway and in-GUI views | Optional DSH plugins |

Avoid duplicate Cordis or host-service instances caused by dependency bundling. Use validated peer-dependency ranges at the adapter boundary and inject host services. Importing SDK/protocol must not auto-start a server, register a plugin, modify a profile or load the dashboard.

Official application composition uses named `dsh` profiles plus ordered patch files ([architecture, lines 41–47](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/docs/architecture.md#L41-L47)). Keep standalone CLI work limited to offline authoring/analysis unless it delegates runtime launch to the supported `dsh` launcher. Real-host fixtures must use isolated profiles; direct in-process plugin mounting remains a narrower test mechanism, not evidence of a complete supported application launch. Do not confuse this proposed plugin-author SDK with the official TypeScript SDK that launches the same-version DSH JSON-RPC application.

### 4.2 Optional-runtime capability tiers (D2, D3)

| Mode | Supported | Must not claim |
|---|---|---|
| SDK-only | Authoring/types, local cleanup helpers, explicit direct-host adapter, isolated tests | Global reservations, atomic cross-plugin groups, authoritative ecosystem governance |
| Managed | Shared runtime negotiated, required capabilities granted, owned resources routed through coordinator | Control over plugins bypassing the runtime |
| Legacy-adapted | Explicitly wrapped and measured surfaces | Automatic universal compatibility |
| Unmanaged | Inventory/analysis where evidence permits | Enforced lifecycle or security isolation |

A plugin declares required and optional capabilities. Missing required coordination refuses activation with an actionable diagnostic; optional features may degrade explicitly. Never silently fall back from required managed operation to direct registration. Multiple runtime copies must negotiate or fail clearly, not create unnoticed split registries. Establish runtime identity per host/domain through the official service boundary; do not depend on module-local singleton state shared across npm copies.

### 4.3 Lifecycle acceptance (D3)

These are acceptance obligations for our own managed operations, not claims that DSH lacks every mechanism below. Delegate registrations and ordinary disposal to native effects. Any coordinator ledger records managed claims/receipts, not a parallel owner of all host resources. Cross-resource pre-admission and bounded diagnostic settlement need explicit implementation and tests; subagent capacity limits do not provide them automatically. Cleanup errors logged by Cordis do not by themselves satisfy our structured operation-receipt requirement. Budgets and other deployment-varying settings must be validated configuration fields. Timeouts cannot force a hung native fiber to unload safely.

- Reserve predictable exclusive resource claims before activation callbacks.
- Share one teardown settlement, including errors, across repeated/concurrent calls.
- Stop new dispatch before cleanup; independently attempt cleanup and aggregate errors.
- Apply phase budgets, report timeouts and retain uncertain ownership; timeout does not terminate arbitrary plugin code.
- Broker shutdown owns and awaits installed handles rather than only clearing bookkeeping.
- Reject live same-owner replacement by default until transactional replacement is separately implemented and validated.
- Preserve existing generation safety and distinguish managed publication atomicity from external side effects.

### 4.4 Forge-like analysis (D4)

First vertical slice: inventory, dependency/service/tool graph, scoped conflict detection, capability/version checks, lifecycle diagnostics and deterministic JSON reports. Later expand to configuration audit, loadability verification, snapshots/diffs, combination simulation, upgrade planning, topology and history views.

Consume official `--dump-config` composition and `--dump-config-schema` diagnostics where supported, plus the host's existing read-only inventory/inspection services. Do not reimplement the Loader merge algorithm or duplicate the native inventory page. New views should add cross-plugin findings, comparison and repair previews. An isolated schema export is evidence of schema collection, not successful activation; importing a plugin can execute top-level code. Pure static inspection must not run that path implicitly.

Forge's pinned [`core/composition.js`](https://github.com/mkiea/dsh-forge/blob/b509f7c255169a2e27888b1adc0ead5b5ec31f04/core/composition.js) imports `node:vm`; `evalJsExpr` is called when parsing `disabled: !!js`. Its comments limit hardening to trusted configuration. Do not carry this expression-evaluating fallback into the static analyzer. Adopt the separation between analysis and host integration, not this evaluator or Forge's separate HTTP-server mode. Presence of `defineTool` in both host versions is only one compatibility observation, not evidence that repackaging Forge alone makes it work.

All front ends consume one engine and schema. Findings contain evidence origin and confidence. Missing observations are unknown, not healthy. Scan-only findings must not masquerade as actual runtime conflicts. Keep discovery/analysis read-only; report writing is a separately explicit operation. Do not execute arbitrary configuration expressions to inspect untrusted input. Any loadability check that executes package code belongs in a separately authorized isolated process/profile.

### 4.5 Approved remediation (D5)

Pipeline:

```text
collect → analyze → plan → preview → explicit approval
  → revalidate target/hash/revision → backup → apply bounded operations
  → verify → receipt → recovery when needed
```

- Bind approval to exact target profile, operation list and plan digest; changed plans require new approval.
- Recheck input hashes and registry revisions immediately before mutation. Reject stale plans.
- Separate configuration edits, dependency installation, plugin reload and host restart permissions.
- Default first implementation to narrow configuration patches. Package installs and upgrades are later actions because lifecycle scripts may execute arbitrary code.
- Never run arbitrary shell commands from findings. Use allowlisted typed operations and validated arguments.
- Back up configuration and lockfiles; record installed versions. Do not promise automatic rollback of external effects or package scripts.
- Recovery must also check for subsequent user edits; do not overwrite unrelated new changes with a stale backup.
- Runtime in-memory publication may have transactional guarantees; package installation is a multi-step operation with compensations, not a universal transaction.
- Use DSH trust/auth/permission boundaries; do not create a parallel management server or adopt Forge's standalone server mode. Prefer official plugin-manager operations for the actions they own; do not write its package/profile bookkeeping directly.
- Agent-side approval must use the native approval service in its supported session/turn context and fail closed. A GUI click is not automatically that service's approval; the operator path and its authority require explicit design and tests.
- Preserve native version gates (`engines.dsh` and applicable DSH peer requirements); no automatic compatibility exemptions. Return the actual `applied`, `restart-required`, `failed` or cancellation result rather than equating a saved edit with a successful reload.

### 4.6 TS/JS development Skills (D6)

Proposed Skill set:

| Skill role | Input → required output |
|---|---|
| plugin-design | Feature request → host/client boundaries, capabilities, resources and acceptance plan |
| plugin-scaffold | Chosen template → buildable host/client/combined package with tests |
| plugin-implement | Accepted design → SDK-based implementation with lifecycle ownership |
| plugin-migrate | Existing plugin → supported-surface audit, explicit adapter and limitations |
| plugin-verify | Candidate plugin → unit/real-host/coexistence/fault reports with evidence levels |
| plugin-debug | Failure evidence → reproducible case, diagnosis and tested repair |
| plugin-release | Verified package → release checklist, compatibility declaration and distributable artifact |

Skills call the same CLI and SDK rather than embedding alternative algorithms. Ship focused instructions, working templates, reference links and executable checks. Each Skill declares compatible protocol/SDK/template versions and checks the installed version before acting. They never instruct bypassing permissions, changing live profiles without approval, or reporting unexecuted tests as successful.

Distribute Skills through repository/package artifacts and explicit user-level installation. The existing DSH Skill Hub can browse/install/enable them through its supported paths; do not build another skill manager. Test at least one end-to-end host plugin and one host/client plugin developed using these Skills in clean fixtures.

### 4.7 Agent-selected child models (D7)

Expose explicit route intent, not unrestricted model access. Retain `provider`, `model`, `reasoning_effort` semantics supported by the actual host, pair provider/model where required, clear incompatible inherited effort on route changes, and check both authorization and live adapter availability. Catalog discovery is advisory. A host-owned receipt should identify the effective route; never invent a confirmation from request parameters alone. Test denied, unavailable and unsupported-effort routes before claiming support.

## 5. Contract data and provenance

Proposed conceptual fields; final wire schemas remain pending:

| Entity | Key fields | Authoritative source |
|---|---|---|
| PluginDeclaration | pluginId, pluginVersion, protocolRange, requiredCapabilities, optionalCapabilities, resourceClaims | Author package plus schema validation; declaration is not proof |
| HostSnapshot | hostVersion, profileId, effectiveConfigDigest, packages, runtimeRevision, observedAt, evidenceSource | Official resolved configuration, package resolver and runtime adapter; each source retained |
| ResourceClaim | kind, name, scope, ownerInstance, generation, conflictPolicy | Validated declaration plus runtime-issued identity |
| Finding | findingId, ruleId, affectedEntities, severity, evidenceLevel, confidence, sourceRefs | Deterministic analyzer over identified snapshot |
| RepairPlan | planId, target, operations, expectedHashes, expectedRevision, requiredApprovals, recoveryLimitations | Planner; apply revalidates against actual target |
| ExecutionReceipt | planId, approvalRef, operationResults, effectiveVersions, verification, recoveryStatus | Executor and verifiers, not model-authored success claims |
| CompatibilityReport | protocolVersion, sdkVersion, hostVersionsTested, scenarios, evidenceLevel, limitations | Actual test runner and fixtures |

## 6. Repository and publishing strategy (D1)

[Decided] New directory and fresh Git history; leave the existing checkout untouched.

[Proposed] Modular monorepo:

```text
spec/                   normative contracts and conformance vectors
packages/               protocol, sdk, adapter, runtime, analyzer, testing, cli, devtools
skills/                 focused Skills and references
templates/              host, client and combined plugin starters
examples/               real integration examples
fixtures/               legacy and adversarial plugin fixtures
tests/                  host matrix, integration and browser tests
docs/                   requirements, architecture, migration and provenance
```

Migration procedure after implementation authorization:

1. Confirm name, new absolute directory, npm scope, license and remote owner.
2. Inventory selected research artifacts and upstream origins/licenses; preserve original checkout and uncommitted work.
3. Migrate selected documents and test intent. Do not promote the experimental broker to production without fixes.
4. Replace machine-absolute host paths with injectable test resolution and declared fixtures.
5. Preserve provenance/license notices for reused material. A fresh Git history does not erase attribution obligations. Forge package metadata says MIT; inspect actual license and relevant files before copying code. Old protocol licensing must be checked separately.
6. Initialize Git only in the confirmed new directory. No push, publish, credential changes or current-profile installation is implied.

Protocol, SDK, runtime and Skills have explicit compatibility metadata. Publish independently where dependencies permit; use coordinated releases for breaking contract changes. Define the tested support matrix before promising version ranges.

## 7. Delivery phases and acceptance

| Phase | Deliverable | Exit criteria |
|---|---|---|
| P0 | Repository skeleton, provenance inventory, minimum protocol schemas | Independent build/test, no vendor-submodule runtime dependency, no machine-specific paths |
| P1 | SDK + testing + minimal managed runtime + scaffold/verify Skills | All three prototype blockers repaired; concurrent admission, cleanup errors/timeouts and runtime absence tests pass |
| P2 | Analyzer + CLI + diagnostics tools | One normalized report across front ends; source/unknown states explicit; deterministic offline simulation |
| P3 | Approved configuration repair | Preview/approval/stale rejection/backup/verification/recovery tests; no unauthorized writes |
| P4 | Client dashboard, full Skill workflow and legacy examples | Real isolated DSH/browser integration; generated host/client plugins build and unload correctly |
| P5 | Upgrade executor and expanded support matrix | Explicit install/restart approval, package-script policy, real tested version pairs and honest recovery limits |

Each product-visible integration needs a real Loader/application composition test in addition to direct Cordis mounting. The official [testing policy](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/docs/testing.md#L35-L40) explicitly distinguishes these levels; its [unit-test guidance](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/docs/testing.md#L9) also requires registry cleanup to be observed after disposing the contributing fiber. Record skipped or unexecuted integration checks separately from successful unit tests.

P1 is a usable developer-library release, not a wait for the whole dashboard. Protocol documentation, Skills and tests evolve with each phase. Use ds4.1flash for bounded feasibility tests where continued delegation is appropriate; keep source review and evidence review independent.

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Too much scope prevents shipping | Release developer-library vertical slice before full operations UI |
| Optional runtime weakens guarantees | Explicit modes and required-capability refusal; no silent fallback |
| SDK copies create split coordination | Host-scoped service negotiation and multi-copy tests |
| Static false positives trigger destructive repairs | Evidence metadata, previews, explicit approval and narrow typed actions |
| Package upgrade has irreversible effects | Isolated staging, script policy and honest compensation limits |
| Existing skills and templates drift from SDK | Version compatibility metadata and generated-project CI |
| Client APIs differ across DSH versions | Adapter boundary plus actual browser/version matrix |
| New Git history loses provenance | Dedicated provenance/license inventory before copying |
| Same-process plugin misbehavior | State limits clearly; worker/process isolation for stronger containment |

## 9. Pending decisions and non-goals

Not blockers to this requirements document; required before corresponding implementation:

- Product name, npm scope, new directory and remote: recommend one product identity with role-specific packages.
- License and code reuse policy: recommend independent implementation first, reuse only after license review.
- Initial host/Node/platform matrix: recommend one pinned DSH release first, then a second real version before cross-version claims.
- First pilot plugins: recommend one tool/service plugin and one host/client plugin, followed by user-selected third-party migration.
- Approval delivery and restart policy: recommend explicit host-native approval and no automatic host restart.
- Performance budgets: define measured startup, analysis, event-volume and memory targets after baseline fixtures; no invented benchmarks.

Out of scope now: repository reinitialization, implementation, npm/GitHub publication, live-profile installation, universal compatibility, an independent skill marketplace, and unattended automatic governance.

## Appendix A. Source references

| Evidence | Reference |
|---|---|
| Previous source-backed compatibility design | `docs/requirements-and-design/2026-10-31-plugin-compatibility-design.md:17-44` |
| Prototype blocker reproductions | `experiments/compatibility-lab/test/review-gaps.test.js:1-44` |
| Old-source audit with scope caveats | `experiments/legacy-gap-audit/reports/legacy-gap-audit.en.md` |
| Official tool registration and scope, register/restrict | [packages/core/tools/src/index.ts:120–188](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/core/tools/src/index.ts#L120-L188) |
| Native independent effect teardown, _unload | [vendor/cordis/src/fiber.ts:712–745](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/vendor/cordis/src/fiber.ts#L712-L745) |
| Schema-dump execution and write caveats | [apps/cli/src/dump-config-schema.ts:1–47](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/apps/cli/src/dump-config-schema.ts#L1-L47) |
| Plugin change application status | [packages/boot/plugin-manager/src/index.ts:1260–1285](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/boot/plugin-manager/src/index.ts#L1260-L1285) |
| Native approval semantics | [docs/subsystems/approval.md:5–33](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/docs/subsystems/approval.md#L5-L33) |
| Shipped child-tool exports | [packages/subagent/tool-subagent/package.json:16–35](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/subagent/tool-subagent/package.json#L16-L35) |
| Forge documented features | https://raw.githubusercontent.com/mkiea/dsh-forge/master/README.md |
| Forge architecture and named entry points | https://raw.githubusercontent.com/mkiea/dsh-forge/master/ARCHITECTURE.md |
| Forge exports/dependencies/license declaration | https://raw.githubusercontent.com/mkiea/dsh-forge/master/package.json |

The branch documents above were fetched from mutable URLs and are not execution certificates. A subsequent `git ls-remote` observation resolved the following review anchors; this does not retroactively prove that every earlier branch fetch matched these commits:

- Official DSH: `ce7073d51254c26cd63b22a60835b8f948deb447` ([source tree](https://github.com/deepseek-ai/deepseek-harness/tree/ce7073d51254c26cd63b22a60835b8f948deb447)).
- Forge: `b509f7c255169a2e27888b1adc0ead5b5ec31f04` ([source tree](https://github.com/mkiea/dsh-forge/tree/b509f7c255169a2e27888b1adc0ead5b5ec31f04)).

The official source cache was subsequently verified to have origin `https://github.com/deepseek-ai/deepseek-harness.git`, HEAD `ce7073d51254c26cd63b22a60835b8f948deb447`, and a clean worktree. Its pinned [package metadata](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/package.json#L1-L10) reports `0.2.2-alpha.2`, Node `>=24.9.0` and pnpm `11.28.5`. Keep this upstream baseline distinct from the locally installed DSH `0.2.1-rc.2` and Forge's documented DSH `0.1.7-rc.2` baseline. The official [repository guidance](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/AGENTS.md#L5-L7) explicitly identifies public APIs as pre-stable; public export availability must not be represented as a cross-version stability guarantee. Review implementation evidence at a pinned commit before API adoption or code reuse.

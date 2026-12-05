# Executable Plugin Compatibility — Independent Protocol Design

Date: 2026-10-31. Status: experimental design; not an adopted ecosystem standard.

> **[Decided by user, 2026-10-31]** Create an independent protocol, using the existing protocols only as references. Cover coexistence, legacy integration, host-version adaptation, inter-plugin collaboration, and Agent-selected child models. Validate with `qiu/deepseek-v4.1-flash` and actual experimental plugins in isolation. Do not modify the running host or existing vendor changes.
>
> **[Proposed, not yet accepted as a stable contract]** The working title is Executable Plugin Compatibility (EPC). Names and wire coordinates are provisional. This document is a design and feasibility plan, not a claim of universal compatibility.

## 1. Requirements and success criteria

**User clarification (2026-10-31): the priority is defects and uncovered scenarios in the original protocol.** This is a gap-driven redesign, not a parallel restatement of existing features. Sections below remain candidate architecture until linked to validated gaps. Every finding must distinguish a normative defect, a reference-implementation defect, an intentional scope exclusion, and an unverified hypothesis. Existing composition, lifecycle rollback and provider binding are baseline assets, not claimed innovations. A fixable implementation bug alone does not justify replacing an entire protocol.

A compatibility system should produce an enforceable execution plan, not merely report overlapping version ranges. Its outcome should explain which plugins can coexist, which integration surfaces are mediated, why a particular provider was selected, what functionality was reduced, and what remains outside enforcement.

Acceptance for this investigation: a reproducible isolated plugin experiment; real host/API evidence where available; explicit negative tests; separate claims for contract simulation, real Cordis, real DSH services, and full application/browser execution. Passing one layer does not establish another. No live GUI installation is authorized.

## 2. Evidence-backed current state

### 2.1 Existing protocol assets

The original ecosystem repository is an index, not a runtime (`README.md:49-66`; `CONTRIBUTING.md:8-20`). These experimental files are local research deliverables for the user's independent design, not a new registry entry or an upstream contribution.

The original implementation is more substantial than a static manifest:

- `vendor/meta-protocols/dsh-std/packages/composition/src/index.ts:41-61` defines dependency, component, extension, permission and binding issues; `:153-183` exposes policy and an activation plan.
- `vendor/meta-protocols/dsh-std/packages/lifecycle/src/index.ts:37-60` defines activation generations and cleanup scopes. `LifecycleCoordinator.activate`, `:200-219`, rolls back already activated handles after batch failure.
- `LifecycleCoordinator.activateOne`, `:241-307`, renegotiates live requirements, stages publications, and cleans up failed activation. This is not proof that arbitrary external effects are transactional.
- `vendor/meta-protocols/dsh-std/docs/proposals/agent.zh.md:42-52` already requires explicit provider binding and controller leases. `:160-173` specifies request idempotency and atomic initial configuration validation.

Existing regression tests are also baseline assets: `vendor/meta-protocols/dsh-std/packages/lifecycle/tests/lifecycle.spec.ts:228-246` checks that old cleanup does not remove a new generation; `vendor/meta-protocols/dsh-std/packages/lifecycle/tests/lifecycle.spec.ts:249-305` checks shared deactivation settlement and cleanup error aggregation. Any replacement must preserve these properties, including at adapter boundaries.

The new design therefore differentiates itself through resolved interoperability gaps, domain-specific runtime ownership and measured adapter coverage—not by claiming to invent lifecycle cleanup, negotiation, generations or conformance testing.

### 2.2 Installed host surfaces

Installed CLI package: `@deepseek-ai/dsh` `0.2.1-rc.2`, from `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh/package.json:1-4`. This is a local package observation, not evidence of all supported releases.

- Cordis `Context.isolate(name, label)` gives service resolution scopes, not OS isolation: `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/cordis/lib/types/context.d.ts:71-83`. `intercept` is configuration merging (`:84-99`), not a generic API-call interceptor.
- DSH tools expose exact registration disposers, same-layer duplicate rejection and scoped shadowing: `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tools/lib/types/index.d.ts:631-637`. Restrictions intersect (`:638-645`); execution guards cannot force-allow another guard's denial (`:646-656`). Preserve these semantics rather than introducing a parallel authorization system.
- Child model requests already have `provider`, `model`, `reasoning_effort`; provider and model must be paired. Route changes clear incompatible inherited effort. Settings-owned allowlists and live adapter preflight are distinct checks: `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tool-subagent/lib/types/model-selection.d.ts:32-80`.
- Compiled host behavior corroborates the types: `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tool-subagent/lib/index.js:91-98` checks exact authorized routes; `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tool-subagent/lib/index.js:117-127` delegates live validation to `llm.resolveCallConfig` and prevents incompatible effort inheritance. These helpers are internal to the bundle, not standalone public exports; source inspection is not runtime policy validation.
- Model-selection preferences are sampled for newly composed sessions: `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tool-subagent/lib/types/model-selection-settings.d.ts:12-24,37-41`. Do not promise existing sessions will change immediately after a setting update.

Type declarations establish an available API contract; isolated execution is required to establish its observed behavior.

## 3. Gap audit and change justification

The D1–D6 references below are candidate workstreams, **not six established defects**. Findings have different evidentiary status and must not be conflated.

| Finding / workstream | Original evidence and classification | Proposed delta and acceptance test |
|---|---|---|
| G1 / D1: atomic activation group declaration | Explicit unresolved design: `vendor/meta-protocols/dsh-std/docs/proposals/lifecycle.zh.md:177-179`. Staging and publication barriers already exist as normative requirements. | Specify `atomicGroup`, group admission and one publication boundary; fail the last member and prove no member was dispatchable before commit. Reject unsupported host publication semantics rather than pretending rollback is atomicity. |
| G2 / D1: interoperable event ordering | Explicit unresolved vocabulary: `vendor/meta-protocols/dsh-std/docs/proposals/events.zh.md:96-100,148-150`. Deterministic ordering, reducers, ownership and timeouts are already required. | Evaluate a finite phase + before/after constraint profile. Permute registration order and demand identical resolved order/output; reject cycles with a causal trace. This specializes an existing requirement, not a newly invented safety property. |
| G3 / D5: standard delegation configuration | Explicit unresolved cross-implementation keys: `vendor/meta-protocols/dsh-std/docs/proposals/agent.zh.md:475-477`. DSH already exposes provider/model/effort selection. | Define paired route fields, inheritance, authorization boundary, forbidden silent fallback, and requested/effective receipts. Test denied routes and unsupported effort without paid calls; a fake backend cannot establish actual model execution. |
| H1 / D1: overlapping concurrent admission | Reproduced adapter admission gap with real source and host stubs: `vendor/meta-protocols/dsh-std/packages/adapter-dsh/src/index.ts:1377-1398` checks pending by facet key and builds live state from mounted facets. Both activation callbacks run; one later fails at duplicate host-tool registration. No pending leak observed; simultaneous external publication not established. | Attempt two different facets with one exclusive resource concurrently. Only if reproduced, propose reservation/fencing; distinguish a local adapter fix from a protocol extension. |
| H2 / D4: cleanup short-circuit | Reproduced reference-implementation defect with a throwing host unregister fixture: `vendor/meta-protocols/dsh-std/packages/adapter-dsh/src/index.ts:1437-1447` invokes product cleanup before endpoint/lifecycle cleanup. After rejection, facet tracking is gone while publication and handle remain active; retry silently returns. Normative continuation already exists in `vendor/meta-protocols/dsh-std/docs/proposals/lifecycle.zh.md:107-111`. | Inject a throwing Tool subscription disposer: `vendor/meta-protocols/dsh-std/packages/adapter-dsh/src/index.ts:1705-1706` calls `unsubscribe()` before `unregister()`; `vendor/meta-protocols/dsh-std/packages/adapter-dsh/src/index.ts:1748-1752` also short-circuits its disposal loop. Observe tool removal, endpoint removal and lifecycle settlement. Fix by independent cleanup attempts and aggregated errors if confirmed; do not sell this as missing protocol cleanup semantics. |
| H3 / D4: bounded shutdown implementation | Implementation coverage question, not a missing normative requirement: `vendor/meta-protocols/dsh-std/docs/proposals/lifecycle.zh.md:129` requires deadlines; `vendor/meta-protocols/dsh-std/packages/lifecycle/src/index.ts:428-434` awaits disposers serially. Default deadline policy is unresolved at `vendor/meta-protocols/dsh-std/docs/proposals/lifecycle.zh.md:185-187`. | Use externally bounded tests for both a never-settling disposer and driver deactivation: `vendor/meta-protocols/dsh-std/packages/lifecycle/src/index.ts:330-331` awaits the driver before scope cleanup. Determine whether another layer enforces the deadline before concluding non-conformance. Record timeout/quarantine without claiming the underlying code stopped. |
| D2: legacy coverage | Known host boundary, explicitly acknowledged by `vendor/meta-protocols/dsh-std/docs/proposals/sdk.zh.md:109-133`: no in-process security sandbox, loading/isolation belong to the product. Non-cooperating plugins can bypass scoped services; this is not an original-protocol defect. | Define native/adapted/unmanaged coverage receipts and validate an explicit wrapper; avoid universal interception claims. |
| D3/D6: host-version evidence | Research coverage gap, not a proven protocol defect. `vendor/meta-protocols/dsh-std/docs/proposals/conformance.zh.md:85-98` already requires vectors and behavioral harnesses. | Add concrete DSH adapter profiles and exact-build matrices rather than reinventing conformance. Synthetic versions and isolated service tests remain separately labeled. |

Excluded false positive: `vendor/meta-protocols/dsh-std/docs/proposals/composition.zh.md:81` explicitly defines `CompositionPlan.revision` as a digest of components, selected facet identities, live protocol declarations and bindings. It is not specified as a CAS token. Omitting live extension state from that digest is not by itself a demonstrated violation; any proposed runtime `registryRevision` is a separate concept.

Priority: reproduce H1–H3 while testing the feasibility of G1–G3. Preserve or specialize existing mechanisms. A candidate that adds no measurable guarantee beyond the original requirement should be dropped. The broader architecture below is a proposal, not evidence that every workstream merits new protocol surface.

### 3.1 Minimum normative additions to validate

These are experimental requirements, not frozen wire schemas:

- **G1 — atomic groups:** preserve the existing joint-publication requirement in `vendor/meta-protocols/dsh-std/docs/proposals/lifecycle.zh.md:94`; the new delta is a concrete group declaration and admission profile. An admission plan MUST identify every group member and required dependency before execution. No managed member may be externally dispatchable until all members are ready. Cancellation or one-member failure MUST prevent group publication. A host adapter lacking a publication barrier MUST report the group unsupported; sequential publish followed by rollback is insufficient. Dependency cycles are not automatically solved by declaring a group: a cycle requiring a callable peer during staging MUST be rejected unless an explicit two-phase initialization contract exists.
- **G2 — ordering profile:** each event point MUST choose unordered observation or an explicit ordering profile. For an ordered point, canonical participant IDs resolve otherwise independent nodes; before/after constraints form a DAG. Missing required targets and cycles reject the plan. A point-specific reducer and failure policy remain mandatory. A deterministic schedule alone does not prove compatible transformations; tests MUST assert the resulting payload/decision, not just handler order.
- **G3 — delegation profile:** discovery MUST NOT grant invocation authority. Explicit provider/model fields are paired; omitted values follow documented host inheritance. Requested and effective route are distinct fields. Authorization denial MUST NOT trigger fallback. Unobservable effective model selection is reported as unknown. The Agent MAY choose among authorized routes; it cannot extend its own allowlist. Cross-provider effort values require declared translation or rejection, never blind string forwarding.

Reference-implementation fixes for H1–H3 should be represented as regression tests and adapter obligations, not used to multiply public protocol objects unnecessarily. Initial implementation order: confirm cleanup/admission regressions, implement a narrow resource-ownership slice, then promote G1–G3 individually when their negative tests pass.

## 4. Proposed architecture

```text
Plugin / explicit legacy adapter
  -> domain SDK (tools, hooks, UI, storage, services, delegation)
  -> compatibility broker (plan, leases, bindings, receipts)
  -> host-version adapter (public APIs and host authorization)
  -> DSH / Cordis services

Non-cooperating plugin -> ordinary host APIs / globals
                       -> visible as unmanaged; not silently controlled
```

Protocol semantics and the broker implementation remain separate. A minimal broker may ship as an ordinary plugin for cooperating participants. Complete admission control over every plugin requires host-loader participation; strong containment requires a separate execution boundary. Neither is accomplished merely by installing a broker.

### 4.1 Resource ownership and deterministic plans (D1)

A resource claim has `domain`, canonical `key`, `scope`, `mode`, `owner`, `generation`, `required`, and a domain-specific policy. Ownership identity is assigned by the trusted loader/adapter, not accepted from a plugin-supplied display name.

Suggested domain policies:

| Domain | Policy | Important limit |
|---|---|---|
| Tool names / service contracts | Exact binding or unique namespace; explicit alias ownership | Never rename model-facing tools silently after prompts are assembled |
| Hook transformations | Explicit before/after DAG, cycle rejection, typed merge policy | Priority alone cannot make destructive transforms commute |
| UI slots | Declared shared container or exclusive lease | CSS/global DOM mutation outside registered slots remains unmanaged |
| Configuration / storage | Namespaced keys; shared-key schema and revision CAS | A namespace is not filesystem access control |
| Timers / event subscriptions | Activation-owned effect scope, disposers, bounded callbacks | Raw global timers and external clients are not captured automatically |
| Agent providers | Exact provider binding and user-approved delegation | A model catalog is discovery, not authorization |

Planning sorts canonical identities, rejects ambiguity and cycles, and emits a machine-readable decision for every claim. Loading order is not a conflict policy. Automatic choice is allowed only when the user or deployment has explicitly supplied a deterministic policy; otherwise fail with alternatives.

The broker reserves resources against a `registryRevision`. Commit rejects a stale revision and recomputes the entire affected plan. For an in-process prototype a serialized critical section is sufficient; cross-process arbitration needs an authoritative store and fencing, not just a local Map.

### 4.2 Admission and lifecycle (D1/D4)

Proposed lifecycle:

```text
discovered -> assessed -> reserved -> staging -> active
                                  -> failed
active -> draining -> inactive
                   -> degraded/quarantined (cleanup incomplete)
```

Staging records broker-managed registrations without making them callable. Before publication, validate dependencies and atomically commit the broker's own routing snapshot. This does not make independent DSH registrations or external effects atomic. Host integration must either provide publication barriers or honestly expose a partial-publication failure mode.

Each lease includes an incarnation/generation. Calls bind to an exact provider generation and check its current state at dispatch. Unloading first prevents new dispatch, then drains bounded in-flight work, cancels cooperatively, and invokes cleanup in reverse ownership order. Cleanup failure remains visible and blocks unsafe replacement; a timeout does not prove a callback or network operation stopped.

External writes/messages are not rolled back by unregistering services. They need domain-specific compensation or idempotency, and may be irreversible. Never retry non-idempotent service operations automatically. If an activation is not trusted to avoid early external effects, in-process staging cannot guarantee transactional activation.

### 4.3 Legacy integration tiers (D2)

1. **Native:** plugin uses the broker SDK for the declared resource domains. Strongest coordination guarantees, still no same-process security sandbox.
2. **Adapted:** a specific adapter wraps known public registration calls and signatures for an identified plugin/build. The report names covered and uncovered surfaces. Preserve public names and behavior unless an explicit migration policy approves changes.
3. **Observed/unmanaged:** plugin loads normally; metadata and known collisions can be reported. Do not claim its timers, globals, imports or UI effects are mediated.

A loader-created scoped context can integrate some older Cordis plugins without editing their source. That only works for calls that actually resolve through that scope. Captured references, direct imports, root-context escapes, private interfaces and global DOM/filesystem writes need individual analysis. No process-global monkey patching or speculative source rewriting in the default design.

For unsafe coexistence, recommend isolation, disabling the conflicting feature, or a visible refusal—not secretly changing another plugin.

### 4.4 Cross-version adaptation (D3)

Use an adapter identity plus exact host package fingerprints and capability probes. Probe method presence separately from semantics: duplicate behavior, disposer behavior, callback ordering, error propagation, and cancellation support.

`capability: absent` is different from `capability: unknown`. Required capability failure rejects admission; optional failure enables only a documented fallback that preserves required semantics. Unknown host builds start uncertified, even if a probe happens to pass. Protocol version, host package version and adapter build are separate axes.

Publish evidence for exact tested combinations. Synthetic old/new interfaces test adapter logic, not compatibility with actual old/new DSH releases. Later CI should exercise at least two real host releases and combinations involving hooks, tools, UI and lifecycle faults. Pairwise coverage reduces cost but does not prove all higher-order combinations; add risk-based multi-plugin scenarios.

### 4.5 Inter-plugin services (D4)

A service binding identifies contract version, provider instance, schema digest, scope and lease generation. Provider selection is pinned for the lifetime of a call; no silent mid-call migration. Each request carries a request ID, deadline and cancellation signal, plus an operation-specific retry policy.

On provider loss, invalidate the binding and notify dependents. Required dependencies block new dependent work; optional ones enter a declared degraded state. Compatibility reports include causal paths, such as `consumer -> required service -> missing provider generation`.

Do not use a declared plugin name, service reference, model id or manifest permission as an authorization credential. The adapter retains host authorization at the operation boundary.

### 4.6 Agent-selected child models (D5)

Proposed request envelope:

```ts
interface DelegationRouteRequest {
  requestId: string;
  provider?: string;
  model?: string;
  reasoning_effort?: string;
  fallback: 'reject' | 'approved-list';
}
```

Request sequence: discover available routes -> choose an exact route -> validate paired fields -> check host-enabled policy and authorized routes -> apply configured defaults and compatible inheritance -> live provider preflight -> create child -> record effective route.

Discovery membership is advisory; the provider may accept a model not advertised in its catalog, but user authorization and live validation remain mandatory. Do not silently replace an explicitly requested model. An approved fallback list must be separately authorized and the selected fallback recorded. Policy changes during creation require host-defined revalidation, not a broker inventing new permissions.

The execution receipt should distinguish requested vs effective provider/model/effort and report the policy revision where available. Credentials and provider connection secrets remain inside the host. Missing host observability must be represented as unknown, not synthesized as a confirmed effective route.

This session already exposes explicit route-selection tools and dispatched the feasibility child using `qiu/deepseek-v4.1-flash` with `high` effort. Tool acceptance alone is not proof of successful child completion.

## 5. Data provenance and compatibility result

| Field | Source / meaning |
|---|---|
| `pluginId`, `artifactDigest` | Package/loader observation; display manifest is not trusted authority |
| `hostFingerprint` | Exact installed packages/builds, not only CLI version |
| `capabilities` | Adapter observations with probe type and evidence |
| `claims` | Plugin requests validated against domain schemas |
| `principal` | Host-established execution identity |
| `registryRevision` | Broker-owned monotonic plan revision |
| `providerGeneration` | Runtime activation identity, invalidated on reload |
| `decision` | `admit`, `admit-degraded`, `reject`, or `unknown` |
| `coverage` | Mediated domains, integration tier, known bypasses |
| `evidenceLevel` | Contract, Cordis runtime, DSH service, full host, browser |
| `effectiveModel` | Host execution result if observable; never inferred from catalog |

Reuse the original conformance distinction between test layers and implementation roles, and preserve suite identity/digest, environment and explicit pass/fail/skip fields (`vendor/meta-protocols/dsh-std/docs/proposals/conformance.zh.md:33-74`). The proposed compatibility receipt adds operational ownership and coverage evidence; it does not replace or claim to invent conformance reporting.

Reports must name failures with stable codes such as `RESOURCE_CONFLICT`, `DEPENDENCY_CYCLE`, `STALE_PLAN`, `STALE_BINDING`, `CAPABILITY_UNKNOWN`, `CLEANUP_INCOMPLETE`, `MODEL_ROUTE_DENIED`, and include actionable alternatives. These codes are proposed protocol vocabulary, not a claim that the experimental broker implements all of them.

## 6. Risks and mitigation

| Risk | Mitigation |
|---|---|
| Broker bypass by old plugins | Explicit unmanaged tier; host-loader integration only as a later opt-in change |
| Deadlocks or re-entrancy during activation | No plugin callback under reservation lock; deterministic dependency DAG and bounded lifecycle |
| Cleanup throws or never resolves | Aggregate failures, retain diagnostic ownership, quarantine uncertain resources |
| UI pollution beyond slots | Scope CSS and effects; separate browser E2E; do not claim Shadow DOM solves every portal/global case |
| Compatibility layer becomes a second host | Domain SDKs stay thin; reuse official registries, authorization and disposal |
| Automatic repair changes behavior | Only certified transforms; require explicit policy for loss of functionality |
| Version false positives | Real version matrix and artifact fingerprints; unknown remains unknown |
| Model routing leaks data/cost | User-authorized routes, no secrets in receipts, no hidden fallback |
| Protocol scope grows before evidence | Implement a narrow vertical slice first; promote each domain only after negative tests |

### 6.1 Boundary failure remediation design

If H2 is reproduced, prefer a small adapter change over an additional protocol service:

1. Capture one unmount settlement before invoking plugin cleanup; concurrent and repeated calls return that settlement, including its rejection.
2. Mark the owner draining and close admission before callbacks. Do not interpret removal from a bookkeeping map as completed teardown.
3. Attempt subscription cancellation, tool unregister, endpoint unregister, driver deactivation and scope cleanup as independently guarded steps. One thrown error must not skip later independent steps.
4. Preserve the primary error and ordered cleanup errors. Retain incomplete-resource diagnostics after removing dispatch routes; distinguish failed cleanup from a confirmed release.
5. Bind every removal to the exact registration identity/generation, not merely a plugin name. A later successful install must survive repeated disposal of an earlier one.

If H1 is reproduced, reservations should cover canonical resource claims, not just the facet key. Acquire reservations before invoking activation, then release the lock before running plugin code. Commit validates the same reservation generation; rollback removes only the losing generation. A concurrent loser must not execute externally visible side effects merely to discover a predictable resource conflict later. These guarantees apply only to declared, mediated resources.

For H3, bounded teardown requires separate deadlines for plugin code and independent cleanup, plus a retained timeout diagnosis. `Promise.race` alone stops waiting, not execution. A timed-out callback may later continue; fencing must prevent stale registry mutations, and unmanaged external effects remain outside in-process guarantees. Default values require measured workloads and an explicit deployment policy, not an arbitrary universal timeout.

## 7. Decisions still pending

- **[Decided]** Independent design and isolated validation; original submodules preserved.
- **[Pending]** Final protocol/project name and repository placement. Recommendation: separate repository after this research, not replacement of upstream submodules.
- **[Pending]** First real third-party plugin migration targets. Recommendation: select one tool provider and one lifecycle/UI plugin with reproducible conflicts; do not infer compatibility with all installed plugins.
- **[Pending]** Whether a later phase may add host-loader hooks. Recommendation: first release supports cooperating and explicitly adapted plugins without modifying DSH.
- **[Pending]** Stable wire schemas and RPC transport. Recommendation: settle semantics with local tests before claiming distributed transactions or publishing a stable SDK.

## 8. Implementation and verification stages

1. Isolated experimental broker and test plugins: ownership, conflict rejection, disposal, failure cleanup, explicit legacy wrapping and route validation.
2. Review actual test evidence and identify gaps versus this design. Do not relabel a prototype as a complete protocol implementation.
3. Real third-party plugin adapters with explicit user-selected targets; regression matrix against supported host builds.
4. UI/browser and hot-reload testing in a separate application instance; no modifications to the current GUI without authorization.
5. Optional loader-level admission and process isolation only if evidence shows the plugin-only approach insufficient.

Validation results are recorded separately by the feasibility agents under `experiments/compatibility-lab/` (new-plugin feasibility) and `experiments/legacy-gap-audit/` (old-implementation failure paths). Both used `qiu/deepseek-v4.1-flash`; results below include independent Lead reruns and adversarial review. Neither a prototype test count nor source inspection alone closes a gap. Prototype review must explicitly check concurrent disposal settlement and broker-wide shutdown: an early `disposed` boolean is not equivalent to sharing the first teardown promise, and clearing a bookkeeping map is not equivalent to releasing host resources. These are acceptance blockers for claiming full lifecycle replacement, even when basic cleanup tests pass.

**Reviewed legacy results:** Lead independently ran `node --experimental-transform-types --test test/legacy-gap.test.mjs test/negative-controls.test.mjs` from `experiments/legacy-gap-audit/`: initially 6 tests passed; after adding a plugin-owned throwing unsubscribe case, the latest run is **7 passed / 0 failed**. These tests reproduce baseline failure behavior; they do not establish a repaired implementation. H1/H1b demonstrate late duplicate detection after both activation callbacks run, with no leaked pending reservation. H2 leaves an active lifecycle publication after teardown throws and retry silently returns. N1 is a documented digest behavior, not a defect. N2 observes blocked cleanup for 30 ms and source inspection finds no deadline in the coordinator; the old normative deadline requirement already exists. Full-host and browser behavior remain untested.

Review note: fault injection must reach the actual code path. Mutating a mounted record does not prove a returned unmount closure uses that mutated field. Prefer a plugin-supplied throwing `ToolHandler.subscribe()` disposer over replacing internal objects. Likewise, calling `activation.extensions.publish()` records staging intent; it is not evidence of external dispatchability. Concurrency tests must observe actual publication/dispatch and avoid assuming which promise wins.

### 8.1 Reviewed prototype verdict

Independent rerun of `node --test test/*.test.js` initially confirmed **36/36** (19 contract tests and 17 real-Cordis tests). Actual isolated plugins exercise service collision rejection, per-service isolation, optional degradation, explicit legacy wrapping, consumer/provider collaboration, cleanup ordering and generation-safe removal. This is proof of selected mechanisms on installed Cordis 4.0.5, not a complete DSH-host integration or compatibility certification. Model routing is simulated; synthetic version negotiation is not real multiversion support.

Lead added `experiments/compatibility-lab/test/review-gaps.test.js`: **3/3 reproduction probes** confirm limitations, not repairs:

- Concurrent `dispose()` returns before the first cleanup settles; it does not preserve shared settlement.
- A same-owner replacement removes the old service before success; if replacement fails, rollback does not restore the old service.
- Broker-only shutdown clears tracking but leaves installed resources live until individual handles are disposed.

Therefore the prototype is **feasible as an experimental integration layer, not accepted as a lifecycle replacement**. Its sequential acquisition/rollback does not implement atomic publication. Same-owner takeover must be rejected by default until a separately validated transactional replacement contract exists. Broker shutdown must own and await all child handles, and repeated disposal must preserve one settlement. Existing old-protocol generation safety is retained, not claimed as a newly invented standard.

No browser E2E, complete DSH boot, real host route-policy integration, real cross-version matrix, or arbitrary third-party migration was performed. No host configuration or original vendor source was changed.

### 8.2 Differential acceptance matrix

| Scenario | Baseline observation required | Improved behavior required | Status |
|---|---|---|---|
| Last member of an atomic group fails | Record intermediate publication visibility; do not confuse ordinary sequential activation with an atomic-group promise | No group member becomes dispatchable; all acquired managed resources settle | Pending |
| Two different facets claim one exclusive extension concurrently | Reproduced late host-registration rejection after both callbacks run (H1/H1b) | Reject predictable conflicting claims before loser activation; no residual losing publication | Baseline reproduced; remedy pending |
| Tool unsubscribe throws during unmount | H2-plugin reproduces retained tool and active publication, skipped deactivation and ineffective retry | Remaining cleanup runs; errors aggregate; repeated/concurrent unmount shares settlement | Baseline reproduced; remedy pending |
| Adapter-wide shutdown encounters one throwing product disposer | Inspect `vendor/meta-protocols/dsh-std/packages/adapter-dsh/src/index.ts:1186-1197`, then inject failure across multiple mounted facets | Attempt cleanup of every independent facet; retain all failures and incomplete ownership | Pending |
| Disposer never settles | Bound the test externally; measure shutdown state and remaining registrations | Explicit timeout diagnosis, inaccessible uncertain ownership and continued independent cleanup | Pending |
| Event handler registration permutations | Identify the old event point's declared ordering policy before comparing | Same decision/output for equivalent plans; causal cycle rejection | Pending |
| Child route unauthorized or effort unsupported | Distinguish stub forwarding from real tool-level policy validation | Denial before child work; no implicit fallback, no invented effective-route receipt | Pending |
| Dispose old generation after reinstall | Existing lifecycle tests already cover this; repeat at broker/adapter boundary | New generation remains available, old disposer cannot delete it | Pending |

A successful remediation must run the same adversarial scenario with equivalent assertions. If only an isolated remedy is tested, report it as a proof of mechanism rather than a patched legacy implementation. No source changes to the original submodules are authorized in this investigation.

## Appendix A. Quick reference

| Topic | File and context |
|---|---|
| Original scope | `README.md:49-66`; `CONTRIBUTING.md:8-20` |
| Composition issue model | `vendor/meta-protocols/dsh-std/packages/composition/src/index.ts:41-61` |
| Existing batch rollback | `vendor/meta-protocols/dsh-std/packages/lifecycle/src/index.ts:200-219`, `LifecycleCoordinator.activate` |
| Existing staging and cleanup | `vendor/meta-protocols/dsh-std/packages/lifecycle/src/index.ts:241-335`, `activateOne` / `deactivateInstance` |
| Original Agent provider policy | `vendor/meta-protocols/dsh-std/docs/proposals/agent.zh.md:42-52,160-173` |
| Cordis service isolation | `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/cordis/lib/types/context.d.ts:71-99` |
| Host tool registration/guard | `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tools/lib/types/index.d.ts:631-656` |
| Child routing contract | `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tool-subagent/lib/types/model-selection.d.ts:32-80` |
| Settings/session sampling | `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai/dsh-tool-subagent/lib/types/model-selection-settings.d.ts:12-24,37-41` |

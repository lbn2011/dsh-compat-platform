# DSH compatibility platform — next development roadmap

Date: 2026-11-04. Status: proposed next phases, not execution authorization.

> [Decided] Preserve four independent repositories, official-source-based design, ds4.1flash scoped implementation and repository test records, parallel code work and serial resource-bounded execution. No production GUI changes, publication or permission expansion without explicit approval.
> [Verified baseline] Eight isolated Loader cases / 37 assertions accepted; optional unit suite 188/188 and entry suite 60/60. These are different scopes, not a combined certification.
> [Pending] Approve each next slice, choose actual pilot plugins, and decide the public packaging/support policy before release.

## 1. Current state and evidence

Existing experiment path:

```
explicit case-set + isolated runner
  -> prepare -> actual Loader collector
  -> evaluate observations
  -> canonical evidence validator/projector
  -> read-only diagnostics -> bounded acceptance report
```

Key implementation locations: `experiments/admission-loader-fixture/run-loop.mjs`, `collect.mjs`, `evaluate.mjs`; `experiments/acceptance/admission-loader-real/main.mjs`; protocol `src/admission-evidence.js`, driver `src/admission-evidence.js`, analyzer `src/admission-diagnostics.js` in their respective repositories.

- The real eight-case result and limits are recorded in `projects/dsh-plugin-kit/docs/testing/2026-11-04-admission-optional-real.md:67-95`. Unknown coverage is empty for this catalog only; certification remains false.
- `projects/dsh-compat-platform/README.md:9-14,28-32` describes an implemented static analyzer but future runtime/host/client packages. Additional evidence modules have since been implemented; README must be reconciled against actual exports and records, not taken as a complete current inventory.
- `projects/dsh-plugin-kit/README.md:12` still lists two templates although admitted-template acceptance exists. Documentation synchronization is a delivery task, not a reason to rerun old tests.
- `projects/dsh-agent-test-driver/package.json:10-15` exports the host plugin and policy, not a stable admission-evidence API. Current projection is not equivalent to a shipped collector interface.
- Prior protocol already provides lifecycle, cleanup, composition and conformance concepts. New normative work must identify a demonstrated defect or uncovered interoperability need rather than rename those concepts.

## 2. Gaps

| ID | Current | Required next |
|---|---|---|
| D1 | Working experiment, workspace paths and execution policy intertwined | Reusable acceptance core and explicit isolated-host adapter, with a thin experiment wrapper |
| D2 | Evidence primarily from controlled scenarios | Real plugin pilot feedback and explicit managed/adapted/unmanaged boundaries |
| D3 | Declarations and runtime evidence diagnosed separately | Unified, evidence-graded report without upgrading missing evidence to success |
| D4 | Host-only tooling and incomplete author guidance | Version-aligned templates, migration guidance and practical development Skills |
| D5 | No native platform user interface | Read-only native DSH host/client integration after report contract stabilizes |
| D6 | Approved repair is only a requirement | Typed, narrowly approved plans with stale-input refusal, receipts and bounded recovery |
| D7 | Single pinned baseline; private packages | Defined support matrix, packaging verification and release decisions |

## 3. Phase sequence and acceptance gates

### P0 — stabilize the acceptance interface (D1; recommended immediate slice)

Deliver one reusable evidence/acceptance path without rebuilding the host or changing production tools.

- Inventory exports, templates and current records; fix stale status descriptions.
- Separate pure report/projection logic, the Loader-specific adapter, and machine-specific resource orchestration. Do not move systemd/bwrap policy into the protocol or ordinary author SDK.
- Agree on ownership: driver owns reusable acceptance/observation adapters; spec owns semantics/validation; platform owns diagnostic presentation; kit owns author-facing primitives. Keep the parent experiment as a regression consumer.
- Design an explicit local entry with selected case set, explicit input/output, source baseline, limitations and distinct outcomes. Prefer a small local command/library surface, not a new web server or immediate production tool registration.
- Preserve existing draft schemas and refusal semantics. Metadata consistency does not authenticate evidence. No implicit scanning/importing of untrusted plugins.

Gate: one documented invocation consumes existing evidence read-only; then one bounded isolated run demonstrates the reusable path and preserves expected conflict, incomplete observation, cleanup failure and source-drift rejection controls. Review exact CLI/export contract before implementation. Do not repeat the full historical matrix merely to rename files.

### P1 — author kit and two pilot integrations (D2/D4)

Select pilots with the user: one tool-oriented plugin and one service/event-oriented plugin, with explicit source/license and isolated-test permissions. Start with a minimal generated reference plugin if real candidates are not selected, but do not call it ecosystem adoption evidence.

- Document managed versus wrapper-adapted versus unmanaged behavior. Admission only coordinates callers sharing the same coordinator; it cannot intercept all native registration automatically.
- Publish usable local dependency examples and migrations using existing cleanup/admission APIs, without a parallel Loader or registry.
- Add Skills for design, scaffold, implement, migrate, verify, diagnose and release preparation; integrate with existing Skill Hub. Each Skill names supported versions and test/evidence boundaries.
- Add TypeScript host template checks in a bounded isolated setup after JS host path is stable; defer client template until the native client surface is reviewed.

Gate: both chosen pilots have reproducible isolated load/unload, conflict and cleanup evidence and a migration note describing required source changes. No paid model calls or production installation by default.

### P2 — useful Forge-like diagnostics (D3)

Build on the existing analyzer rather than importing Forge assumptions wholesale.

First increment: explicit declarations + supported runtime receipts + explicit profile inventory export -> one report with source kind, baseline, severity, confidence/limitations and actionable explanation. Capture snapshots and differences without labelling absent data as disappearance.

Next increment: dependency/loadability and configuration mismatch analysis using reviewed official surfaces. Trusted configuration extraction can execute imports or initialize profiles; it is not interchangeable with inert JSON analysis and requires a separately disclosed path.

Gate: at least one real conflict and one missing-evidence scenario produce correct, attributable findings; a clean static report never implies activation or runtime health. Suggestions remain read-only.

### P3 — native read-only GUI (D5)

After the report contract is stable, implement platform host/client packages using supported DSH services and GUI extension points. Pages: inventory/dependencies, findings, evidence details, snapshot comparison. Do not create another HTTP server, Loader, registry or skill manager.

Gate: use an explicitly authorized isolated development GUI; verify built artifacts and the exact test URL with browser evidence. Distinguish code compilation from actual browser acceptance. Production URL 3080 remains untouched unless separately authorized.

### P4 — explicitly approved repair (D6)

Begin with one narrow reversible operation, not broad autonomous environment repair.

Typed plan -> preview/diff -> explicit native approval -> revalidate baseline/hash/revision -> apply -> receipt -> postcondition verification. Treat dependency installation, reload/restart and deployment as separate actions/approvals. Never present backup as guaranteed rollback of external effects.

Gate: expired input, denied approval, partial failure and recovery paths are exercised; no mutation before authorization; exact affected resources and recovery limitations are visible.

### P5 — compatibility matrix and private release candidate (D7)

Begin baseline testing early during P0-P2, but claim support only after actual runs. Select a second host version based on intended users, not whatever package happens to be installed. Resolve package-specific peers and probe semantics; never assume all DSH packages share one version.

Gate: package/tarball installation in an isolated consumer with no sibling-path production imports; documented tested host/Node matrix; source/license review; versioning and breaking-change policy; no unsupported compatibility claims. npm scope, license, remote, release and publication remain user decisions.

## 4. Four-repository work allocation

| Repository | Immediate work | Later work |
|---|---|---|
| spec | Freeze draft evidence semantics and version rules; conformance vectors for actual gaps | Pilot-driven additions, matrix/version policy |
| kit | Correct template/docs inventory; author examples and migration Skills | TS/client templates and pilot-driven helpers |
| platform | Stable read-only report projection over explicit inputs | Inventory/dependencies/snapshot differences, native UI, approved repairs |
| driver | Reusable collector/adapter boundary and local acceptance entry | Isolated host matrix and controlled integration support |

Lead freezes shared interfaces and reviews raw evidence. Authors may work concurrently in disjoint scopes; there is one execution queue across all four repositories, not four independent 768 MiB workloads. Record failures and process deviations in the repository that owns the tested feature.

## 5. Prioritization rules and risks

- Experiment growth without user value: finish P0 and a pilot before adding more synthetic scenario catalogs.
- Schema churn: preserve current schema until a specific pilot need justifies a versioned extension; keep explicit compatibility handling.
- Resource exhaustion: retain verified caps, one-shot memory gate, serial execution and no automatic retry. Existing lightweight reference is 768 MiB/swap 0/Tasks32/CPU50%/120s/old-space384 with 1200 MiB availability gate; reassess heavier tasks explicitly.
- False evidence: keep unit, mock-host, actual Loader, browser and multi-version results separate; hashes are selected-byte witnesses, not provenance certification.
- Unsafe repairs: deliver read-only reports first, require typed approved operations and postcondition checks.
- Schedule uncertainty: use bounded acceptance slices rather than promise dates before pilots and API surfaces are selected. Stop to diagnose failures, not broaden assertions to obtain green results.

## 6. Pending decisions before affected phases

1. P0 local command versus library-first public interface: recommend a small library plus a thin local command, with the existing experiment wrapper preserved.
2. Two pilot plugins and authorized source scopes: user selection required before adapting third-party code.
3. Second supported host version and actual deployment platforms: choose from real user needs.
4. npm scope, license, remotes, private release/distribution policy: unresolved; no publishing implied.
5. Native GUI and first repair operation: choose after real pilot findings, not in advance of evidence.

## Appendix A. Evidence index

| Context | Workspace-relative reference |
|---|---|
| Latest real eight-case acceptance | `projects/dsh-plugin-kit/docs/testing/2026-11-04-admission-optional-real.md:67-95` |
| Host warnings and non-certification | `projects/dsh-plugin-kit/docs/testing/2026-11-04-admission-optional-real.md:125-140` |
| Optional unit acceptance | `projects/dsh-plugin-kit/docs/testing/2026-11-04-admission-optional-unit-recheck-3.md` |
| Entry acceptance | `projects/dsh-plugin-kit/docs/testing/2026-11-04-admission-optional-main-unit-recheck.md:1-6` |
| Platform current/future package boundaries | `projects/dsh-compat-platform/README.md:9-14,28-32` |
| Kit root/subpath and injected validation boundary | `projects/dsh-plugin-kit/README.md:25-31` |
| Driver present export boundary | `projects/dsh-agent-test-driver/package.json:10-15` |

Earlier handoff documents remain historical snapshots; the accepted all-eight result and this proposed roadmap are later developments. This document does not authorize execution of every phase.

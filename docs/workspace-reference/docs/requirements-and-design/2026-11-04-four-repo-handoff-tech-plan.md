# Four-repository DSH compatibility platform — handoff

Date: 2026-11-04 (Asia/Shanghai). Status: first batch completed; next batch not started.

> [Decided] The user wants an independent protocol focused on demonstrated defects and uncovered cases in the old protocol, a thin plugin author kit, Forge-like diagnostics with explicitly approved repair, and development Skills. Work must follow actual official DSH source, not invented APIs.
> [Decided] Delegate scoped implementation and test execution to ds4.1flash; Lead owns interface coordination and evidence review. Parallel code work is allowed; heavyweight execution is serial. Execution agents must write test records into the relevant repositories.
> [Pending] The next recommended slice is real observation collection → explicit admission evidence → read-only diagnostics. This is a recommendation, not an already completed or fully specified feature.

## 1. Start here

Workspace: `/root/dsh-ecosystem-spec`. This parent is a research/index workspace, not the implementation package.

Four independent nested Git repositories (not assumed submodules):

| Directory relative to workspace | Responsibility |
|---|---|
| `projects/dsh-compat-spec` | Declaration and evidence contracts, reference validation |
| `projects/dsh-plugin-kit` | Author helpers, cleanup/admission primitives, generated templates and Skills |
| `projects/dsh-compat-platform` | Read-only analysis and evidence diagnostics; broader platform remains incomplete |
| `projects/dsh-agent-test-driver` | Bounded isolated-host control and reusable evidence projection |

Do not infer clean trees from `git status --untracked-files=no`. The handoff check showed parent modifications to `vendor/meta-protocols/dsh-distribution` and `vendor/meta-protocols/dsh-std`; preserve them. Earlier initialization created private repositories without commits/remotes; no commit/push was authorized in this work. Reinspect each repository, including untracked files, before changes. A parent Git commit does not version the nested repositories' contents.

The previous goal `goal-4973e018-8b84-479f-b390-455586594bb4` was successfully marked complete, revision 7. Do not reopen it just to repeat accepted tests. No unfinished execution is being handed over; verify actual jobs/units before starting new execution rather than assuming historical process state persists.

## 2. Environment and non-negotiable boundaries

- Current GUI/production service: `http://127.0.0.1:3080`. Do not stop, replace, rebuild or reconfigure it for laboratory work. Do not modify production `/root/.dsh`.
- Installed implementation location: `/www/server/nodejs/v24.21.0/lib/`. Installed DSH was observed as `0.2.1-rc.2`; do not confuse this with the tested source baseline.
- Official source: `.cache/upstream`, pinned at `ce7073d51254c26cd63b22a60835b8f948deb447`, source version `0.2.2-alpha.2`. Verify the pin; do not silently follow upstream master.
- Isolated writable build copy: `experiments/dsh-live-lab/build-checkout`. Existing built artifacts were used for real Loader tests. Do not reinstall or rebuild by default.
- Node observed: `/www/server/nodejs/v24.21.0/bin/node`, v24.21.0; source baseline requires Node >=24.9.0.
- Do not create a dsh-Go repository. The user explicitly cancelled that proposal; existing `/data/dsh-Go` changes belong to the user and must be preserved.
- No publication, deployment, Git commit/push, license selection, production migration or destructive cleanup is implicitly authorized.
- Skills should integrate with the installed Skill Hub; do not build a second skill manager.

### Resource safety

A previous workload incident saturated CPU and made SSH unavailable; the user rebooted the server. Directory/profile separation is NOT resource isolation.

Latest accepted lightweight unit and Loader runs used:

```
Type=exec
MemoryMax=768M
MemorySwapMax=0
TasksMax=32
CPUQuota=50%
RuntimeMaxSec=120
NODE_OPTIONS=--max-old-space-size=384
node --test --test-concurrency=1
```

Use the existing reviewed runners as references, not unbounded `npm test`/build commands. Read effective cgroup limits inside the actual unit before workload; use a single MemAvailable gate >=1200 MiB, not polling until a gate passes. Preserve bwrap read-only root, private PID/network/IPC/UTS, minimal environment and explicitly scoped writable output. V8 total heap can report 576 MiB despite a 384 MiB old-space cap; neither is the cgroup limit. Post-`--collect` systemctl defaults are not evidence of historical limits.

If memory is insufficient, inspect usage and remove only verified task-owned obsolete processes, or reduce/split work. Do not kill `dsh-web.service`, drop caches, raise limits or retry automatically. Full Host TypeScript compilation previously OOM-killed even at a 1536 MiB total cap; never restart full/force builds casually. Historical incremental compilation is not a clean-build guarantee.

## 3. Implemented current state

### 3.1 Author kit and real Loader integration

Key files under `projects/dsh-plugin-kit`:

- `src/cleanup.js`: `createCleanupScope` retains cleanup entries, runs independent callbacks, aggregates failures and shares settlement. No deadline or forced isolation; a never-settling callback can still block.
- `src/managed-registration.js`: `registerManagedResource` acquires synchronous ports and defers independent cleanup. Callable native disposers must be accepted BEFORE testing thenability: Cordis returns callable thenables. Preserve exact native identity.
- `src/admission.js`: `createAdmissionCoordinator` reserves full `[kind,name,scope]` tuples synchronously/all-or-none before activation. Caller must share the same coordinator. No module-global or cross-process authority. Claims require exact own fields and already-trimmed values. Failed activation/cleanup quarantines claims; successful close releases after settlement. Do not bypass quarantine by silently replacing the coordinator.
- `src/manifest.js`, `src/scaffold.js`, `templates/`: default `host-tool` preserved; optional `host-tool-managed` and `host-tool-admitted` implemented. Local kit dependency must be explicitly supplied through `file:`; do not guess/install it.
- Admitted template requires the externally supplied `pluginAdmission` provider; no private fallback coordinator. Provider identity/continuity is a tested boundary.

Important host lesson: ordinary constructible `apply` functions can follow Cordis's constructor branch, where returned cleanup is not collected as expected. Managed templates use a non-constructible arrow entry. Loader unload fulfillment does not prove cleanup success: Cordis catches/logs top-level disposer failures. Tests must separately observe close rejection and callback counters.

### 3.2 Independent admission evidence lane

Authoritative draft: `projects/dsh-compat-spec/spec/admission-evidence.md`.

Version: `admission-evidence/0.1-draft.1`. The user chose a separate lane, not an extension that repurposes coexistence case IDs. Remaining interface details were Lead-frozen for implementation, NOT human-ratified as a published standard.

Required cases: `admission-admitted`, `admission-refused-conflict`, `admission-activation-throw`, `admission-cleanup-failure`.
Optional cases: `admission-lease-state`, `admission-tuple-shape`, `admission-remount-same-coordinator`, `admission-visibility`.
Read the draft's exact assertion catalog rather than reconstructing it from names.

- `passed`/`refused`: required assertions present and true; `refused` only where contract permits expected conflict refusal.
- `failed`: actual evaluated false assertion(s).
- `not-run`: genuinely unattempted, empty assertions and a limitation. Attempted but lost/incomplete observations must refuse conversion, not fabricate false assertions or claim not-run.
- Unknown optional coverage is not a pass. `certification:false` always.
- Tier/metadata are claims, not authenticated runtime provenance. Alias grammar is not privacy sanitization; free text may contain sensitive data.

Actual interfaces:

```
validateAdmissionEvidence(value)
  -> { valid, issues: [{ code, path }], summary? }

projectAdmissionEvidence(input, { validateAdmissionEvidence })
  -> { valid, issues, document?, summary? }

diagnoseAdmissionEvidence(value, { validateAdmissionEvidence })
  -> { valid, certification: false, issues, findings, summary? }
```

Locations respectively:
`projects/dsh-compat-spec/src/admission-evidence.js`,
`projects/dsh-agent-test-driver/src/admission-evidence.js`,
`projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js`.
Each has adjacent `.d.ts` and tests. Consult actual types for exact result unions.

Validator summary includes schemaVersion, certification:false, coverage `{required,present,unknown}`, canonical cases `{id,status,assertionCount,failedAssertions:string[],limitations}`, and global limitations. Invalid results have nonempty issues and no summary; valid results have empty issues. Wrappers inject the canonical validator once and validate its result shape rather than copying the protocol catalog.

Driver adapter projects caller-evaluated inputs and a whitelist; it does NOT infer assertions from raw driver operation success, does not collect native receipts and is NOT wired into plugin tools. No new root exports, package subpaths, CLI or JSON Schema file were added for this lane. Direct-path imports are currently used. Existing declaration/coexistence lanes are preserved.

Cross-repository integration lives in `experiments/admission-evidence-integration.test.mjs` with static imports of all three real modules; production modules do not import sibling repositories.

## 4. Acceptance evidence — read these before rerunning anything

These are separate historical suites, NOT a sum or universal certification.

| Scope | Verified result | Record (workspace-relative) |
|---|---|---|
| Admitted template/provider real isolated Loader | 35/35 assertions; probe/prepare/arm 0, external validator 0, systemd 0 | `projects/dsh-plugin-kit/docs/testing/2026-11-04-admitted-template-loader.md` |
| Admitted launcher regression | 56/56 after two test-only fixes; earlier 54/56 retained | `projects/dsh-plugin-kit/docs/testing/2026-11-04-admitted-launcher-recheck.md` |
| Admission evidence modules + cross-repo interface | 101/101 tests, no skip, Node/systemd 0 | Three repositories' `docs/testing/2026-11-04-admission-evidence-recheck.md` listed below |
| Initial admission evidence attempt | 95/101, six failures; retained unchanged | Same three repositories' `docs/testing/2026-11-04-admission-evidence-batch.md` |
| Managed cleanup real Loader | generated23 + synthetic fault53 + run10 checks passed | `projects/dsh-plugin-kit/docs/testing/2026-11-02-managed-loader-lifecycle-recheck.md` |
| Coexistence diagnostics | 57/57 (19 diagnostics +38 runtime evidence tests) | `projects/dsh-compat-platform/docs/testing/2026-11-03-evidence-diagnostics-recheck.md` |

Three latest evidence records:
- `projects/dsh-compat-spec/docs/testing/2026-11-04-admission-evidence-recheck.md`
- `projects/dsh-compat-platform/docs/testing/2026-11-04-admission-evidence-recheck.md`
- `projects/dsh-agent-test-driver/docs/testing/2026-11-04-admission-evidence-recheck.md`

Latest raw run: `experiments/acceptance/admission-evidence-batch/runs/20261103T171615Z-admission-evidence-batch/`.
Unit `admission-evidence-batch-20261103T171615Z`; 101/101, 790.249003 ms Node duration, 865 ms workload wall time, peak38969344 bytes (~37.16 MiB), pids peak20, memory events zero. Actual gate1282148 kB >=1228800 kB. Seven source/test input hashes stable within run; four differ from the first failed run due reviewed fixes. Preserve both histories. Raw `unit.log:132-150` contains result and accounting.

Initial failures were test import/path/fixture mismatches; additionally platform hidden-field checking was strengthened to `Reflect.ownKeys` with regression cases. Do not reduce this history to 'all failures were harmless' or erase the initial failed verdict. A protocol author's out-of-envelope `node --check` violation is disclosed in records and is not accepted test evidence.

Real admitted Loader run: `20261103t161901z-367317`, unit `admitted-template-20261103T161837Z.service`; peak186.2 MiB from systemd journal, 4.527s service runtime. Host backing `experiments/dsh-live-lab/admitted-template/run-backings/20261103t161901z-367317/run-20261103t161901z-367317/records/run.json` differs from sandbox `work/` paths. Synthetic quarantine is explicitly labelled; this run does not prove private generated close callbacks/stale cleanup. Do not invent those observations.

## 5. Remaining gaps and recommended next slice

| Gap | Current state | Recommended next step |
|---|---|---|
| D1 Real observations are not connected to the new evidence lane | Validator, projector and diagnostics work on explicit evaluated input | Design a caller-owned collector/translation layer with auditable per-assertion sources |
| D2 No end-to-end real evidence diagnostic artifact | Real Loader records use fixture-specific schemas; new lane has generic minimum assertions | Map only assertions actually supported; refuse missing observations; retain raw records and hashes |
| D3 Integration surface is experimental | New lane is direct-import only; no plugin/CLI wiring | Confirm desired first surface before choosing CLI, plugin tool or library export |
| D4 Broader platform incomplete | UI, approved repair executor, cross-version matrix and full TS/client Skills are not finished | Keep these as later separate scopes, not silently part of a collector patch |

Suggested next acceptance: one existing isolated Loader scenario → explicitly justified generic evidence document → canonical validator → driver projection and platform findings. Include expected-refusal and incomplete-observation negative controls. Reuse current schemas and runners; do not relabel raw `ok:true` as passed assertions. Decide whether a collector belongs to caller-side experiments or a reusable package before implementing it.

[Pending] Confirm the next slice's surface and semantics with the user when ambiguous. Start with read-only source/record review and a small plan; do not automatically run tests just to regain context.

## 6. Collaboration and execution protocol

1. Discover the available model route; previously `provider=qiu`, `model=deepseek-v4.1-flash`, reasoning high worked. Use exact current catalog, do not assume availability.
2. Give each author a disjoint file scope and unified interface. Code-only tasks mean NO shell/node/syntax check/test/build/install. Historical violations must not be hidden.
3. Wait for frozen sources before the sole executor runs. Do not run parallel tests/builds, duplicate a live attempt, poll memory repeatedly or retry automatically.
4. Executor writes a skeleton before launch and final records in each affected repository: exact inputs/hashes, argv, actual cap readback, gate, exits, counts, peak, raw evidence, failures and deviations. 'Not run', 'preflight refused', 'failed', 'passed' are distinct.
5. Lead reviews raw outputs and assertions, not just agent summaries. Several past summaries were inaccurate or unfinished despite files existing. Check filesystem before assigning replacement work.
6. Prefer short progress updates; the user asked to save tokens. Do not dump repeated tool status or historical logs into conversation.
7. Subagent messaging sometimes failed for old IDs; later direct `send_message(agent_id, message)` worked. Discover actual current agents; never invent IDs or assume delivery on error. A new conversation should not depend on old agent sessions.

## 7. Risks and mitigations

- Resource exhaustion → enforce process-tree cgroups plus timeout and serial execution; no unbounded build retries.
- False compatibility claims → distinguish parsed receipt consistency, mock-port tests, real Loader checks and browser/cross-version coverage.
- Cleanup misinterpretation → observe exact close Promise/callbacks independently of Loader fulfillment.
- Scope/ownership confusion → static tuple scope is not automatic native host ownership; shared coordinator requires explicit same-instance provisioning.
- Sensitive receipt leakage → whitelist public fields; aliases/free text are not automatically sanitized; never include credentials.
- Evidence loss → preserve prior failed runs, run directories and within-run hashes; do not overwrite spent roots.
- Stale documentation → current status sections override historical draft-stage 'not run' text only for the cited tests, not unrelated features.

## Appendix A. Minimal reading order

1. This handoff.
2. `projects/dsh-plugin-kit/docs/testing/2026-11-04-admitted-template-loader.md:1-38` — actual Loader result and limits.
3. `projects/dsh-compat-spec/docs/testing/2026-11-04-admission-evidence-recheck.md:1-32` — latest module acceptance and evidence pointers.
4. `projects/dsh-compat-spec/spec/admission-evidence.md` — exact authoritative draft catalog/fields.
5. Three module/type pairs named in §3.2 and `experiments/admission-evidence-integration.test.mjs`.
6. `projects/dsh-agent-test-driver/docs/requirements-and-design/2026-11-03-acceptance-evidence-design.md` — current projection versus historical unimplemented raw-receipt proposal.
7. `experiments/acceptance/admission-evidence-batch/run.sh` and `payload.sh` — bounded execution reference, not permission to rerun.

This handoff records completed work and recommendations; it does not authorize deployment or claim the complete product is finished.

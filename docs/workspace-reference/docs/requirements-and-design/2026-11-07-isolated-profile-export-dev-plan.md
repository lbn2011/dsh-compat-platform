# Isolated profile export — development plan

> Date: 2026-11-07. Status: the serial unit recheck passed observation 35/35, capture 21/21 and preparation 42/42. See the [acceptance record and history](../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-unit-split-recheck-2.md). The earlier capacity refusal and two failed batches remain preserved. These are module tests, including simulated process/filesystem ports—not successful official CLI export evidence. This historical unit-only boundary is superseded by the real-export result below.
> [Decided] The user selected isolated official profile export, then a newly created controlled test profile rather than a production-profile copy. Use ordinary `--dump-config`, not schema collection. No production profile/GUI changes, installation, publishing or automatic retries.
> Current gate: after source review and author freezes, the user approved one serial unit batch for the new evaluator and orchestration modules. The sole executor has received GO for `experiments/acceptance/profile-export-orchestration-unit-split/run.sh`; the first batch recorded evaluator 39/39 and orchestration 45/46, stopping with exit 11. Its failure remains in the batch record. Static review identified a test that renamed an ordinary Error rather than constructing the real PrepareRefusal class. Only that test file was corrected, including a lookalike-error negative case; the user then approved one same-budget recheck. It completed with evaluator 39/39 and orchestration 47/47, no skipped/cancelled/todo tests, both Node/systemd exits 0 and batch exit 0. Lead checked the raw TAP tails and statuses. The nine selected inputs were unchanged within the run; only the orchestration test file changed relative to the first batch (not a dependency-closure or exclusive-causality claim). See the [recheck and six-event history](../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-orchestration-unit-split-recheck.md). At that unit-test milestone, actual official CLI export was still unexecuted and separately gated; the subsequent authorized result is recorded below. Each unit retains the approved 384 MiB / swap 0 / CPU 50% / TasksMax 32 / 120-second / old-space 192 MiB envelope and one 819200 KiB available-memory gate. First non-green stops the batch; no automatic retry. These tests use in-memory or fake ports, including real evaluator integration, and do not run the official CLI. See the [new batch record](../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-orchestration-unit-split.md).

## Current real-entry review gate

The independent [real-entry draft](../../experiments/acceptance/profile-export-real/README.md) was initially **NOT RUN and not approved for execution**. The following paragraph preserves that review and unit-test history; current real-export acceptance is recorded below. Its new entrypoint and shell wrappers are not covered by the preceding module tests. Static review returned corrections for exact scenario check counts, dense stage/artifact lists, exclusive run-root creation, exact import identity, drained output instead of forced exit, fail-closed activity queries, checked prelaunch evidence writes, correct `diff` status handling, strict runtime-span parsing, and consistent unique producer/consumer fields. Earlier unfinished field-name/function reconciliation was subsequently completed and statically reviewed; this does not establish runtime success. The entrypoint test file has been written. On 2026-11-07 the user approved preparation of a separate unit entry, Lead review, then ONE bounded attempt covering that test file and syntax checks of the two real-entry shell scripts. After review, the first bounded attempt ran: both syntax checks returned 0; the main suite recorded 52/53 passing, with a trailing-separator case using an identity realpath stub. The runner also rendered a zero-match field count incorrectly. The test was corrected to model a differing canonical path, and the runner's awk count was explicitly initialized; the real export implementation was unchanged. The user approved ONE same-budget recheck and Lead issued that GO. The recheck completed with 54/54 tests passing, zero skipped/cancelled/todo, both syntax checks 0, Node/systemd/batch exits 0, and terminal not-found/inactive with MainPID=0. Lead checked raw TAP, status and effective limits: 402653184-byte memory cap, swap 0, pids 32, CPU 50000/100000, Type=exec and 120000000 µs runtime; the single capacity sample was 1009492 KiB against 819200 KiB. See the [recheck record](../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-main-unit-recheck.md). Retain the original 52/53 failure. The new total reflects an added independent test, not a retroactive correction of the old count. This verifies mocked entrypoint behavior and shell parsing, not actual CLI export. Syntax checks must precede Node within the same verified 384 MiB / swap 0 / TasksMax 32 / CPU 50% / Type=exec / 120-second envelope, with old-space 192 MiB and one 819200 KiB capacity gate. Any non-green result stops; no automatic retry. Tests inject mocked execution ports; this permission does NOT authorize official CLI export or invocation of the real-entry shell scripts. Existing successful and failed records remain unchanged.

## Real-export acceptance (2026-11-07)

The sole authorized batch `20261107T062654Z-profile-export-real-512194-18141` completed all three scenarios: probe 3/3 checks, missing-bundle (`denied`) 4/4, and script-probe 5/5. All captured CLI exits, sandbox exits and systemd launches were 0. Stdout/stderr byte counts were respectively 333/0, 162/383 and 568/0. Lead reviewed the private receipts, unit logs, batch summary and all three terminal records. Each terminal was not-found/inactive/dead with PID 0, without a stop attempt.

Effective per-unit limits were memory 402653184 bytes, swap 0, pids 32, CPU 50000/100000, Type=exec and runtime 120000000 microseconds. Available-memory samples were 890168, 851944 and 836468 KiB against the 819200 KiB gate. The selected 23-input witness was reported unchanged; it is not a dependency closure. No automatic retry occurred. See the [repository record](../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-real.md) and [raw batch summary](../../experiments/acceptance/runs/20261107T062654Z-profile-export-real-512194-18141/summary.txt).

This establishes the controlled ordinary-export path and fixed textual checks, not a general YAML inventory parser, plugin activation, loadability, dependency satisfaction, or compatibility certification. Public observations retain `completeness: unknown`, `runtimeValidation: not-performed` and `certification: false`. Ordinary export writes only to the new isolated profiles in this experiment. The runner-only final corrections were not separately syntax-checked before this actual batch; earlier syntax success applies to earlier bytes.

## 1. Objective

Establish a bounded integration path from the pinned official CLI to configuration-export observations. Export success is not plugin loadability, admission success, dependency satisfaction or compatibility certification.

## 2. Current implementation evidence

Baseline source: `ce7073d51254c26cd63b22a60835b8f948deb447`, version `0.2.2-alpha.2`. Existing build checkout is a separate experimental copy; source pin alone does not authenticate ignored build artifacts.

- `apps/cli/package.json:14-16` declares `lib/bin.js` as the CLI executable.
- `apps/cli/src/bin.ts:55-63` dispatches ordinary export to `runDumpConfig`; schema dispatch is separate at lines 65-68.
- `apps/cli/src/args.ts:168-173` defines `--profile`, `--patch`, and the three dump flags.
- `apps/cli/src/dump-config.ts:32-42` prepares the profile, collects layers and prints rendered YAML.
- `apps/cli/src/profile-boot.ts:194-199` prepares and rewrites the profile root configuration. `--from-default-profile` can replace an existing directory and is excluded.
- `packages/boot/app-boot/src/profile.ts:728-745` can initialize a profile, remove old link projections and normalize its manifest. Even `loadProfileDirectory` calls `dropRetiredBundles` and is not a guaranteed read-only alternative.
- `packages/boot/app-boot/src/profile.ts:688-705` checks bundle compatibility and records skipped bundles rather than necessarily failing the whole export.
- `packages/boot/app-boot/src/index.ts:600-669` renders configuration without evaluating `!!js`. Rejected plugin rows can remain in output; rejected bundles contribute no layer. Source labels and configuration values may be sensitive.

Paths in this section are relative to `.cache/upstream/`, except the verified package metadata in `experiments/dsh-live-lab/build-checkout/`.

## 3. Gaps

| ID | Current state | Required change |
|---|---|---|
| D1 | Export may modify its profile | Fresh private home/profile; no existing profile reuse |
| D2 | YAML and stderr are separate, without a completeness receipt | Capture both streams and process outcome; never infer completeness from exit zero |
| D3 | Export contains configuration and paths | Controlled public fixtures only; raw artifacts are not a public diagnostic payload |
| D4 | No current export integration evidence | Exercise official built CLI rather than source-function wrappers |
| D5 | Existing declaration/resource evidence has different semantics | Keep configuration observations separate; do not invent resource claims or available capabilities |

## 4. Planned first slice

1. Review and freeze controlled manifests and patch layers.
2. Exercise normal composition, a skipped unresolvable bundle, and unevaluated `!!js` text using explicit fixtures. The missing-package scenario is not a bundle version-incompatibility test. Record what each observation actually proves.
3. Invoke the existing built CLI with explicit `--profile <controlled-name> --dump-config` under a minimal environment and isolated writable home. No `--from-default-profile`, schema export, plugin installation or production configuration discovery.
4. Preserve stdout, stderr, exit/signal, named-input hashes and effective resource readings. Bound output capture and execution; capture failure must not become success.
5. Produce a separate observation boundary before considering any inventory/dependency diagnostic mapping. Empty stderr is not completeness proof. YAML rows are configuration, not loaded-plugin identities.

## 5. Pending decisions and execution gate

- [Decided] Use an independently named, profile-local controlled bundle plus custom (non-shipped) profiles. Installation-first resolution must not silently substitute a different bundle. Compare fixed fixture markers, not an invented layer-count parser.
- [Decided] The experimental observation projection accepts only process exit/signal, captured stdout/stderr byte counts and capture completeness. It emits `profile-export-observation/0.1-draft.1`, `certification: false`, completeness `unknown` and runtime validation `not-performed`. It does not expose raw text, paths, row counts or layer labels. Exit zero with captured output is an export observation, not compatibility evidence.
- [Decided] The fixture source is a fixed 11-file whitelist covering `probe`, `denied` and `script-probe`. A preparer will create a fresh home, use exclusive writes and reject symlinks/non-regular inputs; partial failure preserves artifacts rather than deleting them. Candidate resolution uses installation-first order and requires the normal bundle's first hit to be the prepared local copy; the missing bundle must have no manifest at any candidate. Permission and inspection errors are not absence.
- [Pending implementation verification] Capture retains at most 1 MiB per stream in private buffers, with a 60-second child timeout and 2-second termination grace under the outer 120-second unit limit. Overflow/errors trigger termination and draining; only child close settles capture. EOF, truncation and errors remain distinct. Neither canonical-path checks nor dependency candidate inspection are a security sandbox.
- [Decided, user confirmed 2026-11-07] Separate serial trials use MemoryMax=384 MiB, MemorySwapMax=0, TasksMax=32, CPUQuota=50%, Type=exec, RuntimeMaxSec=120, Node old-space=192 MiB and a single 800 MiB available-memory gate. Unit verification precedes separately reviewed actual export. Each reviewed attempt needs its own GO; no automatic retry or increase.
- [Observed, bounded] The three controlled ordinary exports completed within this envelope in the single accepted batch. This is not a fit guarantee for larger or different profiles; unit success alone had not established CLI fit.
- [Decided] First-slice acceptance uses known controlled textual markers; no general YAML inventory parser or row-count claim. The missing-bundle case requires a normal exit, the surviving marker, and the specific missing-package diagnostic. The public observation projection does not classify warning text.
- [Pending] Any later structured row extraction requires a separately reviewed parser strategy. Do not evaluate YAML tags or add dependencies implicitly.
- [Decided] Public signal values use a fixed Linux vocabulary, not arbitrary caller strings; unknown signal strings are refused. Spawn failures without a measured exit/signal remain execution failures outside this projection, rather than fabricated process observations.
- One execution GO has been issued for the observation module's fixed unit-test entry only (`experiments/acceptance/profile-export-unit/run.sh`). That attempt exited 70 before Node: MemAvailable 764264 KiB was below the 819200 KiB floor, with no measured TAP counts. The refusal is recorded in `projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-unit.md`; it does not authorize a retry, capture test or actual profile export. That is the historical attempt, not a current execution grant. On 2026-11-07 the user approved preparation, Lead review, and then one new serial batch for observation/capture/preparation unit tests, with the same per-unit budget and first refusal or failure stopping the batch. The new `experiments/acceptance/profile-export-unit-split/` entry is preparation-only until Lead review and execution GO; later targets remain not-run if an earlier target is non-green. This does not authorize a real CLI export or an automatic retry. The original entry and refusal evidence remain unchanged.

### Current real-export authorization

The user approved final review followed by **one** serial real-export batch for `probe`, `denied` and `script-probe`, retaining the per-unit budget above and stopping at the first non-green result. After the real runner's final static corrections were reviewed, Lead issued the sole execution GO to ds for this batch. That one batch has now completed as recorded above; its GO is consumed and does not authorize another attempt. The last main-unit run passed 54/54 and both shell syntax checks, but those syntax results precede the current runner-only edits; they do not validate the revised bytes or establish real export success. The final review found and is correcting whole-line `sha256sum` length validation, prelaunch evidence-write handling, terminal-query gating and exit-73 propagation. No real export had been launched at that review point. The subsequent single batch is recorded above; earlier refusals and failures remain preserved.

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Existing profile overwritten or normalized | Fresh test-owned home and canonical containment checks |
| Secret/path disclosure | Synthetic public input only; fixed public diagnostic fields; raw artifact handling separate |
| Exit zero mistaken for full inventory | Explicit unknown completeness and skipped-bundle scenario |
| Schema import expands trust | Exclude schema export and arbitrary user plugin modules |
| Hidden artifact drift | Record selected built inputs and source pin with coverage limitations |
| Resource pressure | Hard cgroup limits, no swap, serial execution, capacity gate and stop on failure |

## Appendix: related work

- [Combined report plan](<2026-11-06-combined-report-dev-plan.md>) — separate evidence channels.
- [Snapshot comparison plan](<2026-11-06-snapshot-comparison-dev-plan.md>) — structural changes, not health judgments.
- [Controlled fixture](../../experiments/profile-export-fixture/README.md) — module and real-export evidence remain distinct; see the current result above.

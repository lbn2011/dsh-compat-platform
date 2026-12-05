# acceptance — one fixed entry, named suites, no ad-hoc `systemd-run`

Status: **written, NOT RUN.** Nothing in this directory has been executed for this
revision, and no test, unit, probe or CLI was run against it. What follows is code
plus the reasons it is shaped this way, and a source-level review checklist
(§Review checklist) — the only verification this revision claims is a reading of
the source. Every "runnable" in the table below means *reaches its launch path*,
not *has been observed to pass*.

**The `cleanup` suite added in this revision is NOTRUN**: nothing here has been
executed. All three of its pinned files are on disk, the third being the
cleanup-differential experiment's delivered case
(`experiments/cleanup-differential/test/cleanup-differential.test.mjs`); the
source-existence gate that refuses when any pinned file is absent is unchanged and
now passes for all three, and no `runs/` or `reports/` artifact in this repository
covers a cleanup run.

This replaces the habit of typing a fresh `systemd-run … bwrap …` argv per
experiment. There is exactly one entry point and an allowlist of named suites.
There is no generic command mode, no `eval`, no `sh -c`, no pass-through argv, and
no way for the environment to widen a limit.

```bash
./acceptance.sh list                                   # allowlist + honest status
./acceptance.sh run unit                               # driver: eight exact files
./acceptance.sh run analyzer                           # analyzer: five exact files
./acceptance.sh run cleanup                            # cleanup: three exact files
./acceptance.sh run evidence-cli reports/<run>/<file>  # one read-only CLI run
./acceptance.sh run coexistence                        # hands over to that envelope
```

## Suites

| suite | evidence class | mode | envelope | status |
| --- | --- | --- | --- | --- |
| `unit` | `unit` | own envelope | 768M / CPU 50% / swap 0 / tasks 32 / 120s / gate 1200 MiB | runnable |
| `analyzer` | `unit` | own envelope | same 768M envelope | runnable |
| `evidence-cli` | `unit` | own envelope | same 768M envelope | runnable, needs a report path |
| `coexistence` | `realhost` | own envelope, **dispatched** | 1536M / swap 0 / tasks 32 / 120s / gate 1700 MiB | runnable (the coexistence script owns the unit) |
| `cleanup` | `unit` | own envelope | same 768M envelope | **wired, NOTRUN**: three literal files, all on disk; a missing one still refuses |
| `generated-lifecycle` | `realhost` | — | — | **unavailable** |
| `agent-guard` | `realhost` | — | — | **unavailable** |
| `launcher-ready` | `cli` | — | — | **unavailable** |

Unavailable is a verdict (`78`), not a fallback: the entry prints and records why
instead of pretending to be runnable.

- **`cleanup`** is now wired to three literal files, repo-relative, in
  `CLEANUP_TESTS` and in its own payload `lib/unit-cleanup-tests.sh`:

  | # | file | state |
  | --- | --- | --- |
  | 1 | `projects/dsh-plugin-kit/tests/cleanup.test.js` | on disk |
  | 2 | `projects/dsh-plugin-kit/tests/managed-registration.test.js` | on disk |
  | 3 | `experiments/cleanup-differential/test/cleanup-differential.test.mjs` | on disk |

  Entry 3 is the cleanup-differential experiment's delivered differential case. All
  three are **mandatory**: while any one of them is absent the preflight adds
  `missing_file:test_file:<path>`, the receipt records it as `missing_sources=…`,
  and the run is `refused` (`64`) before a unit, a lock or an output directory
  exists. **Nothing is skipped** — two of three would be green evidence for a set
  nobody asked for. **Nothing in the cleanup path has been executed.**
- **`generated-lifecycle`** used to delegate to the sibling's single-unit script
  and finish `pass` while recording `envelope_verified=no`. That was unsupportable:
  in the one recorded execution the child's own in-unit capture printed
  `cgroup =` with `cat: /sys/fs/cgroup/: Is a directory` (×4) and
  `unit-show <unavailable>` (that line is in the run log,
  `experiments/low-memory-build/reports/generated-lifecycle-temporary-profile.log`)
  — see
  `experiments/low-memory-build/reports/generated-lifecycle-temporary-profile.md`,
  §"Two benign in-unit capture defects" — so nothing from inside the unit could be
  compared against what was requested. Spending a real workload and then
  advertising a pass over an enveloped-but-unverified run is the wrong trade, so
  the layer now **refuses before the launch**.
- **`agent-guard`** ships only an *in-unit* payload (`run-inside.sh`). Its
  `systemd-run` argv exists nowhere as code — only as a comment line in
  `reports/agent-guard-20261101t1740Z-3999.log` — and that argv family already
  produced a disclosed `bwrap: setenv failed` launch.
- **`launcher-ready`** has a host-side script (`run-readiness.sh`), but it
  truncates fixed evidence paths (`reports/launcher-ready-recheck.log/.summary`).
  Reusing it would overwrite prior evidence and break the unique-output rule.

## Four payloads, one machine (and why not one runner)

`unit`, `analyzer`, `cleanup` and `evidence-cli` each ship a literal in-envelope
payload: `lib/unit-driver.sh`, `lib/unit-analyzer-tests.sh`,
`lib/unit-cleanup-tests.sh`, `lib/unit-evidence-cli.sh`.
They are deliberate siblings — the same fail-closed order, the same expectation
string, the same marker names; only the workload section differs. A shared runner
parameterised by a command path would be a generic command mode wearing a
different hat, and widening `unit-driver.sh`'s frozen list would change what its
receipts mean. The entry chooses the payload from its own constants; a caller
cannot.

`lib/unit-cleanup-tests.sh` is `lib/unit-analyzer-tests.sh` with exactly three
differences, and a reader can diff the two to see them: the three-file list, one
extra **source-existence gate** (a missing pinned file refuses; a two-file run is
never a pass), and `--experimental-transform-types` added to `NODE_OPTIONS` for
the legacy TypeScript fixture that the differential case imports.

### Why the transform flag rides in `NODE_OPTIONS`, not argv

Node decides for itself which options it accepts from `NODE_OPTIONS` and exits
with an error for the rest, so this is checked against Node's own allowlist for
the pinned runtime (v24.21.0, `doc/api/cli.md`), not assumed:

| option | where it must go | why |
| --- | --- | --- |
| `--max-old-space-size` | `NODE_OPTIONS` | allowed V8 option; keeps the heap cap in the environment the test children inherit |
| `--experimental-transform-types` | `NODE_OPTIONS` | **allowed** Node.js option (`node-options-node` list) — no argv fallback needed |
| `--test-concurrency=1` | **argv only** | not in either allowlist; `NODE_OPTIONS` would be rejected at startup |

That is why the workload argv stays `node --test --test-concurrency=1 <files…>`
while the capsule's environment carries
`NODE_OPTIONS=--max-old-space-size=384 --experimental-transform-types`. Transform
mode rather than strip mode is required because Node 24's strip mode rejects
parameter properties, which the vendored TypeScript sources use — the same reason
`experiments/legacy-gap-audit/README.md` records for its own `argv` form. Both
the heap probe and the workload expand the same `BWRAP` array, so the probe still
describes the workload's own environment.

`node --test` and both test files under `projects/dsh-plugin-kit/` are plain ESM
importing plain `.js`; the flag is inert for them and load-bearing only for the
differential case, whose `module.register` hook loads `.ts`. The workload's
working directory is the **repo root** (the list spans two trees), which is also
the analyzer layer's convention.

## Evidence CLI: one report, read-only

`run evidence-cli <report>` takes exactly one argument, and it is a **path**, not a
command:

- it must resolve (canonically, so `..` and symlinked directories are resolved
  first) beneath `experiments/acceptance/reports/`;
- it must be a regular file, not a symlink;
- it must be at most 1 MiB (`1048576` bytes, a literal in the entry);
- any other argv shape is `64` before anything is created.

The report is the CLI's *input document*. Nothing in it is read by the entry or by
the payload shell, nothing is sourced, `eval`'d or executed; the payload hands the
path to `node src/evidence-cli.js` and the CLI parses it. The path is validated
twice on purpose — once in the caller's shell (`resolve_report_arg`, before a lock
or an output directory exists) and again inside the unit (before any Node), because
the check that protects the host shell is not the check that protects the workload.

The report is hashed before and after the run and must be unchanged, the payload's
own `acc_report_bytes` must equal the caller's size, and both gates must report
`yes`. The CLI's stdout goes to `cli.stdout.json`; a pass requires it to be
non-empty. Its *contents* are not parsed here — the verdict is the CLI's exit
status plus the envelope, and §Verification gaps says so.

**Two channels, kept apart structurally.** The parent redirects this layer's stdout
to `cli.stdout.json` and its stderr to `unit.log`, so a marker echoed on the wrong
stream would either contaminate the document or hide the envelope from the parent.
`lib/unit-evidence-cli.sh` therefore preserves the caller's stdout as fd 3, points
its own fd 1 at stderr, and runs the CLI with `>&3`: every marker and every refusal
lands in `unit.log`, and the CLI's JSON is the only writer of stdout. That makes
`cli.stdout.json` a pure document — its first byte is recorded as evidence of that
— and it means a stray `echo` added later cannot corrupt the artifact. The two test
layers need no split because their parent merges both streams into one log and has
no separate stdout artifact.

## Coexistence: dispatched, not wrapped

`experiments/dsh-live-lab/coexistence/envelope.sh` owns a unit, a receipt, a
writable bind and the shared lock. The entry therefore hands over with `exec`
**before** it takes the lock or creates an output directory:

- taking `runs/.acceptance.lock` first and then letting the child take the same
  lock would make the child see "busy" for ever (`flock -n` on an held lock is an
  immediate failure, not a wait) — the double-lock deadlock;
- wrapping the child in a second unit would put one unit inside another, over one
  workload, with two `RuntimeMaxSec` timers — the nesting this entry exists to
  avoid. The child's recipe (1536M, gate 1700 MiB, `Type=exec`, 120s) is unchanged
  and lives in that file; this entry claims no unit, no receipt and no evidence for
  it, and its exit status passes through unchanged (`64/70/75/76`).

## Immutable envelope

Literals in `acceptance.sh`, above any environment read. `Type=exec` is not a
default but a refusal point: `Type=oneshot` silently ignores `RuntimeMaxSec`
(`systemd.service(5)`) — the defect the driver report had to correct — so it is
refused statically *and* every payload refuses any observed `Type` that is not
`exec`.

| layer | memory | CPU | swap | tasks | wall | heap cap | gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `unit` / `analyzer` / `cleanup` / `evidence-cli` | `768M` (805306368 B) | `CPUQuota=50%` → `cpu.max=50000 100000` | `0` | `32` | `120s` (120000000 µs) | 384 MiB | 1200 MiB |
| `coexistence` (in its own file) | `1536M` (1610612736 B) | none requested | `0` | `32` | `120s` (120000000 µs) | 1024 MiB | 1700 MiB |

These expected values are passed to a payload as one literal string (built from
the entry's own constants) so there is a single source of truth, and every payload
refuses any expectation string with an unknown, missing, duplicated or non-numeric
key.

The coexistence envelope requests **no** CPU quota. That is a real difference from
the 768M layers and it is reported as observed rather than papered over; adding a
quota there is a change to a file this entry does not own.

## Fail-closed contract (the point of this revision)

Each in-envelope payload does, in this order:

1. validate the expectation string;
2. (`cleanup` only) check that **all three** pinned files are regular files and not
   symlinks; a missing source is `refuse source_missing` with
   `acc_launch_blockers=missing_test_file:<path>`, still before any capture. The
   parent makes the same check in preflight and records `missing_sources`;
3. capture `/proc/self/cgroup` → `memory.max`, `memory.swap.max`, `pids.max`,
   `cpu.max`, and `systemctl show` → `Type`, `RuntimeMaxUSec`, `CPUQuotaPerSecUSec`,
   `MemoryMax`, `MemorySwapMax`, `TasksMax`;
4. **compare, and refuse on any difference** — the cgroup knobs (`memory.max`,
   `memory.swap.max`, `pids.max`, `cpu.max`) are the authoritative, byte-exact
   comparison, plus `Type` and the numeric deadline. The four `unit_*` show values
   are **recorded in the receipt, not compared**: systemd humanizes them
   (`CPUQuotaPerSecUSec=500ms`, `MemoryMax=805306368`) and a text comparison there
   would be a normalization exercise, not evidence — the cgroup knob is what the
   kernel actually enforces. Every mismatch, and every `<unreadable>`/`<unavailable>`
   token in a compared field, prints `acc_refused_before_workload=1` and exits
   nonzero **before any Node process exists**. A capture failure is a refusal, not a
   note for the parent to reconcile after a whole test run has already been spent;
4. (`evidence-cli` only) re-check the report path and its size, still before Node;
5. run the Node probes (version, effective heap limit) **inside the same
   bwrap / `env -i` / `NODE_OPTIONS=--max-old-space-size=384` profile** as the
   workload. There is no host-environment Node anywhere in a payload: a probe
   outside the capsule would describe a different process and prove nothing. A
   probe failure also refuses, still before the workload;
6. run exactly one workload — one `node --test` over the frozen files, or one
   `node src/evidence-cli.js <report>`;
7. post-run accounting (`memory.peak`, `pids.peak`, `memory.events.local`).

The parent re-checks the payload's markers independently (`verify_unit_markers`,
shared by all three layers) and only prints `pass` when `envelope_verified=yes`; a
refused payload is reported as `refused_before_workload:<problems>` rather than as
a bare `systemd_run_rc`.

Verdict order, first match wins (`70` for every failure below):

1. `refused_before_workload:<blockers>` — the payload stopped before any Node;
2. `systemd_run_rc=<rc>` — the unit itself did not complete cleanly;
3. `envelope_mismatch:<problems>` — any observed marker disagreeing with the
   expectation, including the exact deadline and the heap window;
4. `node_rc_unreported` / `node_rc=<rc>`;
5. `tests_digest_changed` (test layers) / `report_changed` (CLI layer);
6. `report_not_verified_in_unit` / `report_bytes_diverged` (CLI layer only);
7. `cli_stdout_empty` (CLI layer only);
8. `runtime_max_unverified` — unreachable by construction (the deadline is already
   in the mismatch list), kept so that removing it there cannot restore a pass;
9. `pass`.

### Deadline: exact, not "nonzero"

`RuntimeMaxUSec` was previously accepted for any nonzero value that was not
`infinity` — which also accepted `<unavailable>`. It is now normalized and
compared for exact equality with `120000000` µs. Accepted shapes, and nothing
else:

| form | source |
| --- | --- |
| `t 120000000` | `busctl get-property … RuntimeMaxUSec` (preferred, numeric) |
| `120000000` | already-microseconds digits |
| `2min` | the humanized form `systemctl show` prints |
| `120s`, `120sec`, `120000ms`, `120000000us` | documented span suffixes |

`infinity`, `0`, `<unavailable>`, `<unreadable>`, `1h`, `2minutes`, signed or
fractional values are all unparsed → `fail`, never "close enough".

### Heap probe: a window, not "some number"

The probe reports `v8.getHeapStatistics().heap_size_limit` from inside the capsule,
under `NODE_OPTIONS=--max-old-space-size=384`. This is a total heap limit, not the
old-space setting alone. A historical 1024 MiB run reported 1120 MiB total; that
does not establish a constant overhead for other settings or environments.
The accepted `[384 MiB, 768 MiB)` window is a coarse sanity check, not proof that
the exact old-space flag took effect. A default limit could also fall within it.
The explicit launch environment supplies the setting; the cgroup independently
bounds total subtree memory. Child heap limits are not individually measured.

`NODE_OPTIONS` explicitly carries the setting in the environment inherited by
Node test children. This does not imply that argv flags are never inherited;
that depends on the launcher's execArgv handling. The probe measures only its
own heap, not every child. The cgroup memory limit applies to the whole subtree.

## One envelope per workload

Each 768M layer opens exactly one unit; `coexistence` opens its own. No layer wraps
a launcher that opens its own unit, and this entry never holds the lock across a
dispatched child.

The reason is **ownership, not arithmetic**. Nesting does not by itself corrupt
the numbers: a child unit's own `memory.peak` is still that child's peak, and a
parent's peak is the well-defined high-water mark of its subtree. The real
problems are ambiguity and interference — with two units over one workload the
receipt cannot say which envelope the workload actually ran under, and two
`RuntimeMaxSec` timers race the same run. So: one unit owns one workload, and that
unit is the one whose limits the receipt describes.

## Evidence

Each invocation of a local layer creates a fresh directory
`runs/<utc>-<layer>-<pid>-<random>/` with `mkdir` (no `-p` on the leaf): an
existing path is a refusal, never a merge. `receipt.txt` is flat `key=value`,
explicitly provisional — the consumer adapter is a later deliverable, and no schema
is promised here. `runs/.acceptance.lock` with `flock -n` serialises invocations; a
busy lock is `75`, never a retry. `coexistence` writes into `reports/<run-id>/`
under the same lock, in its own format.

Keys that matter: `layer`, `evidence_class`, `mode`, `envelope_owner`,
`in_unit_payload`, `frozen_test_files`, `requested_limits`, `envelope_expected`,
`envelope_observed`, `envelope_verified`, `workload_started`, `workload_evidence`,
`workload_rc`, `systemd_run_rc`, `memory_peak`, `pids_peak`, `originals_match`,
`report_path`, `report_sha256_before/after`, `report_unchanged`,
`report_ok_in_unit`, `cli_stdout_bytes`, `verdict`, `reason`.
`workload_evidence=none` means static/refusal evidence and is never a workload
verdict.

Original bytes are hashed by the wrapper, outside the unit's namespace (the frozen
test files, or the report), before and after the run.

## Refusal codes

`64` refused/unknown suite, bad argument, or preflight · `70` fail · `75` lock
busy · `76` output dir · `78` unavailable

## Verification gaps (stated, not hidden)

- Nothing here has been executed. The suite table's "runnable" is a claim about
  code paths, never about observed passes.
- `cleanup` is **NOTRUN**: all three pinned files are on disk, yet no cleanup run
  has been performed and no `runs/` or `reports/` artifact covers it. What is
  claimed for it is source-level only — the payload is the analyzer machine plus a
  documented three-line delta, the entry adds one `case` arm and no launch site,
  and the missing-source refusal is by construction. It stays an unrun claim until
  someone runs it.
- The `NODE_OPTIONS` allowlist decision is documented against Node v24.21.0's
  `doc/api/cli.md` (§Why the transform flag rides in `NODE_OPTIONS`), not against
  a live `node --help` on this host: if the pinned runtime were ever changed, that
  table is the thing to re-check.
- The heap probe is a coarse window over one process, not proof of each child's
  limit (§Heap probe above).
- `evidence-cli`'s stdout is required to be non-empty and its first byte is
  recorded, but its JSON is not parsed or schema-checked here; the workload
  verdict is the CLI's exit status under a verified envelope.
- `coexistence` requests no CPU quota, and its case-level verdicts belong to
  `run.mjs`, not to this entry.
- `bwrap` availability is a preflight requirement, so a host without it refuses
  rather than runs.
- No layer verifies that the *kernel* honoured `memory.swap.max` under pressure; it
  verifies the knob's value, which is what the receipt claims.

## Review checklist (source-level only)

Read the source; these are the invariants a reviewer must confirm. Nothing below
has been executed for this revision.

- [ ] One executable `systemd-run` per unit layer, and no more:
      `grep -c 'systemd-run --wait' acceptance.sh` → **2** (one in `layer_tests`,
      which serves `unit`, `analyzer` and `cleanup` from that single site — adding
      `cleanup` added no launch site; one in
      `layer_evidence_cli`). The third unit in the tree is opened by
      `coexistence/envelope.sh`, which this entry dispatches to and never wraps.
      Each site passes only literals plus that layer's fixed payload.
- [ ] No generic command path: `grep -n 'eval \|sh -c\|bash -c' acceptance.sh`
      → the only hit is the header comment that says these do not exist.
      `evidence-cli`'s report argument is validated as a bounded path and passed as
      one positional argument; it is never executed.
- [ ] No environment-widened bound: every limit literal is assigned above any
      function body and never read from `env`/`$1..$N`.
- [ ] `Type=exec` enforced twice: statically (`UNIT_TYPE` check) and dynamically
      (every payload compares observed `Type`).
- [ ] Deadline compared exactly: `grep -n 'EXPECT_RUNTIME_USEC\|runtime_span_usec'
      acceptance.sh lib/*.sh` — one expected `120000000` per layer, and the only
      accept forms are those in the table above (no `-ne 0`, no `!= infinity`).
- [ ] Refusal strictly precedes the workload: in each payload read the order —
      `refuse` (exit 70) appears before both the `BWRAP=(` array use and any
      `"$NODE"` invocation, and every check that can call it sits before the
      `acc_workload_started=yes` line.
- [ ] No Node outside the capsule: `grep -n '"\$NODE"' acceptance.sh lib/*.sh`
      → every *invocation* is `"${BWRAP[@]}" "$NODE" …` in a payload; the entry
      only tests `-x "$NODE"` and derives the version from the path, and starts no
      Node at all.
- [ ] Probes share the workload's profile: each payload's probe and workload use
      the same `"${BWRAP[@]}"` array, hence the same `env -i`, `HOME`, `TMPDIR`
      and `NODE_OPTIONS` (heap cap 384).
- [ ] The document channel is pure: `grep -n 'exec 3>&1 1>&2' lib/unit-evidence-cli.sh`
      → one hit before any output, and the workload is the only `>&3` writer, so
      markers cannot reach `cli.stdout.json`.
- [ ] Report input bounded twice: `resolve_report_arg` in the entry (canonical
      containment under `reports/`, regular file, no symlink, ≤ 1 MiB) and §3b in
      `lib/unit-evidence-cli.sh` — and the two sizes are compared after the run.
- [ ] Dispatch precedes the lock: in `acceptance.sh` the `dispatch_coexistence`
      call appears **before** `flock -n 9`, and `exec` means no second process,
      receipt or unit.
- [ ] Parent double-checks: `grep -n 'envelope_verified\|is_uint\|refused'
      acceptance.sh` → `pass` is unreachable while `envelope_verified != yes`,
      and `node_rc` must be numeric.
- [ ] Node version is proven twice: statically, the fixed `$NODE` path's version
      directory must equal `EXPECT_NODE_VERSION` (no Node is started to learn it),
      and dynamically from `process.version` — which is the v-prefixed form;
      `process.versions.node` drops the `v` and would never match.
- [ ] Helpers that document an exit status actually return it: `digest_files`
      tests every path in the calling shell, before the manifest pipeline.
- [ ] No evidence writes outside `$OUT`: the only redirections to a path are
      `>"$OUT/…"` and `>>"$RECEIPT"`; every other `>` is `2>&1` or `>/dev/null`,
      and the payloads write only to stdout/stderr. The two non-evidence writes are
      named: `mkdir "$OUT"` and the `flock` file `runs/.acceptance.lock` (never
      read as evidence, never truncated).
- [ ] Comments match the code: no comment asserts a mechanism the code does not
      have.
- [ ] No production-home write: `grep -rn '/root/\.dsh' --include='*.sh' .`
      → no hit (this checklist line is the only place the string appears, and the
      `--include` keeps it from self-matching).
- [ ] Unique output: leaf `mkdir` without `-p`; `flock -n`; no `rm`, no `mv`, no
      `cp`, no `--force`, no `git`, no install in any file here.
- [ ] No retry: no `for`/`while`/`until` loop wraps a launch. Every loop is
      bounded and non-launching: the frozen test list, the seven expectation keys,
      the character loops that build the unit object path, and the read loops in
      `digest_files`/`digest_tree`.

## Files

- `acceptance.sh` — entry, allowlist, literals, receipts, dispatch, report gate.
- `lib/unit-driver.sh` — in-envelope payload of `unit` (never a host entry).
- `lib/unit-analyzer-tests.sh` — in-envelope payload of `analyzer`.
- `lib/unit-cleanup-tests.sh` — in-envelope payload of `cleanup`; the analyzer
  machine over three literal files plus a source-existence gate and
  `--experimental-transform-types` in `NODE_OPTIONS`.
- `lib/unit-evidence-cli.sh` — in-envelope payload of `evidence-cli`.
- `lib/common.sh` — read-only hashing, probing, literal/time-span parsing, receipts.

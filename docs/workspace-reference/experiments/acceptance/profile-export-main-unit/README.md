# profile-export-main-unit

One isolated unit that produces three facts about the **frozen real driver slice**:

1. `/bin/bash -n` on `experiments/acceptance/profile-export-real/run.sh` — parse only.
2. `/bin/bash -n` on `experiments/acceptance/profile-export-real/payload.sh` — parse only.
3. ONE `node --test` run of `experiments/acceptance/profile-export-real/tests/main.test.mjs`.

All three happen **inside the same systemd unit**, after the same envelope verification and the same
single capacity sample, so the syntax rcs and the test counts belong to one measured environment rather
than to different rounds. A non-zero rc from **step 1** stops the unit immediately: step 2 is recorded
as `acc_syntax_rc_2=not-attempted`, Node is never started, and the test counts stay `unknown` (never
`0`). Continuing to step 2 anyway would emit a second rc that looks independent while describing a
different situation — two broken files instead of the one that actually failed.

One precision, because it is easy to overstate: `bash -n` does **not** execute the two target scripts —
no profile is prepared, no CLI runs, nothing in them takes effect. But the parse process itself really
runs, its redirections really happen, and `bwrap` really sets up a sandbox for it. This slice therefore
does not claim "nothing executes and nothing is written"; it claims the *targets* are not executed.

This batch does **not** measure an export. It never calls `profile-export-real/run.sh`, never calls its
`payload.sh`, never starts the official CLI and never creates a profile home. `main.test.mjs` only
imports `main.mjs` and drives `runScenario` with injected dependencies. Whether an export works on this
host is a different question, and a green result here does not answer it.

## Invocation

```bash
bash experiments/acceptance/profile-export-main-unit/run.sh
```

No arguments (a non-zero `$#` is refused with `70`). One batch, one unit, no automatic retry, no
internal timeout loop.

## Fixed envelope (per unit)

| property | value |
|---|---|
| `Type` | `exec` |
| `MemoryMax` | `384M` (cgroup `memory.max=402653184`, whole process tree in aggregate) |
| `MemorySwapMax` | `0` |
| `TasksMax` | `32` (`pids.max=32`) |
| `CPUQuota` | `50%` (`cpu.max='50000 100000'`) |
| `RuntimeMaxSec` | `120` (resolved `120000000` µs; a `2min` rendering is parsed strictly) |
| node heap | `--max-old-space-size=192` — one V8 old space, not a tree-wide limit and not RSS |
| capacity gate | one `MemAvailable >= 819200` KiB sample, taken once, before anything runs |
| lock | `experiments/acceptance/runs/.acceptance.lock`, held for the whole batch |
| sandbox | bwrap read-only root, private pid/net/ipc/uts, tmpfs `/tmp` and `/home`, `env -i` |
| writable | only this run's `out/` is bound read-write; everything else is read-only |

The envelope is verified from the **actual cgroup files** (`memory.max`, `memory.swap.max`,
`pids.max`, `cpu.max`) plus systemd properties (`Type`, runtime). A missing, unreadable or mismatched
value is a refusal before anything starts, and `acc_capture_ok=yes` is printed only after all six
comparisons pass.

## Selected inputs (eleven files, hashed before and after)

| # | file | why it is here |
|---|---|---|
| 1 | `profile-export-main-unit/run.sh` | this runner (control flow and exit codes) |
| 2 | `profile-export-main-unit/payload.sh` | this payload (envelope, gate, syntax step, TAP parsing) |
| 3 | `profile-export-real/main.mjs` | the subject under test |
| 4 | `profile-export-real/tests/main.test.mjs` | the test that is executed |
| 5 | `profile-export-real/run.sh` | syntax check 1 (frozen real entry point) |
| 6 | `profile-export-real/payload.sh` | syntax check 2 (frozen real entry point) |
| 7 | `profile-export-fixture/run-export.mjs` | imported by `main.mjs` and by the test |
| 8 | `profile-export-fixture/evaluate-export.mjs` | imported by both |
| 9 | `profile-export-fixture/observation.mjs` | reached through `capture.mjs` / `run-export.mjs` |
| 10 | `profile-export-fixture/capture.mjs` | reached through `run-export.mjs` |
| 11 | `profile-export-fixture/prepare.mjs` | reached through `run-export.mjs` |

**Eleven selected is not a closure.** The fixture profiles, the bundle manifests, `export-templates/`,
the built CLI and the rest of the fixture package are outside the list. An unchanged list means these
eleven files did not change during the run — it says nothing about anything else on disk.

A missing file is a refusal (`70`) before any launch, not an empty run.

## Batch control

- one shared lock; a second batch waits and then fails with `75` if it cannot take it within 900 s;
- one batch snapshot of the eleven hashes, then a per-launch **pre-launch** comparison (a mismatch
  prevents the launch entirely) and an **after** comparison (covering the window the unit ran in);
- active-unit query is fail-closed: an unreadable unit table is `unit_table_unreadable` (`70`), never
  "nothing is running";
- every pre-launch artefact (`argv.txt`, `command.txt`, `hashes-before.txt`, `unit.log`) is written and
  checked before `systemd-run`; a write failure is `73` and nothing launches;
- terminal state is judged per read: `LoadState ∈ {not-found, loaded, merged}`,
  `ActiveState ∈ {inactive, failed}`, `MainPID=0`, `rc 0`. Anything else is unconfirmed (`70`);
- payload fields are read with a **unique-occurrence** read, not a first-match read: a duplicated key
  yields `<ambiguous-or-missing:2>` and a missing one `<ambiguous-or-missing:0>`, neither of which is
  numeric, so neither can enter the green conjunction;
- `acc_refusal` is read as three states, not two: **no such line at all** = no refusal; one non-empty
  value = refused; a single empty line, a duplicated key or any sentinel = malformed, which is not green
  and is not reported as "no refusal". An empty `acc_refusal=` is a line that exists and says nothing,
  which is a different fact from a line that was never written;
- `acc_node_started` is decided from the TAP stream, not from having reached the Node line: a sandbox
  that fails to set itself up returns without exec'ing the runner, so an unmarked stream is
  `not-observed` (never `no`, never a hopeful `yes`). `acc_sandbox_rc` is recorded independently, and
  `acc_node_rc` is attributed to Node only when a complete six-field summary exists;
- the line this runner prints for its caller is checked as well: a failed final `printf` exits `73`
  rather than silently reporting `0` to a closed pipe or an unwritable stdout.

**Evidence boundary of `73`.** A `73` here says only that this unit *reported* a write failure: either
this runner's own evidence writes (`evidence_write_failures`) or an exit code `73` from the payload
(`payload_write_failure`). It does not identify which path failed, and it does not prove that the
payload's `73` came from a specific write — the payload also exits `73` when its sandbox returns `0`
with an unusable summary, which is an evidence problem rather than a failed write. The two counters are
kept apart so the causes remain distinguishable; the exact failing path is not claimed.

## Exit codes

| code | meaning |
|---|---|
| `0` | green: both syntax rcs `0`, complete six-field TAP summary, `tests == pass > 0`, zero `fail`/`skipped`/`cancelled`/`todo`, `node_rc=0` (attributable only because the summary is complete), envelope and gate verified, hashes identical, terminal confirmed, no write failure by this runner and none reported by the payload |
| `11` | the unit ran and is not green — a syntax check failed (Node then not started), tests failed, or the summary was incomplete |
| `70` | `run.sh`-level refusal before launch, or a terminal state that could not be confirmed |
| `73` | a write failure — either this runner's own evidence (`evidence_write_failures`) or the payload's (`payload_write_failure`); highest priority, and the two are counted separately |
| `75` | the shared lock could not be taken |
| `76` | the batch directory already existed |
| `77` | a hash manifest could not be read or compared |
| `78` | the selected inputs changed — before the launch, or during it |

Inside a launched unit, a payload-level refusal (gate below the floor, envelope mismatch, missing
target) ends the batch with `11`; the unit's own `systemd_run.rc` and `status.txt` keep the raw `70`.
A syntax failure exits `11` rather than `70`: the envelope and the gate both passed, so it is not a
preflight refusal — it is a unit that ran one or two of its three steps.

When the payload itself exits `73` — its own `say()` could not write — this runner does **not** fold it
into a generic launch failure and does **not** pretend its own writes failed. The batch propagates `73`,
`status.txt` records `payload_write_failure=yes`, and `summary.txt` carries `payload_write_failure=<n>`
next to `evidence_write_failures=<n|none>`, so the two causes stay distinguishable.

## Artifacts

Per batch: `summary.txt` (primary), `snapshot.txt`, `argv.txt`, `status.txt`/`verdict-override.txt`
only for a `run.sh`-level refusal or a withdrawn green. Per unit under `1-main/`: `argv.txt`,
`command.txt`, `hashes-before.txt`, `hashes-after.txt`, `hash-diff-before.txt`, `hash-diff-after.txt`,
`unit.log`, `unit.log`-derived `status.txt`, `systemd-run.rc`, `terminal-query.txt`, `journal.txt`, and
`out/` containing `node-tap.log`, `node-stderr.log`, `syntax-1.err`, `syntax-2.err`.

## What this does and does not establish

**Does:** that the two frozen real shell entry points parse under this bash; that `main.test.mjs`
passes or fails as reported, in this envelope, with these eleven files unchanged.

**Does not:** that the real driver works end to end; that an export succeeds on this host; that the
tests' injected mocks resemble the real ports; that `main.mjs` is correct beyond what its unit tests
assert; that the eleven files are the whole dependency graph; that the built CLI is the pinned source.

Capacity note: a zero `memory.events` count for `oom`/`oom_kill`/`max` means those three counters were
zero. It is not a claim that no limit was approached — `pids.max` and the runtime ceiling have no such
counter read here.

## Records and disclosure

- Status: **NOT RUN**. Nothing here has been executed by the author of this slice.
- No `bash -n` was run by me on this runner or payload: the syntax checks happen *inside* the unit,
  which is the point of the slice, so an outside check would be a different (weaker) fact.
- One constraint violation, disclosed rather than hidden: while sizing the files to adapt, I ran
  `wc -l` on six paths before switching to file tools only. It read line counts and nothing else — no
  execution, no test, no CLI.
- Earlier stage records are linked, not restated:
  [`2026-11-07-profile-export-real.md`](../../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-real.md),
  [`…-orchestration-unit-split-recheck.md`](../../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-orchestration-unit-split-recheck.md).

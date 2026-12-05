# admission-history-conversion acceptance batch — REFUSED at preflight (workload NOT RUN)

STATUS: **REFUSED at preflight; workload NOT RUN.** One authorised launch was attempted
on 2026-11-04 (Asia/Shanghai; `20261103T190142Z` UTC) and the launcher exited `70` at its
first competing-work read: `systemctl list-units` could not reach the system scope bus
from this execution context. No unit was created, `payload.sh` never started, and
`node --test` never ran — so there is no TAP output, no envelope readback, no gate
sample and no input hash from this attempt.

Raw evidence retained in
`runs/20261103T190142Z-admission-history-conversion/preflight.txt`; the full record is
`projects/dsh-agent-test-driver/docs/testing/2026-11-04-admission-history-conversion.md`.

What this refusal does **not** mean: that the host lacks systemd, that the condition is
permanent, that the converter is broken, or that the batch is unrunnable. It means this
execution context could not read the unit table at that moment — which is precisely the
condition the launcher refuses on rather than guessing.

This status line is the only place the state of *this* batch is recorded. Updating it
without a run directory, or adding a run directory without updating it, is an
inconsistency, not a pass.

Earlier batches' results do not carry over: the admission-evidence batch (101 tests,
95/101, retained failure history) is a **different** suite over **different** modules.
Nothing here inherits its outcome, and its `runs/` roots are not reused.

## What this batch is for

One serial `node --test --test-concurrency=1` invocation over **one** literal test
file — `experiments/admission-history-conversion/converter.test.mjs` — inside one
transient systemd unit (`Type=exec`), under the proven admission/acceptance envelope.
One launch, one workload, no retry, no automatic fix.

**Business expectation, not a test defect:** the first batch of the history-conversion
module is *expected* to refuse incomplete real records. A refusal path exercised
against the real historical records is the designed behaviour of this slice, and the
test asserting it is a pass when the refusal is explicit and reasoned. A run that
reports such refusals is therefore not automatically a failure — and, symmetrically,
a run that reports "all records converted" for the same incomplete real inputs is a
suspicious result to be reviewed, not a better one.

Deliberately **not** in scope: re-running the existing 101-test admission-evidence
lane, booting a Loader or host runtime, building, installing, or producing any
converted artifact on disk.

## Current state: one refused attempt

The batch directory is no longer untouched — it holds exactly one attempt:

- `runs/20261103T190142Z-admission-history-conversion/preflight.txt` (12 lines) is the
  only artifact. `argv.txt`, `hashes-before.txt`, `unit.log`, `journal.txt`,
  `systemd-run.rc`, `hashes-after.txt`, `hashes-diff.txt` and `batch.rc` are absent,
  because the launcher refuses at preflight before writing any of them.
- `unit_scan_rc=1` with `Failed to connect to system scope bus via local transport: No
  data available`: this execution context could not read the unit table.
- `proc_scan_rc=1` with empty output: `pgrep` found no competing `node --test` / `tsc` /
  `pnpm build` / `npm run build` process — the normal "no match" result, not an error.
- No unit, no bwrap sandbox, no `node`, no TAP, no memory sample. The refusal is the
  outcome; it was not retried.

## Files

| File | Role |
| --- | --- |
| `payload.sh` | IN-UNIT main process: literal target existence → in-unit input hashes → envelope readback → single MemAvailable gate → one bwrap'd `node --test`. Fail-closed (exit 70) before the workload. No import scanning. |
| `run.sh` | Host-side launcher: preflight, competing-work read (fail-closed on a broken scan), `runs/` parent + unique leaf run dir, hashes before/after, one `systemd-run --wait --pipe --collect`, journal, `batch.rc`. Never runs node itself. |
| `runs/<UTC>-admission-history-conversion/` | Created only by an actual run (argv, preflight, hashes, unit.log, journal, rc, batch.rc). Never merged into, never overwritten. |

The module under test is authored elsewhere
(`experiments/admission-history-conversion/{converter.mjs,converter.test.mjs,README.md}`
plus its design document). This directory does **not** edit, review-approve or
duplicate it; it only observes it. Those files are read-only inputs here.

## The one literal target

```
/root/dsh-ecosystem-spec/experiments/admission-history-conversion/converter.test.mjs
```

No glob and no discovery: the set cannot grow or shrink between runs. The workload is
**one file**, not a directory: a run that silently expands into the neighbouring
suites is not this batch.

## Hashed inputs (before == after)

| Input | Why it is hashed |
| --- | --- |
| `experiments/admission-history-conversion/converter.mjs` | the module under test |
| `experiments/admission-history-conversion/converter.test.mjs` | the only target |
| `projects/dsh-compat-spec/src/admission-evidence.js` | canonical validator (library 1) |
| `projects/dsh-agent-test-driver/src/admission-evidence.js` | projector (library 2) |
| `projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js` | diagnostics (library 3) |
| `projects/dsh-plugin-kit/docs/testing/runs/20261102T150305Z-admission-loader/41-arm.json` | historical record consumed as input |
| `projects/dsh-plugin-kit/docs/testing/runs/20261102T150305Z-admission-loader/42-run.json` | historical record consumed as input |
| `run.sh`, `payload.sh` | the envelope itself |

"Three libraries" is an **explicit list**, not an inferred one. Nothing here discovers
files, globs a directory or parses the converter's imports: a shell regex over import
lines is not dependency verification, and this batch does not claim to prove the
converter's dependency graph. What it does claim, **when a run completes**, is that the
nine inputs above were hashed before and after that run and were unchanged; the refused
attempt produced no such pair. Confirming that these are
the modules the converter actually consumes is a **reviewer step on the frozen
sources** — reading the static imports — and its outcome belongs in the record. If the
authored module legitimately consumes a different set, a reviewer amends this literal
list and the batch is re-frozen; the runner never widens what it hashes by discovery.

The historical records are inputs, not evidence of this batch: the design hashes them
before and after the run so that a drift shows up, and this batch makes no claim about the
Loader run that produced them. **On the one attempt made so far the preflight refused, so
no before/after pair exists at all** — see "Current state" above. The intended
before-equals-after property is a property of a completed run, not of this attempt.

## Envelope (same proven shape, new unit)

- `Type=exec`, `MemoryMax=768M`, `MemorySwapMax=0`, `TasksMax=32`,
  `CPUQuota=50%`, `RuntimeMaxSec=120`.
- In-unit readback of `memory.max=805306368`, `swap.max=0`, `pids.max=32`,
  `cpu.max="50000 100000"`, unit `Type=exec`, `RuntimeMaxUSec` → `120000000` µs
  before any workload; any mismatch (including `<unreadable>`/`<unavailable>`) is a
  refusal, not a note for the parent to reconcile afterwards.
- One `MemAvailable >= 1200 MiB` sample (1228800 kB), no polling, no retry, no
  limit change on a miss.
- Sandbox: `bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp
  --unshare-pid --unshare-net --unshare-ipc --unshare-uts --die-with-parent`,
  `env -i` with `PATH`, `HOME=/tmp`, `TMPDIR=/tmp`,
  `NODE_OPTIONS=--max-old-space-size=384`.
- **Writability:** the root is read-only. The only writable location is the
  throwaway `/tmp` tmpfs; the payload prints `acc_sandbox_writable=roots:none,tmp:/tmp(tmpfs)`
  so a receipt states this instead of implying a writable output directory. The
  single target writes no artifact, so no output directory is bound. If a later
  revision needs one, it is added as **one explicit `--bind` of that directory** —
  the read-only root is never relaxed to make writing possible.
- Host `WorkingDirectory` = this batch directory.

## Pre-run condition: competing work (the executor's job, not this file's)

`run.sh` makes two read-only reads — the unit table and the process table — and
records the commands, exit codes and raw output in `preflight.txt`:

1. active/activating `admission-history-conversion-*` and `admission-evidence-batch-*`
   units;
2. running `node --test` / `tsc` / `pnpm build` / `npm run build` processes, via one
   `pgrep -af` read.

A hit is a refusal (`70`). **A scan that did not work is also a refusal** — the
process scan distinguishes `rc=1` (the normal "no match") from any other non-zero code
(a broken scan), and a failed `systemctl` read refuses too. "I could not see what is
running" is never recorded as "nothing is running".

There is deliberately **no `ps | grep` fallback**: without `pipefail` a pipeline
reports its last command's status, so a failed `ps` would surface as `rc=1` and be
indistinguishable from "no match". `pgrep` is therefore required, and its absence is a
preflight refusal rather than a degraded scan.

The script never stops, kills, floats or waits on anything, and it does not poll: one
read of each table, no retry. On 2026-11-04 the unit-table read failed from this
execution context and the run was refused on exactly this rule; the empty-read
confirmation for a future launch still belongs to that launch's executor.

## Output root and batch verdict

- `runs/` itself is created with `mkdir -p` (parent level only); the **leaf** run
  directory is created with a bare `mkdir`, so an existing path is refused (`76`), a
  spent root is never reused, and a failed run is kept.
- The workload's exit code is **not** the batch verdict by itself. Every input is
  re-hashed after the unit exits; a hash that cannot be computed, or a before/after
  difference, forces a non-zero batch exit (`70`) even when `node` exited 0. The
  verdict is written to `batch.rc` and printed as `batch_rc=` next to
  `systemd_run_rc=` and `hashes=`.

## Gate to run

The gate that was expected to hold has now been exercised once and it refused: the
launch happened, the unit table could not be read from this execution context, and the
launcher exited `70` without creating a unit. That refusal is the batch's current state,
not a scheduling detail.

A further attempt requires a Lead decision and an execution context where
`systemctl list-units` can reach the system bus. It is not opened by editing the runner,
and no value in the record may be pre-filled from expectation: the record
(`projects/dsh-agent-test-driver/docs/testing/2026-11-04-admission-history-conversion.md`)
marks every unobserved field **NOT OBSERVED** and deliberately carries **no** TAP figure,
no gate sample, no envelope readback and no input hash.


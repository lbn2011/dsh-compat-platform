# combined-report unit slice

One transient systemd unit runs **one** serial `node --test` invocation over **three
literal** test files. Nothing here boots a Loader, a host, a plugin runtime or a browser,
and nothing here is realLoader evidence.

**Status: REVIEWED, NOT EXECUTED.** No `bash -n`, no `node`, no launch, no install, no
build has been performed. Review is not execution: what follows describes how the scripts
are written, not what has been observed. The slice is not authorised to run; it needs an
explicit GO after the Lead's review.

## Targets, literal

| # | path |
|---|---|
| 1 | `projects/dsh-compat-platform/packages/analyzer/tests/combined-report.test.js` |
| 2 | `projects/dsh-compat-platform/packages/analyzer/tests/combined-cli.test.mjs` |
| 3 | `experiments/combined-report-integration.test.mjs` |

No glob, no discovery, no directory walk: a test added beside these is not picked up.
Target 3 is now present (469 lines, authored and frozen by another author). Its header
states that it exercises `buildCombinedReport` and the CLI against the **real** validators
(`validateDeclaration`, `validateAdmissionEvidence`) and the real runtime lane, with
**synthetic** documents throughout: passing would say the three adapters agree with the
draft contracts, never that a host behaved that way. The launcher still refuses to start
while any target is absent, and this slice claims nothing about target 3's imports beyond
what that header says.

## The workload

```
systemd-run ... /bin/bash payload.sh <unit> <out>
  -> bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp --bind OUT OUT
          --unshare-pid --unshare-net --unshare-ipc --unshare-uts --die-with-parent
     env -i PATH HOME TMPDIR
        /www/server/nodejs/v24.21.0/bin/node --max-old-space-size=384 \
            --test --test-reporter=tap --test-concurrency=1 <three literal files>
```

The reporter is **pinned** to `tap`, not inherited: the run parses the summary, and a
default reporter whose shape changed would turn "no summary" into "unknown counts" — the
one reading that must never be produced. The heap cap is an **argument**, not
`NODE_OPTIONS`: this slice sets no `NODE_OPTIONS` at all, so the recorded command line is
the executed one. Exactly one node invocation, whatever the exit code.

## Envelope

| property | value |
|---|---|
| `Type` | `exec` |
| `MemoryMax` | `768M` (`805306368`) |
| `MemorySwapMax` | `0` |
| `TasksMax` | `32` |
| `CPUQuota` | `50%` (`50000 100000`) |
| `RuntimeMaxSec` | `120` |
| heap | `--max-old-space-size=384` |
| gate | one `MemAvailable >= 1200 MiB` sample, no polling |
| lock | `experiments/acceptance/runs/.acceptance.lock`, shared with the other slices |

The payload reads the envelope back from the kernel **and** from systemd and refuses to
start the workload (exit 70) if any field disagrees. Every capacity sample is read once; a
miss is a refusal, never a wait and never a retry.

## Writes

The repository is read-only inside the sandbox. The only persistent writable path is the
run's own `runs/<run-id>/out/`, bound back explicitly. Everything else writable is a
throwaway `/tmp` tmpfs. Tests that need scratch space use `os.tmpdir()` and clean up after
themselves.

## Outputs, per run

`argv.txt`, `out/`, `hashes-before.txt`, `unit.log`, `systemd-run.rc`, `journal.txt`,
`terminal-query.txt`, `hashes-after.txt`, `status.txt`, plus `out/node-tap.log` holding the
workload's own captured output.

## Exit codes, in priority order

| code | meaning |
|---|---|
| `73` | **evidence write failure** — a required record could not be written |
| `70` | preflight refusal, including "the unit's terminal state could not be confirmed" |
| `77` | the hash comparison could not be read |
| `78` | inputs drifted during the run |
| unit's own | inputs unchanged, state confirmed, every write landed |
| `75` | the shared acceptance lock is held — a refusal, not a wait |
| `76` | run-directory collision |

`73` outranks everything, because a run whose own records failed to land is
indistinguishable from a clean result to every later reader. `77` and `78` stay distinct:
an unreadable comparison must not be presented as either a clean run or as drift.

## Why the write discipline is this heavy

Three specific ways a quieter script would have lied:

1. **`journalctl ... || true`.** A journal that cannot be read would look like a journal
   with nothing in it. It is required evidence now, and its failure is `73`.
2. **Unchecked `printf` in the hash loop.** If one hash line failed to print and the next
   succeeded, the file would look complete while being short. Every line is checked.
3. **Pre-opening `unit.log`.** Opening the path before the launch proves it was openable
   then; it does not prove later bytes land on a filesystem that fills up. So the payload
   checks its own writes and exits `73` on a failed one, and the launcher also treats a
   missing or empty log as a write failure.

## Terminal query, and why it is written this way

After the unit exits, the launcher asks systemd about **this unit by name**, once:

- **query fails** → `terminal_state=query-failed`, nothing stopped, and the run is **not**
  a success (70). "I could not ask" is not "the machine is at rest".
- **missing fields, unknown load state, unknown active state** → recorded, nothing
  stopped, not a success.
- **`not-found`** → requires a readable `MainPID` equal to `0`. Missing PID is recorded as
  missing and is never rewritten to `0`; a not-found unit with a nonzero PID is a
  contradiction recorded rather than repaired.
- **`loaded`/`merged` + `failed`** → settled only when `MainPID=0` (a unit with no process
  can hold no residue). Nothing is cleaned up: no `reset-failed`, no stop, and the
  workload's own exit code is untouched. A failed unit with a live PID is not settled.
- **`loaded`/`merged` + a known live state** (`active`, `activating`, `reloading`,
  `deactivating`) → `systemctl stop`, then **two** independent re-reads. Each read must
  satisfy the same settled predicate *on its own* — `MainPID=0` and `inactive`/`failed`
  with `LoadState` `not-found`, `loaded` or `merged` — and both read rc, all raw fields and
  each read's verdict are recorded. One read passing and one failing is a race, recorded as
  unconfirmed; the two are never averaged into a success. The stop's own rc must also be 0.
- anything else → left alone. No `reset-failed`, no stop of a unit that is already gone.

A leftover unit from an **earlier** acceptance run is not ignored either: the preflight
lists `combined-report-unit-*`, `admission-*`, `p0-*` and `acc-*` together and refuses if
any is active, because the shared lock alone does not show the machine is at rest. Those
four families are read from the existing runners (`admission-evidence-batch`,
`admission-loader-*`, `admission-history-conversion`, `admission-optional-unit`,
`p0-entry-unit`, and `acceptance.sh`'s `acc-unit-`, `acc-ana-`, `acc-clean-`, `acc-evc-`,
`acc-an5-`), not invented here.

## Sandbox code is not node code

`"${BWRAP[@]}" node ...` returns the sandbox's status, which equals node's only when node
actually started. Three separate facts are recorded, and they are deliberately not merged:

| field | what it means | what it does **not** mean |
|---|---|---|
| `acc_sandbox_rc` | the bwrap wrapper's own exit status | that node ran, or that node passed |
| `acc_node_started` | the capture contains node's test-runner markers | that the run completed, or that a summary exists |
| `acc_node_report_complete` | exactly one numeric `# tests`, `# pass`, `# fail`, `# skipped`, `# cancelled` line each, and the parts sum to the total | what the tests asserted |
| `acc_node_rc` | the sandbox code when output was observed | anything at all when it reads `not_observed` |

**Exit rule, and why the two branches differ.** A nonzero sandbox code is the workload's
failure and is preserved verbatim — an incomplete summary is recorded beside it but never
replaces it, because turning a real failure into `73` would hide the failure behind a
bookkeeping complaint. A **zero** sandbox code with no complete summary is refused with
`73`: zero-with-no-counts is precisely what a later reader would take as "no failures".
A missing report never reads as `0 pass`.

Post-run counters (`memory.swap.peak`, `cpu.stat`, `memory.events`) read `<unavailable>`
when absent rather than `0`.

## Selected hashes — a witness, not a closure

The hash pair covers the three targets, twelve selected inputs, and this launcher plus
`payload.sh`. The inputs are the two new modules (`combined-report.js`, `combined-cli.js`),
the five modules they really import (`analyze.js`, `admission-diagnostics.js`,
`evidence-diagnostics.js`, `runtime-evidence.js`, `evidence-cli.js`),
`combined-report.d.ts`, the analyzer `package.json`, and three **spec-side** files:
`projects/dsh-compat-spec/src/index.js` (which implements `validateDeclaration`),
`projects/dsh-compat-spec/src/admission-evidence.js`, and
`projects/dsh-compat-spec/spec/admission-evidence.md`.

Whether the targets import those last three is **not asserted**: target 1 supplies its own
fake §6.6 validator on purpose, and target 3's imports are unknown. They are enumerated so
a protocol change is visible beside a green count. Listed is not the same as imported.

Because of that deliberate over-inclusion, and because target 3 is unread, **two equal
manifests prove only that these files matched at two sampled moments**. They say nothing
about unlisted inputs, provenance, or why an outcome moved, and they support no
complete-coverage claim. HEAD is not used as a version for these sources: `experiments/`
is untracked.

## What this slice will not claim

Not realLoader evidence. Not Loader acceptance. Not a certification. Not a dependency
closure. Not global host health. Not that a green count means the three targets cover the
combined-report behaviour — the count is whatever node reports, and the real number is
unknown until a run.

## Gate to run

1. Lead review of `run.sh` and `payload.sh`.
2. Target 3 present on disk (another author owns it) — otherwise preflight refuses.
3. An explicit single-attempt GO, quoted in the run record.
4. Afterwards: record the measured counts, exits, caps readback, hash pair and terminal
   query — or, on failure, diagnose read-only without repair.

# combined-report unit slice, split: one target per unit, three launches per batch

**Status: WRITTEN, NOT EXECUTED.** No `bash -n`, no `node`, no launch. Nothing in this
directory has been observed doing anything. Review is not execution.

## Why split

`experiments/acceptance/combined-report-unit/` measures all three literal test files in one
`node --test` invocation under one 768M cgroup and one 384 MiB heap cap. It ran once and
failed 8 of 83 assertions
([record](../../../projects/dsh-compat-platform/docs/testing/2026-11-06-combined-report-unit-recheck-3.md)).

Two consequences motivated this slice:

1. Three files under one verdict meant the *summary* gave one number. Individual failing
   items did appear in the TAP body, so "nothing was attributable" would be false — but
   attribution required reading the body, and the cause of a failure (an assertion, a
   capacity problem, a refused module load) was not distinguishable from outside the process.
2. The 768M budget rested on a single sample: one recorded peak of 69328896 B for that exact
   shape. One sample cannot show where a floor belongs, and it says nothing about whether a
   smaller cap would fit — only that this envelope once used 69 MB.

So each target now gets its own unit, cgroup and heap cap, and the batch reports three facts
instead of one.

**The old launcher is not edited and is not the "parallel" one.** It already passed
`--test-concurrency=1`, i.e. it serialised the files inside one process pool. The difference
here is process isolation and an independent budget per target, not parallelism.

## Invocation

```bash
bash experiments/acceptance/combined-report-unit-split/run.sh
```

No arguments — and that is enforced, not assumed: a nonzero `$#` refuses with `70` before
the lock is taken. Order is fixed: `report`, `cli`, `integration`. A caller cannot name a
path, a subset, a reordering, or a set of existing run directories to aggregate — the
summary is produced by this launcher or not at all.

## Candidate budget — explicitly unproven

| knob | value | status |
|---|---|---|
| `MemoryMax` | `384M` | candidate |
| `MemorySwapMax` | `0` | same as the combined slice |
| `TasksMax` | `32` | same |
| `CPUQuota` | `50%` | same |
| `RuntimeMaxSec` | `120` | same |
| node `--max-old-space-size` | `192` | candidate |
| gate `MemAvailable` | `819200 KiB` | lowered floor, policy choice |

Neither the 384M cap nor the 192 MiB heap is derived from a measurement. The 69 MB peak on
record belongs to a different envelope (768M cap, 384 heap, three files at once) and cannot
prove this one fits. Every launch records `memory.peak`, `memory.events` (`oom`, `oom_kill`,
`max`), `cpu.stat` and the raw exit codes; **none of them is interpreted as a cause.** Exit
134 or 137 is recorded as a number, not as "out of memory", because a heap abort and an
assertion failure are not distinguishable from outside.

The floor moved from 1228800 KiB to 819200 KiB. That is a weakening, and it means results
here are **not comparable** with the earlier refusals. Every run echoes
`acc_gate_required_kib` so the floor in force is never ambiguous.

## Envelope is verified inside the payload

The launcher passes the caps; the payload then **re-reads them from the unit** and compares
rather than echoing them: `memory.max` `402653184`, `memory.swap.max` `0`, `pids.max` `32`,
`cpu.max` `50000 100000`, `Type=exec`, `MemoryMax`/`MemorySwapMax`/`TasksMax`, and the
resolved runtime `120000000` µs. A missing property, a failed read, or any mismatch refuses
before the workload starts (`envelope_mismatch`), and `acc_capture_ok=yes` is never printed
for an inspection that did not pass. An unreadable value is recorded as
`<unavailable>`/`<missing>`, never as agreement.

The `acc_node_*` lines are only printed when a complete TAP summary was observed. Without one
the tail prints the raw sandbox exit as `acc_sandbox_rc` and `acc_node_rc=unknown` — calling a
bubblewrap status "node's exit code" would name a fact nobody read.

## Invariants

- One `systemd-run` per target, `--wait --pipe --collect`, `Type=exec`.
- The shared acceptance lock is held for the **whole batch** — all three launches and the
  summary — so no other acceptance invocation can interleave. The lock coordinates holders;
  it does not stop anything else on the machine from writing these files. What catches an
  edit is the snapshot comparison below.
- One **batch snapshot** at batch start, created exclusively: the three targets, the twelve
  selected inputs, and this slice's two scripts. Each launch compares its before-hashes and
  its after-hashes against that snapshot, so a change between launch 1 and launch 3 stops the
  batch instead of being averaged into it.
- No retry, no polling, no escalation, one capacity sample per launch.
- Every write checked; a failed write is `73` and outranks any result.
- First non-green launch stops the batch; the remaining launches are recorded as `not-run`,
  not skipped silently and not inferred.

## What a launch records

`argv.txt`, `hashes-before.txt`, `unit.log`, `systemd-run.rc`, `journal.txt`,
`terminal-query.txt`, `hashes-after.txt` (plus `hashes-diff.txt` and `drift-before.txt` only
when they apply), `status.txt`. The batch keeps `snapshot.txt`, `summary.txt`, `status.txt`.

`status.txt` per launch carries: raw `systemd_run_rc`, `acc_exit`, `workload_started`,
`node_rc`, the six TAP fields, `hash_status`, terminal state, and a `verdict` drawn from
`{green, refused, failed, drift, incomplete, error, not-run}`.

## Green, and what it needs

A launch is green only when **all** of these hold: the workload started; the TAP summary
carried exactly one numeric `# tests`, `# pass`, `# fail`, `# skipped`, `# cancelled`,
`# todo`; those buckets sum to `# tests`; `tests > 0`; `pass == tests`; `fail`, `skipped`,
`cancelled` and `todo` are all `0`; the sandbox exit was `0`; the hashes matched the snapshot;
and the unit's terminal state was confirmed.

Zero exit alone is not green, and an absent summary is `unknown` — it never becomes zero
failures. The batch is green only when all three launches are green.

No count is predicted anywhere. If a summary is missing, the record says unknown.

## Exit codes

| code | meaning |
|---|---|
| `0` | three green launches, all against the same snapshot |
| `11` | the batch did not reach three green launches |
| `70` | preflight refusal, a payload gate/envelope refusal (nothing measured), or a unit's terminal state could not be confirmed |
| `73` | an evidence record could not be written |
| `75` | the shared acceptance lock was held |
| `76` | batch directory collision |
| `77` | a hash comparison could not be read |
| `78` | inputs drifted from the batch snapshot |

The unit-table preflight in this launcher adds the new `combined-report-split-*` family to
the families it inspects, alongside `combined-report-unit-*`, `admission-*`, `p0-*` and
`acc-*`, plus a `thirdparty-*` pattern that was **not** read out of any runner this round —
it is included as a precaution and is labelled as such in the script. Older runners are not
edited to know about the new family.

## Non-claims

Not realLoader evidence, not Loader acceptance, not certification, not a dependency closure,
not coverage, not host health, not a reproduction of the combined slice, and not comparable
to its 75/83. The selected input list is a witness; `experiments/` is untracked, so matching
hashes never establish that nothing else changed.

## Gate to run

Nothing here may be executed without a new explicit single-attempt GO from the Lead. When one
exists, the batch is one invocation producing at most three launches. A stop at launch 2
leaves **two** observations — launch 1 (which may be green) and launch 2 (the one that
stopped it) — and launch 3 recorded as `not-run`. That is a partial result, not "one third of
a green batch", and the first launch's green stands on its own evidence.

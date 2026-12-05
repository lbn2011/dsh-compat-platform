# profile-export-unit — one fixed test file, one isolated launch

Status: **PREPARED, NOT RUN.** No execution GO has been issued for this slice; nothing here has been
executed, and no script has been syntax-checked by its author.

Part of the staged profile-export work: `design` in
[`../profile-export/README.md`](../profile-export/README.md), plan in
[`2026-11-07-isolated-profile-export-dev-plan.md`](../../../docs/requirements-and-design/2026-11-07-isolated-profile-export-dev-plan.md).
This slice is the **unit** stage only.

## What it proves and what it does not

It runs one observation test file and reports the TAP counts it actually produced. It does **not**
prove that the official CLI can export a profile, does **not** show that 384 MiB fits an export, and
does **not** cover the fixture tree, templates or manifest variants.

**Four named hashes, nothing more:** the test, the observation module, `run.sh`, `payload.sh`. The
profile fixtures are deliberately **not** in this unit proof.

## Invocation

```
bash experiments/acceptance/profile-export-unit/run.sh
```

No arguments (refused with 70 if any are given). One launch, serial, no automatic retry.

## Envelope

`systemd-run --wait --pipe --collect --unit=profile-export-unit-<stamp>-<pid>`:
`Type=exec`, `MemoryMax=384M`, `MemorySwapMax=0`, `TasksMax=32`, `CPUQuota=50%`,
`RuntimeMaxSec=120`; node `--max-old-space-size=192`; single `MemAvailable >= 819200 KiB` gate
sampled once before the workload.

The budget is **user-approved for a staged trial**; approval is not evidence of fit. A limit hit is
recorded as an envelope result and is never repaired by widening the budget silently.

The payload reads the **actual cgroup** of the unit (`memory.max`, `memory.swap.max`, `pids.max`,
`cpu.max`) plus `Type`, and compares them exactly against `402653184`, `0`, `32`,
`50000 100000` and `exec`. The resolved runtime ceiling is read as microseconds — numerically first,
then by parsing the human rendering (`2min` → `120000000`), then from the unit object's `Service`
interface — and must equal `120000000`. A missing, unreadable or mismatching value refuses with 70
**before node starts**, so `acc_capture_ok=yes` is only printed after every comparison passes. An
unavailable `busctl` alone is not a reason to refuse; an unparseable value is.

## Sandbox

`bwrap` with a read-only root, private PID/net/IPC/UTS namespaces, tmpfs `/tmp` and `/home`, the run's
`out/` bound writable, `--die-with-parent`, and `env -i` with a minimal fixed environment. The shared
lock `experiments/acceptance/runs/.acceptance.lock` is held for the whole run.

## Exits

| code | meaning |
|---|---|
| `0` | tests ran: complete TAP summary, `tests == pass > 0`, zero fail/skip/cancel/todo, envelope and gate verified, hashes identical, terminal confirmed, no write failure |
| `70` | refused before the unit was launched, or the payload refused inside a launched unit before node started, or the terminal state could not be confirmed |
| `73` | an evidence write failed — highest priority, including a summary that is incomplete while the sandbox returned zero |
| `75` | shared lock not obtained within 900 s |
| `76` | run directory already exists |
| `77` | a hash manifest could not be read or compared |
| `78` | selected inputs changed during the run |
| other | the launch's own status |

## Evidence written

`runs/<stamp>-profile-export-unit-<pid>-<rand>/`: `argv.txt`, `command.txt`, `hashes-before.txt`,
`hashes-after.txt`, `hash-diff.txt`, `systemd-run.rc`, `unit.log`, `journal.txt`,
`terminal-query.txt`, `summary.txt`, `status.txt`, `out/node-tap.log`, `out/node-stderr.log`
(plus `verdict-override.txt` only when a write failure withdraws a green conclusion).

Terminal state is judged, never assumed: `LoadState` must be a known value with a single unambiguous
occurrence, `ActiveState` `inactive|failed`, `MainPID=0`. An unconfirmed or contradictory state is a
refusal (70) that **requires manual confirmation** — it does not assert that the unit has finished.
The launcher never stops this unit; `stop_attempted=no` is recorded either way.

## Known preconditions before a GO is meaningful

- `experiments/profile-export-fixture/tests/observation.test.mjs` and
  `experiments/profile-export-fixture/observation.mjs` must exist (authors: 032 and dfdf). While
  either is absent the preflight refuses with 70 and nothing launches — fail-closed, not a skipped
  stage.
- The prior run directory list must show no earlier attempt; a reused leaf is 76.
- The runner needs review **before** the first GO; this README is not that review.

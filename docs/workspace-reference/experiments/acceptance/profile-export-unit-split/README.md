# profile-export unit slice — split by target

Three fixed test files, three separate units, one serial batch. This is the second unit slice for
profile export; the first (`../profile-export-unit/`) runs a single target and was executed once,
refused at the capacity gate (see its record). **Neither slice says anything about the real CLI
export** — no CLI is imported, built or launched by either.

- `tests/observation.test.mjs` — the pure observation function;
- `tests/capture.test.mjs` — the capture state machine (injected `spawn`/`clock`/`fs` ports);
- `tests/prepare.test.mjs` — preparation decisions over an in-memory filesystem.

## Why split

One target per unit keeps a single TAP stream attributable to a single file, keeps each launch's peak
inside one cgroup, and means a failure in one target cannot consume the budget or the runtime ceiling
of the others. It also makes "which file failed" a fact in the record rather than an inference from a
combined stream.

The cost is three serial launches under one batch, so the batch is slower and each launch re-samples
the capacity gate once.

## Invocation

```
bash experiments/acceptance/profile-export-unit-split/run.sh
```

No arguments. The three targets run in the fixed order `observation capture prepare`, serially, in one
batch. A **non-green launch stops the batch**: the remaining targets are recorded as `not-run` and are
never launched. There is **no automatic retry** and no way to ask for a single target — the id list is
closed in `run.sh` and the test path is re-derived inside `payload.sh` from that id, so no caller can
name a path or a file.

## Fixed envelope (per launch)

| field | value |
|---|---|
| unit type | `Type=exec` |
| `MemoryMax` / `MemorySwapMax` | `384M` / `0` |
| `TasksMax` / `CPUQuota` | `32` / `50%` |
| `RuntimeMaxSec` | `120` |
| node heap | `--max-old-space-size=192` |
| capacity gate | one `MemAvailable >= 819200` KiB sample per launch, before the workload |
| sandbox | bwrap: read-only root, private PID/net/IPC/UTS, tmpfs `/tmp` and `/home`, `/dev`, `env -i` |
| writable paths | the run directory's `out/` is the only **persistent** bind; `/tmp`, `/home` are tmpfs and `/dev` is a devtmpfs mount — writable but non-persistent |
| lock | `experiments/acceptance/runs/.acceptance.lock`, shared, held for the whole batch |

The cgroup limit is an **aggregate for the whole service process tree**; `--max-old-space-size` is a
V8 old-space option for the node process, not a tree-wide heap bound and not an RSS bound.

The envelope is verified from inside the unit before node starts: the four limit fields are read from
the **cgroup files** (`memory.max`, `memory.swap.max`, `pids.max`, `cpu.max`) and `Type` plus the
runtime ceiling from **systemd unit properties**. A missing, unreadable or differing value refuses the
launch with 70 and the workload never starts.

## Selected inputs (eight named hashes, **not a closure**)

| file | role |
|---|---|
| `experiments/profile-export-fixture/tests/observation.test.mjs` | target 1 |
| `experiments/profile-export-fixture/tests/capture.test.mjs` | target 2 |
| `experiments/profile-export-fixture/tests/prepare.test.mjs` | target 3 |
| `experiments/profile-export-fixture/observation.mjs` | module under test (1) |
| `experiments/profile-export-fixture/capture.mjs` | module under test (2) |
| `experiments/profile-export-fixture/prepare.mjs` | module under test (3) |
| `experiments/acceptance/profile-export-unit-split/run.sh` | launcher |
| `experiments/acceptance/profile-export-unit-split/payload.sh` | sandboxed workload |

**Declared imports, and why the list stops here.** The three test files import only `node:` builtins
(`node:test`, `node:assert/strict`, `node:events`, `node:crypto`, `node:module`, `node:path`,
`node:url`) plus the fixture modules. `capture.test.mjs` imports `../capture.mjs` **and**
`../observation.mjs`; `prepare.test.mjs` imports `../prepare.mjs`; `observation.test.mjs` imports
`../observation.mjs`. All three modules are in the list above, so the named set covers what the tests
import. No `package.json` exists at `experiments/profile-export-fixture/`, and no third-party package
appears in these imports — that is why the list stops at eight files. It is still a **named selection,
not a closure**: the fixture bundle, the templates, the manifests and the CLI are deliberately
excluded, and this stage does not exercise them.

Listing eight files is a witness over those files, not a claim that eight files decide the outcome.

## Artifacts

`runs/<stamp>-profile-export-unit-split-<pid>-<rand>/`:

- `summary.txt` is the **primary** batch record; `argv.txt` and `snapshot.txt` sit beside it;
- `status.txt` at the batch root exists **only** for a `run.sh`-level preflight refusal (missing
  selected input, unreadable unit table, conflicting units) — a normal run has no batch-root
  `status.txt`, only the summary and the per-target records;
- `1-observation/`, `2-capture/`, `3-prepare/` — each with `argv.txt`, `command.txt`,
  `hashes-before.txt`, `hashes-after.txt`, `hash-diff-before.txt`, `hash-diff-after.txt`,
  `systemd-run.rc`, `unit.log`, `journal.txt`, `terminal-query.txt`, `status.txt`,
  `out/node-tap.log`, `out/node-stderr.log`;
- `verdict-override.txt` only when a write failure withdraws a green conclusion;
- `status-withdrawn.txt` inside a target directory when that target's own `status.txt` could not be
  written — the green conclusion and its count are withdrawn together.

A target that was never launched has a directory containing only `status.txt` with
`launch_status=not-run`. Its counts are **unknown, not zero**.

`snapshot.txt` is taken once before the batch. Each launch compares `hashes-before.txt` against it
**before** `systemd-run` — a mismatch prevents the launch — and `hashes-after.txt` against it after the
workload, which covers the window the workload ran in.

## Exit codes

| code | meaning |
|---|---|
| `0` | all three launches green |
| `11` | the batch stopped at a non-green launch; remaining targets not run. **A payload-level refusal inside a launched unit also ends the batch with 11** — that target's own raw code (`70`) is kept verbatim in its `systemd_run.rc` and `status.txt`, and the target is recorded `launch_status=refused` |
| `70` | a `run.sh`-level refusal before any launch (arguments, lock, missing selected input, conflicting units), or a terminal state that could not be confirmed |
| `73` | an evidence write failed — this outranks every other status |
| `75` | the shared acceptance lock could not be taken |
| `76` | the batch directory already existed |
| `77` | a hash manifest could not be read or compared |
| `78` | the selected inputs changed — before a launch (which then does not happen) or while one ran |

Priority: `73 > 70 (terminal/refusal) > 0 green > 77 > 78 > 11`. A hash fault is evaluated **before**
green, so drift is never hidden behind a passing run. A write failure anywhere in a target's record
makes that target `error` and stops the batch; the remaining targets are still written as `not-run`,
so a write fault never leaves the later targets unaccounted for.

## What a green batch would and would not mean

Green would mean: each of the three TAP summaries was complete, `tests == pass > 0`, no failures and
no skips inside the fixed envelope, with the selected files unchanged. It would **not** mean:

- that the official CLI exports a profile, or that the fixtures compose;
- that the unit stage is covered — three files are a named selection, not a closure;
- that 384 MiB fits a real export (no export has been run in this envelope);
- that zero `memory.events` counters imply the host has no memory pressure — they only say those
  counters were zero;
- that a green result is reproducible: each digest state was measured once, not as a stability study.

## Records and disclosure

- Record: `projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-unit-split.md`
  (**NOT RUN** as written).
- Nothing here has been executed or syntax-checked by its author. `bash -n` was not run, so parse
  validity is unverified and is a review item.
- The earlier single-target slice was executed once and refused at the capacity gate; that refusal and
  its record are preserved unchanged and are **not** modified by this slice.

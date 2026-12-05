# profile-export orchestration unit slice (two targets) — README

Status: **PREPARED, NOT RUN. No GO has been consumed, no counts, caps or hashes exist yet.** This
directory has never been executed, and no `bash -n` has been run on either script — parse validity is
unverified by its author.

## Why this slice exists

The profile-export stage now has a unit slice for the three observation/capture/prepare modules
(`../profile-export-unit-split/`, all three green in run
`20261107T025959Z-profile-export-unit-split-505534-15399`). This sibling covers the **next two
modules** the orchestration layer is built from:

| id | test file | module under test |
|---|---|---|
| `evaluate` | `experiments/profile-export-fixture/tests/evaluate-export.test.mjs` | `evaluate-export.mjs` |
| `run` | `experiments/profile-export-fixture/tests/run-export.test.mjs` | `run-export.mjs` |

Both test files drive **mocked ports**: they build capture results in memory and pass fakes, so this
batch never starts the real CLI, never creates a real `prepare` instance and resolves no fixture
bundle. That limit belongs to the tests, not to the modules — `run-export.mjs` is the orchestration
module and does prepare, capture and write when given real ports; only its mocked paths run here. The
`run` tests note that their last two cases use the real evaluator module against fixture text; still no
CLI, still no proof that a real export works. Whatever fakes or temporary directories those tests use
are theirs — this payload neither provides nor prohibits them, and the sandbox supplies a writable
`/tmp` and `/home` (tmpfs, non-persistent).

What this slice answers: does each module behave as **its own test file** asserts, under a fixed
resource envelope on this host. It does not answer whether the CLI exports a profile, whether the
fixture bundle resolves, whether a `prepare` instance can be created for real, or whether 384 MiB fits
an export.

## Invocation

```
bash experiments/acceptance/profile-export-orchestration-unit-split/run.sh
```

No arguments. Fixed id order `evaluate run`. A non-green launch stops the batch; the remaining target
is written `launch_status=not-run` and is never launched. One batch, one attempt, no automatic retry,
no way to request a subset.

## Fixed envelope (per launch; candidate budget, user-approved trial)

| field | value |
|---|---|
| `Type` | `exec` |
| `MemoryMax` / `MemorySwapMax` | `384M` / `0` |
| `TasksMax` / `CPUQuota` | `32` / `50%` |
| `RuntimeMaxSec` | `120` |
| node heap | `--max-old-space-size=192` |
| capacity gate | one `MemAvailable >= 819200` KiB sample per unit, taken once |
| sandbox | bwrap: read-only root, private PID/net/IPC/UTS, tmpfs `/tmp` and `/home`, `/dev`, `env -i` |
| writable paths | the run directory's `out/` is the only **persistent** bind; `/tmp`, `/home` are tmpfs and `/dev` is a devtmpfs mount — writable but non-persistent |
| lock | `experiments/acceptance/runs/.acceptance.lock`, shared, held for the whole batch |

The cgroup limit is an aggregate over the service process tree; the V8 heap option is one process's
old-space cap, not a tree-wide bound and not an RSS bound. The budget is approved for a **staged
trial only**; a limit hit is recorded, not fixed by raising the budget.

The envelope is verified **inside** the unit before node starts: the four limit values come from the
cgroup files (`memory.max`, `memory.swap.max`, `pids.max`, `cpu.max`), `Type` and the runtime ceiling
from systemd properties (the ceiling resolved from its rendered form when a numeric property is not
available). Any missing, unreadable or differing value refuses with 70 and the workload never starts.

## Selected inputs (**nine named hashes, not a closure**)

Two test files, five modules (`observation.mjs`, `capture.mjs`, `prepare.mjs`, `evaluate-export.mjs`,
`run-export.mjs`) and this slice's two scripts. The five modules are the two under test plus the
modules they import, so the named set covers what these tests reach for.

It is a **named selection, not a closure**: the profiles, the `export-templates/`, the manifests, the
fixture bundle and the built CLI are deliberately outside it, and this stage does not exercise them.
No `package.json` exists at `experiments/profile-export-fixture/` and these tests import no third-party
package, which is why the list stops where it does.

**Do not treat a hash list here as frozen content.** Two of these files were still being written when
this slice was prepared; a hash taken then would describe bytes that no longer exist. Numbers belong in
a record written after a real run, with the run id beside them.

## Artifacts

`runs/<stamp>-profile-export-orchestration-unit-split-<pid>-<rand>/`:

- `summary.txt` is the **primary** batch record; `argv.txt` and `snapshot.txt` sit beside it;
- `status.txt` at the batch root exists **only** for a `run.sh`-level preflight refusal — a normal run
  has none;
- `1-evaluate/`, `2-run/` — each with `argv.txt`, `command.txt`, `hashes-before.txt`,
  `hashes-after.txt`, `hash-diff-before.txt`, `hash-diff-after.txt`, `systemd-run.rc`, `unit.log`,
  `journal.txt`, `terminal-query.txt`, `status.txt`, `out/node-tap.log`, `out/node-stderr.log`;
- `verdict-override.txt` only when a write failure withdraws a green conclusion;
- `status-withdrawn.txt` inside a target directory when that target's own `status.txt` could not be
  written — the green conclusion and its count are withdrawn together.

A target that was never launched holds only `status.txt` with `launch_status=not-run`. Its counts are
**unknown, not zero**.

`snapshot.txt` is taken once before the batch. Each launch compares `hashes-before.txt` against it
**before** `systemd-run` — a mismatch prevents the launch — and `hashes-after.txt` against it after the
workload, which covers the window the workload ran in.

## Exit codes

| code | meaning |
|---|---|
| `0` | both launches green |
| `11` | the batch stopped at a non-green launch; the remaining target not run. A payload-level refusal inside a launched unit also ends the batch with 11 — that target's raw `70` is kept in its `systemd-run.rc` and `status.txt` |
| `70` | a `run.sh`-level refusal before any launch, or a terminal state that could not be confirmed |
| `73` | an evidence write failed — this outranks every other status |
| `75` | the shared acceptance lock could not be taken |
| `76` | the batch directory already existed |
| `77` | a hash manifest could not be read or compared |
| `78` | the selected inputs changed — before a launch (which then does not happen) or while one ran |

Priority: `73 > 70 (terminal/refusal) > 0 green > 77 > 78 > 11`.

## What a green batch would and would not mean

Green means: for each target, the six-field TAP summary was complete, `tests == pass > 0`, nothing
failed/skipped/cancelled/todo, node exited 0, the envelope and the gate were verified inside the unit,
the nine selected hashes matched the snapshot on both sides, and the unit's terminal state was settled
with `MainPID=0`.

It would **not** mean that an export works, that the fixture is valid, that the bundle resolves, that
the CLI fits the profile, or that any compatibility claim holds. Two targets are a selection, not a
closure of the orchestration stage.

## Records and disclosure

Nothing here has been executed or syntax-checked. Reading the accepted
`../profile-export-unit-split/` runners and copying their reviewed structure happened with file tools
only; the two new scripts were written the same way.

The stage's earlier records are:

- `projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-unit.md` — the single-target
  slice, refused at the capacity gate;
- `...-profile-export-unit-split.md`, `...-profile-export-unit-split-recheck.md`,
  `...-profile-export-unit-split-recheck-2.md` — the three-target slice's three batches;
- `projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-orchestration-unit-split.md` —
  this slice, NOT RUN, with the history index.

## Blocking items before a GO

1. Both target test files and their modules must exist and be frozen by their authors; the slice hashes
   nine files and fails closed with 70 if any is missing.
2. The runner must be reviewed by someone other than its author. **No `bash -n` has been performed.**
3. The export stage itself (`--dump-config` against the real built CLI) is a different runner and a
   separate authorisation; nothing here covers it.

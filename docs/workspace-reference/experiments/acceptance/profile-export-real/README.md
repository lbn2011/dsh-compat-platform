# Real profile-export slice — one official CLI export per fixed scenario

**Status: prepared 2026-11-07, then executed once.** These notes are the preparation record, kept as
history. One authorised batch ran on 2026-11-07 — `20261107T062654Z-profile-export-real-512194-18141` —
and all three scenarios were green: `acceptance_exit=0`, checks `3/3`, `4/4`, `5/5`. Measured record:
[2026-11-07-profile-export-real.md](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-real.md).
`run.sh` and `payload.sh` both passed `bash -n` (rc `0`, empty stderr) on 2026-11-07 in the main-unit
recheck batch ([record](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-main-unit-recheck.md)).
That check covered `payload.sh` bytes `970c…`, which are unchanged since. `run.sh` then received six
**runner-only corrections** — defects found by review and fixed without touching the scenarios, fixtures,
`main.mjs` or `payload.sh`; several of them sit in error handling (exit-`73` evidence-write branches), the
bounded stop's terminal confirmation, and the payload-`73` accounting
([§12 of the measured record](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-real.md)).
Its final bytes `bab5…` were never independently syntax-checked, and their only execution is the export
batch itself: that batch took the happy path and **never entered** the repaired failure branches.
`tests/main.test.mjs` has **two distinct rounds**, not one: the first version of the file (bytes
`3cf9…`, 53 tests) ran in the first `profile-export-main-unit` invocation and ended **53 tests / 52 pass /
1 fail**, `acceptance_exit=11` — preserved, not overwritten, in
[§12 of that record](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-main-unit.md).
After two runner-only repairs to that unit's runner and one test-side repair (the mixed path case split
into three spellings plus a trailing-separator case, which adds one test), the recheck ran the current
bytes `9010…` to **54 tests, 54 pass, 0 fail**, `node_rc=0`
([recheck record](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-main-unit-recheck.md)).
The 53 and 54 counts describe two different files; they are not "one test fixed" arithmetic. Nothing
below should be read as claiming the unit tests are unexecuted, and the first round's failure is not
folded into the second round's pass. The
pins mentioned below were superseded by the batch's own `snapshot.txt` witness; a source pin still does
not authenticate the built `bin.js`.

## What this slice does

Three fixed scenarios, in this order, one systemd unit each:

| # | scenario id | profile driven | intent |
|---|---|---|---|
| 1 | `probe` | `probe` | ordinary composition: the controlled bundle resolves |
| 2 | `denied` | `denied` | an unresolvable bundle is skipped, and the export still succeeds |
| 3 | `script-probe` | `script-probe` | `!!js` text is rendered, not evaluated |

The `denied` scenario is **not** a permission test. Its profile names a bundle that is not installed
anywhere on the candidate path, so `runExport`'s prepare step reports it as skipped and the CLI writes
`dsh: skipping profile bundle "@fixture/dsh-bundle-absent": Error: dsh: cannot resolve profile bundle …`
to stderr while still exiting `0`. Absence that the exporter can resolve is what this case exercises;
"the file exists but the process may not read it" is a different condition and is not covered here.

Each unit runs `payload.sh`, which verifies its effective envelope, takes **one** capacity sample,
builds a bwrap sandbox (read-only root, private PID/net/IPC/UTS, tmpfs `/tmp` and `/home`, the out
directory as the only persistent bind) and starts `node --max-old-space-size=192 main.mjs --out …
--scenario …`. `main.mjs` calls `runExport` **once** with the real default ports. No other
invocation exists, and the entry point accepts no profile text, CLI text or command.

Export writes to its own profile. The prepared home lives under `run-root/home`, the artifact
directory under `run-root/out`, both inside the out directory this slice creates. This is **not a
read-only export** and is not described as one.

## Fixed envelope

`Type=exec`, `MemoryMax=384M`, `MemorySwapMax=0`, `TasksMax=32`, `CPUQuota=50%`, `RuntimeMaxSec=120`,
Node old-space `192` MiB, one `MemAvailable >= 819200` KiB sample per unit.

Approval of this budget is a trial approval, **not** evidence that ordinary export fits it.
The two limits are different things: the cgroup ceiling covers the whole service process tree in
aggregate; `--max-old-space-size` is one V8 heap for one process.

## What `main.mjs` checks, and what it does not

`runExport` already prepared, captured, persisted and evaluated; a receipt either carries a
completed run of that pipeline or a refusal/`failed` outcome. `main.mjs` therefore adds **no second
judgement of the export** — it checks consistency, persistence and terminal facts:

`judgeReceipt(receipt, { scenario, runRoot, homeName, outDirectory })` → `{ ok, problems }` with
fixed problem codes. It is pure: no filesystem, no throwing on shape, no synthesis of missing facts.

- plain record: a non-array object whose prototype is `Object.prototype` or `null` — the shape a JSON
  parse produces. Narrow on purpose: nothing is promised about Proxy traps or exotic prototypes;
- identity: `runVersion`, `receiptClass === 'PRIVATE_ORCHESTRATION_RECEIPT'`, `private === true`;
- outcome: `status === 'completed'`, `refusal === null`;
- scenario equals the one this driver was told to run;
- `stagesCompleted` is exactly `validate,prepare,capture,persist,evaluate,done` — compared densely by
  index, so a sparse or hole-y array cannot pass;
- verdict: `code === ACCEPTED`, `accepted === true`, `checkCount === passedCount`, all counts are safe
  integers `> 0`, `issueCount === 0`, and `checkCount` equals the length of **that scenario's own**
  `SCENARIO_CHECK_IDS` entry (3 / 4 / 5 for `probe` / `denied` / `script-probe`);
- publication: `observation` is a record and `observationCandidate === null`;
- capture summary from the receipt: `green === true`, `terminalState === 'closed'`, `exitCode === 0`,
  `signal === null`, `terminationReason === null`, `timeoutFired === false`, `errorCount === 0`,
  byte counts safe integers;
- preparation: `homeName` equals the driver's home name and `home` is exactly
  `join(runRoot, homeName)`, `failureCode === null`;
- artifact: `stdoutPath`/`stderrPath` are **exactly** `join(outDirectory, ARTIFACT_NAMES.*)` — equality,
  not a prefix test, so `../` cannot pass; `partial.artifactsAttempted` and `partial.artifactsWritten`
  each list both paths and nothing else; retained bytes equal the capture summary's byte counts and
  are within `STREAM_LIMIT_BYTES`; both problems null.

Deliberately **not** checked, because the receipt cannot support it:

- the raw capture streams. `runExport` normalises the summary (`captureSummary` keeps a
  non-`string` signal as `null`), so `signal === null` means "no signal recorded in the summary",
  not "the raw record had no signal". This slice does not claim to re-validate the capture.
- the rendered YAML content, its completeness, plugin loadability, admission or compatibility.
- the pinned source tree's identity: the selected hash list is a witness over named files, and the
  built `bin.js` is an ignored build artifact. A source `HEAD` does not authenticate build bytes.

## Directory creation, persistence order and exit codes

The driver never creates the out directory it is given. Four checks must all pass before anything is
created: the caller's spelling is absolute; the spelling equals its `normalize`d form (no `..`,
no `.`, no trailing slash); `realpath` returns **byte-identical** text (a symlinked target or a
symlinked parent changes it); and `lstat` on the caller's own path reports a directory that is not a
symlink. Only then are `run-root` and `run-root/out` created with **exclusive, non-recursive**
`mkdir` — an existing `run-root` is a reuse and is refused, not merged into. A failure creating the
second directory leaves the first in place and refuses; nothing outside the given out directory is
created or removed. A rejected path produces zero `mkdir` and zero `runExport` calls.

Persistence precedes the claim: `receipt.json` is written with `flag: 'wx'`, and only a successful
write sets `main_receipt_present=yes` / `main_receipt_written=yes`. A refused write is `73` and is
never converted into `11`/`12` by the surrounding classification.

`main` is `async` and sets `process.exitCode`; it does not call `process.exit`, so stdout is flushed
and no handle is truncated. Output goes through an injectable writer. The real writer separates the
failure paths: a synchronous throw rejects unconditionally (including a thrown `0`, `null` or
`undefined`, normalised to an `Error` — those are not "no error"), a callback argument other than
`null`/`undefined` rejects, and an independent `'error'` event rejects. Because Node's `Writable`
often calls the write callback with an error and only then emits `'error'`, the listener is removed
on success but **kept** on failure until that event arrives; otherwise the trailing event would have
no receiver. If a failing write never emits, one listener stays parked for the remaining life of this
one-shot writer — at most one per failed write. The caller then sets `process.exitCode = 73` and lets
the process drain naturally: an immediate exit is **not** guaranteed, and nothing here forces one.
A non-`Error` rejection value is reported with the fixed message `stream write failed`; the original
value is never read, formatted or coerced, so a hostile `toString` cannot run.
Settlement is single: the promise settles on the first observed failure, and later events are
absorbed without a second settlement. No process-wide handler is installed and no error is swallowed
silently; every caller branch turns a rejection into `73`, including the early refusals that would
otherwise be `10`/`12`/`70`, and an escaping rejection also ends as `73`, never exit `1`.

`runScenario` takes injected dependencies, and `deps.runExport` takes precedence over the module's
real import. That precedence is a static property of the expression `deps.runExport ?? runExport`,
plus the unit tests' call counts: they prove the injected function is called exactly once with the
exact input and that the summary comes from its receipt. They do **not** claim to prove that the
real default was never reached at runtime — that path belongs to the export stage, not to this unit
proof.

`judgeReceipt` validates its `expected` argument first (plain record, scenario in the closed list,
three non-empty path strings) and returns the fixed problem `EXPECTED_INVALID` otherwise. It never
throws on an unusable expectation — notably, no `join(undefined, undefined)` reaches a path compare.

Field names are a fixed table, not a convention the reader is expected to infer. `payload.sh` prints
its own checks as `acc_envelope_check`, `acc_gate`, `acc_node_started`, `acc_node_rc`, `acc_refusal`,
`acc_sandbox_rc`, and relays each driver key as `acc_<key>` — so the six judgement fields appear as
`acc_main_receipt_present`, `acc_main_receipt_written`, `acc_main_judged_ok`, `acc_main_problems`,
`acc_main_verdict_code`, `acc_main_capture_green`. `run.sh` reads exactly those spellings. The relay
requires every driver key exactly once.

Two refusal kinds are kept apart, because conflating them would misreport what happened:

- **Preflight refusal** (`acc_refusal`, exit `70`): the run never started. It prints
  `acc_workload_started=no`, `acc_node_started=no`, `acc_node_rc=not-observed` with basis
  `refused-before-workload`.
- **Post-workload anomaly** (`acc_post_workload_refusal`, exit is the sandbox's own code): the
  workload *did* run, `acc_sandbox_rc`/`acc_raw_exit` and `acc_node_started` are already printed
  once, and this field only explains why the summary is unusable. A sandbox `73` always wins; any
  other non-zero code is reported as itself; a zero exit with a missing or duplicated summary key
  becomes `73` — an unusable summary can never be green. The driver's own early refusals (a bare
  `main_refusal=` line) count as "started", not as "never ran".

An unreadable unit log yields a sentinel that fails every equality rather than passing silently.

| code | meaning |
|---|---|
| `0` | the driver judged this scenario's receipt green |
| `10` | arguments or scenario not allowed (no filesystem action) |
| `11` | receipt judged not green |
| `12` | `runExport` threw |
| `70` | directory layout refused (out not a real directory, run-root exists, subdir uncreatable) |
| `73` | a write failed (receipt or summary); highest priority |

Batch-level, in `run.sh`:

| code | meaning |
|---|---|
| `0` | all three scenarios green |
| `11` | batch stopped at the first non-green scenario; later ones `not-run` |
| `70` | refusal before launch, or a payload/gate/envelope refusal inside a launch |
| `73` | an evidence write failed (highest priority) |
| `77` | a selected hash could not be read/written |
| `78` | selected-file drift from this batch's snapshot |
| `75` / `76` | lock timeout / run-directory collision |

A receipt that was written but judged inconsistently is **not** green and is **not** rewritten.

## Negative-case tests (two rounds: 53/52 pass + 1 fail, then 54/54 — 2026-11-07)

`tests/main.test.mjs` holds the negative matrix as executable cases over injected ports and plain
receipt objects — no CLI, no child process, no real profile home. Two rounds exist and both are kept:

- **Round 1** — first invocation of the `profile-export-main-unit` runner, test bytes `3cf9…`: 53 tests,
  52 pass, **1 fail**, `acceptance_exit=11`
  ([record](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-main-unit.md) §12).
  That record is not overwritten or restated as a pass.
- **Round 2** — after two runner-only repairs and one test-side repair, the recheck ran the **current**
  bytes `9010…` to 54 tests, 54 pass, 0 fail, `node_rc=0`
  ([recheck](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-main-unit-recheck.md)).
  It has not been run since, and the current bytes are those measured bytes.

Round 2 has one more test than round 1 because the mixed path case was split into the three remaining
spellings plus a separate trailing-separator case; the two counts are not comparable as "one fixed test".
Positives are built from the
reviewed `runExport` receipt shape (its own `receiptClass`, `partial.stagesCompleted`, capture and
artifact fields). Coverage:

1. shape: array/string/null and an object with a custom prototype are `NOT_PLAIN_RECORD`;
2. identity/status: wrong `runVersion`, non-private `receiptClass`, `private: false`, `failed`/`refused`;
3. scenario mismatch, missing stage, out-of-order stage, and a **sparse** stage array;
4. verdict: missing, wrong code, `accepted: false`, `0/0` counts, decimal counts, a count that
   disagrees with the scenario catalog, issues present;
5. publication: missing observation, leftover candidate;
6. capture: not green / not closed / non-zero exit / signal / termination reason / timeout / errors /
   missing summary, each separate so one cannot mask another;
7. preparation: wrong home path, wrong home name, non-null `failureCode`, missing preparation;
8. artifact: unequal path, a `../` path that merely starts with the out directory, missing artifact,
   one of two written, an extra path, retained bytes disagreeing with capture bytes, a non-null
   problem, retained bytes above the stream cap;
9. driver: existing run-root refused before `runExport`, out not a directory, unknown scenario
   touching nothing, `runExport` throwing, non-accepted receipt, refused receipt write (`73` and not
   `11`), failing summary writer (`73` even when the judgement was green), partial artifact listing,
   an unusable `expected` (fixed problem, no throw), rejected out spellings (relative, `..`, trailing
   slash, non-canonical realpath, symlink) with zero `mkdir` and zero `runExport`, a failing writer in
   an early refusal branch (`73`, not `10`/`70`), and `stdoutWrite` over an injected stream (callback
   success, synchronous throw, callback error, independent `'error'` event, single settlement,
   listener removal).

Assertions are on fixed problem codes and fixed summary keys, never on prose.

## Selected hash witness

23 files: 11 fixture files (three profiles, manifests and patch layers), 5 fixture modules
(`observation.mjs`, `capture.mjs`, `prepare.mjs`, `evaluate-export.mjs`, `run-export.mjs`), 3 scripts
(`run.sh`, `payload.sh`, `main.mjs`), the built `apps/cli/lib/bin.js` and three of its chunks
(`dump-config-D97dwXdd.js`, `dump-config-DuXZcU0e.js`, `profile-boot-e2mS45fC.js`).

That list is a **witness, not a closure**: it does not assert that nothing else changed, and it does
not bind the built artifact to a source commit.

### How the manifest is written and validated

Each manifest line is the whole `sha256sum` output, `"<digest>  <absolute path>"` — the path is kept so a
reader can tell which file a digest belongs to. Validation therefore looks at the **first field only**:
`hashset()` takes `digest=${line%% *}`, requires exactly 64 characters and rejects any character that is
not lowercase hex. Checking the length of the entire line would be a bug rather than a check, because a
line carrying a path is never 64 characters long.

## Runner invariants that are easy to get wrong

- **Preflight writes are checked, and a write failure outranks the refusal.** Every branch before the
  first `systemd-run` writes its evidence and then tests `write_fail`; a non-zero count exits `73`
  (`preflight_evidence_write_failed`) instead of the branch's `70`. That includes the empty
  `active-units.txt` marker: if it cannot be created, nothing is launched.
- **A failed hash-manifest write never launches.** `hashes-before.txt` is written and diffed against the
  batch snapshot before the unit starts; `hashes-after.txt` covers the workload window.
- **A stop needs a confirmed live unit.** A bounded stop runs only when the terminal query returned rc
  `0`, `MainPID` is numeric and greater than zero, and `LoadState`/`ActiveState` are a known live pair.
  A failed query, an unreadable field or a borderline state is reported as `not-confirmed` and is never
  acted on.
- **The payload's `73` is tracked, not diagnosed.** A launch whose payload exits `73` is counted in
  `payload_write_failure` / `payload_reported_73`, marked `launch_status=error` with
  `detail=payload-reported-73`, and the batch exits `73`. That count says a write failure was
  **reported**; it does not identify which write failed, and a payload can exit `73` with a zero sandbox
  rc and an unusable summary.
- **The final line to the caller is checked.** If the closing `printf` fails, the runner exits `73`
  rather than letting a broken stdout look like a result.
- **Active-unit families include every slice in this stage**, `profile-export-real-*`,
  `profile-export-main-unit-*`, `profile-export-unit-*`, `profile-export-unit-split-*` and
  `profile-export-orchestration-unit-split-*`, plus the earlier acceptance and third-party families.
  A failed `systemctl list-units` is a refusal (`70`), never "nothing is running".

These invariants were repaired after the earlier syntax checks and never separately re-checked. Their
only execution is the single 2026-11-07 batch, which exercised the happy path (three green launches) and
did not inject a failure into any repaired branch; the `rc 0` parse results on record belong to the
previous bytes, and no claim is made here that the repaired failure branches have run.

## Artifacts per batch

`summary.txt`, `ids.txt`, `snapshot.txt`, `write-failures.txt` (only on failure), and per scenario
`N-id/{unit-name.txt, argv.txt, unit.log, systemd-run.rc, hashes-before.txt, hashes-after.txt,
pre-hash-diff.txt, hash-diff.txt, terminal-query.txt, status.txt, out/{receipt.json,
main-stdout.txt, main-stderr.txt, stdout.bin, stderr.bin}}`.

## What `main.mjs` is and is not allowed to do

`main.mjs` drives exactly one `runExport` per launch with the reviewed real ports, and adds **no
second judgement of the export**. It writes two things only: the private `receipt.json` and a strict
summary on stdout. It never prepares, captures, evaluates, installs anything, or reads a real home.

`runExport` itself is where the pipeline lives. The driver's summary lines describe what the receipt
records; they are not a claim that the raw capture was re-validated here.

## Non-claims

- One batch is one observation set. Not a stability study, not a trend.
- Green meant three receipts were consistent with this driver's checks under this envelope —
  not export correctness, not compatibility, not admission, not a closure.
- One capacity sample per unit; `memory.events` is not read by this payload; nothing about host
  memory health.
- Do not run `/root/.dsh` or port 3080 as part of this slice; it must not scan a real home.
- `bash -n` passed once on `run.sh` and `payload.sh` before the six `run.sh` runner-only corrections;
  `payload.sh` bytes are unchanged since. `run.sh`'s final bytes were never separately syntax-checked, and
  the corrections include error-handling branches the export batch never entered. `tests/main.test.mjs`
  has two rounds: 53 tests / 52 pass / 1 fail on `3cf9…`, then 54/54 on the current `9010…`. The only
  execution of `run.sh`, `payload.sh` and `main.mjs` as a set is the one 2026-11-07 export batch.

## Blockers that applied before the GO (historical)

These were the conditions recorded before the single batch; the GO was consumed on 2026-11-07.

1. Independent review of the rewritten `main.mjs`, `payload.sh`, `run.sh` and `tests/main.test.mjs`.
2. A GO for **one** batch, with the same envelope and no retry — granted and used once.
3. Confirmation that the fixture tree and built CLI are frozen for the batch's duration.
4. Two test rounds preceded the batch: 53 tests / 52 pass / 1 fail on the earlier test bytes, then 54/54
   on the repaired bytes. No `bash -n` was ever run on the final `run.sh` bytes, and the scripts were not
   separately syntax-checked after the six runner-only corrections.

The batch itself is recorded in
[2026-11-07-profile-export-real.md](../../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-real.md):
`acceptance_exit=0`, three green scenarios, `3/3`, `4/4`, `5/5` checks, one capacity sample per unit, and
`hash_status=identical` across the 23 selected files. Two process deviations are kept there: the batch was
the first and only execution of the repaired runner, and the error-handling branches touched by the six
runner-only corrections were never exercised. Export success is not loadability, dependency satisfaction, authentication or compatibility.
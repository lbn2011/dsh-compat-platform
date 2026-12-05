# analyzer test-script batch — static contract + one smoke test

**Status: RUN ONCE — GREEN (`acceptance_exit=0`), 2026-11-08.** One authorised invocation of the bytes
`run.sh` `5b0a8c85…3f3d0a82` / `payload.sh` `44cd024d…07ee99d2`; no retry, and neither script was edited
afterwards. The record is in
[`2026-11-08-analyzer-test-script.md`](../../../projects/dsh-compat-platform/docs/testing/2026-11-08-analyzer-test-script.md);
the batch directory is
[`runs/20261107T183007Z-analyzer-test-script-batch-560403-4679`](../runs/20261107T183007Z-analyzer-test-script-batch-560403-4679).

Result in one line: the static contract passed (`scripts.test` matched exactly, eleven declared files
== eleven present), one smoke test of `tests/admission-cli.test.mjs` ran with `--test-reporter=tap` and
reported 33/33 passing with 0 fail/cancelled/skipped/todo, node rc 0, the envelope read back at every
reviewed value, terminal `inactive/dead` with `MainPID=0`, and before/after hashes identical across 29
selected inputs.

**Only the green path was exercised.** Every refusal, write-failure, drift, lock-busy, timeout and
unconfirmed-terminal branch was reviewed and never fault-injected, so this batch does not validate
those branches.

Before that run the scripts were prepared and reviewed without being executed; the review history and
its fixes are listed in the record above (§10).

## What this batch is for

The analyzer package's `test` script was widened from `node --test "tests/*.test.js"` to

```
node --test --test-concurrency=1 "tests/*.test.js" "tests/*.test.mjs"
```

so that the four `.mjs` test files join the default run. This batch checks exactly two things about
that change, and stops at the first failure:

1. **Static contract (stage 1).** A small Node program `JSON.parse`s `package.json` and asserts that
   `scripts.test` equals the expected string **exactly**, then `readdir`s `tests/` and compares that
   file set to the eleven files the payload lists literally. This is a **contract check on two
   artefacts**. It is **not** a test-runner discovery result, and nothing here should be quoted as
   proof that `node --test` would find those files.
2. **One smoke test (stage 2).** `tests/admission-cli.test.mjs` — one of the four files the old
   script could not reach — is run alone with `--test-reporter=tap` and the complete TAP kept.

Before stage 2, `bash -n` is run on **both** batch scripts and each rc is recorded separately. A
failure there stops the batch and no Node test process is started. That check certifies the syntax
of the bytes present **in this round only**; it says nothing about earlier revisions and replaces no
historical record.

The full eleven-file `npm test` run is **not** part of this batch and is not approved. No new runner
for it exists.

## Envelope

One transient unit, one workload, no retry: `Type=exec`, `MemoryMax=384M`, `MemorySwapMax=0`,
`TasksMax=32`, `CPUQuota=50%`, `RuntimeMaxSec=120`, node `--max-old-space-size=192`, one
`MemAvailable >= 819200` KiB sample read before launch, the **shared** serial lock
(`experiments/acceptance/runs/.acceptance.lock`, `flock -n` — a busy lock is a refusal, never a wait),
and a `bwrap` sandbox with a read-only root and a private writable `/tmp`.

The payload reads the live cgroup knobs and the unit's own properties back and refuses (`70`) unless
every one of them matches. `RuntimeMaxUSec` is parsed strictly — digits plus a known unit per token,
anything else is unparseable rather than arithmetically guessed — and the busctl object path is built
from the unit's `.service` name, because a path without that suffix addresses the wrong object.

## Why the sandbox needs more than "read-only root"

The smoke test imports `../../../../dsh-compat-spec/src/admission-evidence.js` by file URL, so the
sibling spec source must be readable inside the sandbox; `--ro-bind / /` covers it. The test also
writes its adapter and document files into a `mkdtemp()` directory under `TMPDIR`, so `/tmp` must be
writable and private; `--tmpfs /tmp` provides that and discards everything on exit.

The selected input hashes include the batch runner and payload themselves, `package.json`, the
eleven test files, the sibling spec module, and every JavaScript source in the analyzer package. The
selection covers the imported graph as read for this one test, and it makes an edit to the judging
code visible as drift in the same manifest. It is **not** a dependency closure, and no closure is
claimed.

## Terminal state

After the unit exits, `LoadState`, `ActiveState`, `SubState` and `MainPID` are read and judged
together: the batch counts as settled only if the query succeeded, the load state is
`not-found`/`loaded`/`merged`, the active state is `inactive`/`failed`, and `MainPID` is `0`. A failed
query, an unreadable field or a borderline state is **not settled**, and a not-settled run is never
reported green. If the launch timed out and the unit is confirmed live, only that exact unit is
stopped and then re-read; nothing else is stopped, and no other unit, service or process is touched.

## Exit codes

| code | meaning |
|---|---|
| `0` | green: static contract passed and the smoke test's TAP was clean |
| `70` | refused (arguments, target missing, envelope mismatch, capacity gate, or a non-green payload) |
| `71` | `bash -n` or the static contract failed; no Node test was started |
| `72` | the smoke test ran but the TAP or the node exit code was not clean |
| `73` | an evidence write failed — the run is not green even if the workload was |
| `74` | the unit did not settle (launch timeout or an unconfirmed terminal state) |
| `75` | the shared acceptance lock is held by another batch (`flock -n`; no wait) |
| `76` | run-directory collision |
| `77` | a hash manifest could not be read or written |
| `78` | selected-input drift between the before and after manifests |

## TAP fields

The six summary fields `tests`, `pass`, `fail`, `cancelled`, `skipped`, `todo` must each appear
**exactly once**. A missing field is unknown and a duplicate is ambiguous; either is a verdict of its
own, never a number. Green requires `tests > 0`, `pass == tests`, and `fail`, `cancelled`, `skipped`,
`todo` all `0`, plus node rc `0` and a successful TAP relay.

## Outputs

Under `runs/<UTC>-analyzer-test-script-batch-<pid>-<rand>/`: `status.txt`, `argv.txt`, `launch.txt`,
`selection.txt`, `hashes-before.txt`, `hashes-after.txt`, `hashes-diff.txt` (only on change),
`unit.log` (includes the full TAP), `node-tap.log`, `node-stderr.log`, `static-contract.mjs`,
`static-contract.log`, `systemd-run.rc`, `journal.txt`, `active-units.txt`, and
`terminal-query-raw.txt` / `terminal-query.txt`.

## Non-claims

- Stage 1 is a contract check on `package.json` and the `tests/` file set — not discovery proof.
- One green smoke test is not a statement about the other ten files, and not a compatibility,
  admission, or closure claim.
- `bash -n` covers the syntax of these bytes only; it is not a run, and it is not evidence about any
  earlier revision of these scripts.
- No coverage, stability, or host-health claim is made; `memory.peak` is one reading, not a
  measurement of the host.

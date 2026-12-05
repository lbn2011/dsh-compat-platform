# capture-design — candidate interface & timing (design only)

Status: **CODE ONLY / NOT RUN.** No helper exists; nothing here has been executed, and no
command was run to produce it. This specifies capture for the three profiles in this
directory and **no** generic arbitrary-command runner.

## Fixed launch, no caller-supplied paths

Both executables are **module constants**, never input:

- `CLI_PATH` — this repository's built CLI,
  `<repo>/experiments/dsh-live-lab/build-checkout/apps/cli/lib/bin.js`.
- `NODE_PATH` — `/www/server/nodejs/v24.21.0/bin/node`.

At construction each constant is `realpath`-resolved and compared for **exact equality**
with its recorded canonical value; the resolved CLI must still end at
`apps/cli/lib/bin.js`. Suffix/`endsWith`/prefix acceptance, symlinked aliases, and any
caller-supplied absolute path are rejected. Callers pass no program path, no raw argv,
and no shell string.

## argv

`argv = ['--max-old-space-size=192', CLI_PATH, '--profile', profileName, '--dump-config']`

`profileName` ∈ {`probe`, `denied`, `script-probe`}. `spawn(NODE_PATH, argv, { shell: false,
detached: false, stdio: ['ignore', 'pipe', 'pipe'], env, cwd })`; stdin closes at once.

## Home: prepared, then verified

A preparer — not this helper — creates a **fresh unique run root** and populates
`profiles/<name>/` with the committed fixture before capture begins. Capture does **not**
require the directory to be absent; it requires it to be provably inside this run:

1. `realpath(home)` is a **strict subdirectory** of this call's exclusive run root — being
   merely equal to a path the preparer *claims* is insufficient;
2. it is a directory containing `profiles/<name>/package.json`;
3. **bidirectional containment rejection** against the explicit protected home path `P`:
   reject when the resolved home equals `P`, lies inside `P`, or contains `P`. Only `P`
   itself participates — `P`'s ancestors (including `/`) are **not** a protected set.

Any failed check refuses the call before spawn. `env` is an explicit allow-list:
`DSH_HOME`, `HOME`, `PATH` derived from the verified home, plus the fixed controlled
non-secret sentinels `DSH_FIXTURE_PROBE_A` and `DSH_FIXTURE_PROBE_B` — without them the S3
case cannot be checked at all. No other key is accepted.

## Capture limits

Each stream keeps at most **1 MiB** (1 048 576 bytes) in arrival order. At the first byte
beyond that: stop appending, set `truncated`, record `cutOffset`, and **keep draining**
until `close`. Dropped bytes are counted, never stored, never parsed; a truncated stream
cannot support any assertion about its tail.

## One termination path

Timeout, cap overflow, and stream/write error all enter the **same** routine, run at most
once: send `SIGTERM`, then after a fixed grace window send `SIGKILL`, while continuing to
drain both streams. The design constants are a **60 s timeout with a 2 s grace window**
(both strictly below the 120 s unit budget) — a pending-design value, **not** a measurement.

Attempts and returns are recorded separately: `signalsAttempted` lists the sends that were
attempted; `killResults: [{ signal, ok, code }]` records what each call returned. A
returned `true` is not OS confirmation that the process died — this design claims only
attempt and return value, never delivery.

## Settlement

Normal settlement is the `close` event **only** — never `exit`, never a stream `end`,
never a timer. Only on `close` may capture return a record; without `close` the helper
**fabricates no return value**.

The 60 s bound terminates the **child**, not the helper: it is the helper's own escalation
path. Only the enclosing runner's 120 s bound could kill the helper, and that case produces
no result at all — the runner records `unknown` from the missing result, not from anything
the helper reports about itself. If a bounded no-`close` refusal path exists, it must be
described as *refusing to settle* — never as "cleanup completed" or "streams drained
successfully".

## Non-green rule

Any of these makes the **whole scenario non-green**, whatever the per-case outcomes:
`SIGKILL` sent, timeout fired, any stream truncated, `terminalState: 'unknown'`, a
non-empty `errors` list, a `spawn` failure (no process ever started), a non-zero exit code,
**or any non-null `signal`** — a signalled child is never green, so a null exit code alone
must not slip through. A case may report `unavailable`, but it must never be silently
dropped: the scenario summary lists every case it ran with its state.

## Raw record (private)

```
{ terminalState: 'closed' | 'unknown', timeoutFired, exitCode: number|null,
  signal: string|null, signalsAttempted: string[], killResults: [...],
  errors: [{ phase, code }],                       // fixed classification only
  stdout: { bytes, truncated, cutOffset }, stderr: { … } }
```

`errors` is a fixed enumeration of `{ phase, code }` pairs with an explicit serializer:
never raw `Error[]`, never `JSON.stringify` of an error object, no stack, no message text.

## Public observation

The public object comes only from `summarizeExportObservation` together with
`SIGNAL_NAMES`, both imported from
`experiments/profile-export-fixture/observation.mjs` — a frozen module this design neither
reimplements nor edits.

- The helper passes **exactly the five fields that module accepts**, never its raw record.
- A signal outside `SIGNAL_NAMES` is **refused for projection**: it is not mapped to
  `unknown`, not collapsed to `SIGTERM`/`SIGKILL`, and never surfaced as a free string.
- Public output carries no `errors` array and no arbitrary-signal passthrough.

## Non-goals

No arbitrary command execution, no shell interpolation, no retries, no rerun after timeout,
no two-run document comparison, no certification claim, and no environment value outside
the allow-list.

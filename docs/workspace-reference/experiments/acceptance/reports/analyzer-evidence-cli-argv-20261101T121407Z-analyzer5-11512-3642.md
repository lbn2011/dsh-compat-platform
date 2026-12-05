# evidence-cli argv precedence — fix landed, ONE bounded launch attempted and FAILED at preflight (no retry)

Run: `20261101T121407Z-analyzer5-11512-3642` · UTC 2026-11-01T12:14:07Z (local 20:14 +08:00)
Unit name reserved: `acc-an5-20261101t121407z-analyzer5-11512-3642.service` → **never created**
(`LoadState=not-found`, `ActiveState=inactive`, no `/sys/fs/cgroup/system.slice/acc-an5*`)

## 1. Source fix (landed before the envelope, as required)

`projects/dsh-compat-platform/packages/analyzer/src/evidence-cli.js`
sha256 `75b0c267e5c889420cacb45820d12b0f8067b49c18e8c0e1994b2cc1103128be`

Defect: `run()` returned `USAGE_EXTRA` for any `args.length > 1`, so
`['--receipt','x.json']` was reported as "extra arguments are not understood"
while `tests/evidence-cli.test.mjs:407` requires "unknown option".

Change (two parts, nothing else touched):

1. new pure predicate `isUnsupportedOption(argument)` =
   `startsWith('-') && !== '-' && !== '--help' && !== '-h'`;
2. that predicate is now evaluated **before** the multi-path arity check, for
   every argv length. `USAGE_OPTION` is emitted for any unsupported dash-prefixed
   argument; genuine multi-path input (`['a.json','b.json']`) has none and still
   falls through to `USAGE_EXTRA`.

Preserved, unchanged in behaviour: single `--help`/`-h` still exit 0 with usage
on stderr and nothing on stdout; `'-'` still yields `USAGE_STDIN`; empty string
still `USAGE_MISSING`; every refusal is exit 2 and returns before `io.readFile`,
so no file is read on any refused argv. `--help`/`-h` were deliberately NOT
treated as unsupported: they are understood options, and
`['--help','x.json']` remains an arity error, not an unknown-option error.

Docs stay accurate: `evidence-cli.md:230` states no-arg/two-arg/`-`/unknown
option → 2, help → 0. No test besides `evidence-cli.test.mjs:407` referenced the
old precedence (repo-wide grep for `unknown option`, `extra arguments`,
`--receipt`). No new test was added — the existing case already covers the fix.

## 2. Launch accounting — **1 launch attempted, FAILED, STOPPED**

Total bounded launches attempted by this worker: **1** (including preflight
errors, exactly as capped). No second attempt was made; the failure was not
self-authorized for retry.

Failure — `runs/20261101T121407Z-analyzer5-11512-3642/host.log` (verbatim):

```
runs/20261101T121407Z-analyzer5-11512-3642/launch.sh: line 7: /root/dsh-ecosystem-spec/experiments/acceptance/runs/lib/common.sh: No such file or directory
runs/20261101T121407Z-analyzer5-11512-3642/launch.sh: line 19: is_uint: command not found
preflight_refused=mem_gate:1299MiB@~2026-11-01T20:12+08:00<1200MiB
```

Root cause: in the generated host script
`ACC=$(cd "$SELF_DIR/.." ; pwd)` resolved to `.../acceptance/runs`, one level
short, so `lib/common.sh` was never sourced. `is_uint` was therefore an unknown
command and the memory-gate test collapsed to "refused". The gate value itself
was fine (**1299 MiB ≥ 1200**, single sample, taken host-side during preflight);
the refusal is a bug in the guard, not a memory condition. `flock` on
`runs/.acceptance.lock` was acquired and released cleanly (lock was free).

Because the abort happened before `systemd-run`, nothing was spent:

- `systemd-run` invocations: **0**; unit created: **no**; `unit.log`: absent;
- Node processes: **0**; `node --test`: **not run**; workload: **not started**;
- envelope observed (memory.max/swap.max/pids.max/cpu.max/Type/RuntimeMaxUSec):
  **<not observed>** — no unit existed to read them from;
- `memory.peak` / subtree peak: **<not applicable>**;
- test outcomes: **unknown** — no assertion in the five files was executed.

## 3. What is verified vs. not verified

Verified statically (no workload): tools present (`systemd-run`, `systemctl`,
`bwrap`, `flock`, `sha256sum`); node `v24.21.0` at the fixed path; cgroup v2 with
`memory.max`/`memory.swap.max`/`pids.max`/`cpu.max`/`memory.peak` present in
service cgroups (root cgroup legitimately has none); all five test files present;
both new scripts pass `bash -n`.

NOT verified: that the fix makes `evidence-cli.test.mjs` pass, and that the
envelope caps hold — both require the launch that was consumed by the preflight
bug. The fix is unproven by execution.

## 4. Frozen inputs (unchanged, for whoever authorizes the next single launch)

| file | sha256 |
| --- | --- |
| analyzer/src/evidence-cli.js | `75b0c267e5c889420cacb45820d12b0f8067b49c18e8c0e1994b2cc1103128be` |
| analyzer/tests/analyze.test.js | `9813109a6e1ec297f511ec97c44c291d98591ac61b7ebbe5213c78b9fac53812` |
| analyzer/tests/cli.test.js | `1e62f3c41ff38c4672ddce7c9df9c78c6fd2253f4037cd19ebe16f5a3dff4732` |
| analyzer/tests/runtime-evidence.test.js | `56ef991f9c9deda553450b216356ca108f05523a9efa299459833685e6359d67` |
| analyzer/tests/evidence-cli.test.mjs | `92414f12081cb5a0f2db645632c44708ab4339e05e1aa46ba588ee5027580674` |
| coexistence/test/orchestrator.test.mjs | `d449091b290248a8074bfbc20f86a5fe55a1adc5575d4c0dd01383dabdda1efb` |
| acceptance/lib/unit-analyzer-tests.sh | `8893836bf035ac04f61997caa6a52392820a76f8aefb7625a9496a49ec1e1d1f` |

Envelope that the payload would have enforced (unchanged, `Type=exec`):
MemoryMax 768M (805306368 B), MemorySwapMax 0, TasksMax 32, CPUQuota 50%
(`cpu.max=50000 100000`), RuntimeMaxSec 120 (120000000 µs, compared via
`common.sh:runtime_span_usec`, accepting `2min`), `NODE_OPTIONS=--max-old-space-size=384`,
bwrap `--ro-bind / / --dev /dev --proc /proc --tmpfs /tmp --unshare-pid
--unshare-net --unshare-ipc --unshare-uts --die-with-parent`, `env -i`, then
`node --test --test-concurrency=1` over exactly the five files above.

## 5. Known one-line defect to correct before any re-authorization

`launch.sh` line 7 must be `ACC=$(CDPATH= cd -- "$SELF_DIR/../.." && pwd)`.
Nothing else in the script is known-bad. Any re-run needs a new unique run dir and
a fresh single MemAvailable sample; this worker did not take it.

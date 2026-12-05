# unit envelope receipt — 2026-11-01T12:07:00Z

Log: `experiments/acceptance/reports/unit-envelope-20261101T120700Z-1.log`
Aborted precursor (caps-only, no Node launch): `experiments/acceptance/reports/unit-envelope-20261101T120633Z-1.log`
Lock: shared `flock` held on `experiments/acceptance/runs/.acceptance.lock` for the whole execution.

## Gate

MemAvailable sampled once before the run: `1760040 kB` (~1719 MiB) ≥ 1200 MiB.

## Envelope (verified before Node)

`systemd-run --service-type=exec --wait --pipe --collect`

| requested | effective |
| --- | --- |
| MemoryMax=768M | `memory.max=805306368` |
| MemorySwapMax=0 | `memory.swap.max=0` |
| TasksMax=32 | `pids.max=32` |
| CPUQuota=50% | `cpu.max=50000 100000` |
| RuntimeMaxSec=120 | `RuntimeMaxUSec` renders `2min` = 120000000 µs |
| type | `Type=exec` |

`ENVELOPE_VERIFIED=yes`. bwrap: `--ro-bind / /`, `--unshare-pid/net/ipc/uts`, `--proc /proc`, `--tmpfs /tmp`, `env -i` with `PATH`, `HOME=/tmp`, `TMPDIR=/tmp`, `NODE_OPTIONS=--max-old-space-size=384`.

## Launch (one only)

`node --test --test-concurrency=1` with 5 explicit targets:

1. `projects/dsh-compat-platform/packages/analyzer/tests/analyze.test.js`
2. `projects/dsh-compat-platform/packages/analyzer/tests/cli.test.js`
3. `projects/dsh-compat-platform/packages/analyzer/tests/runtime-evidence.test.js`
4. `projects/dsh-compat-platform/packages/analyzer/tests/evidence-cli.test.mjs`
5. `experiments/dsh-live-lab/coexistence/test/orchestrator.test.mjs`

`node --check` on all five passed inside the same envelope before the launch.

## Result

- tests 167, pass 166, fail 1, skipped 0, cancelled 0
- node duration 3763 ms; unit service runtime 4.123 s; CPU time 2.066 s
- peak memory `MemoryPeak=62754816` (59.8 MiB) of 805306368, swap peak 0
- `TEST_EXIT=1`, `SYSTEMD_RUN_EXIT=1`

### Failure

`projects/dsh-compat-platform/packages/analyzer/tests/evidence-cli.test.mjs:407` → assertion at `:410`

Expected values to be strictly equal; `false !== true` (`ERR_ASSERTION`, actual `false`, expected `true`).

`assert.equal(result.stderr.includes('unknown option'), true)` after `runInjected(['--receipt', 'x.json'])`.
Line 409 (`code === EVIDENCE_EXIT_CODES.UNUSABLE`) passed; only the stderr wording is absent.

Mechanism, from `src/evidence-cli.js`:
- `:353` `if (args.length > 1) return usageError(io, ERROR_TEXT.USAGE_EXTRA);` runs first,
- `:358` `if (target.startsWith('-')) return usageError(io, ERROR_TEXT.USAGE_OPTION);` is unreachable for two arguments.

`USAGE_EXTRA` (`:92`) is "exactly one receipt path is accepted; extra arguments are not understood." — contains no "unknown option". No source was modified; no rerun.

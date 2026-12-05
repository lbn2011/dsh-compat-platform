# Runtime Evidence — First Attempt (PRE-FLIGHT REFUSED)

**Verdict: NOT RUN.** The execution gate failed before Node was ever invoked. No analyzer
test was executed, so this report contains **no** runtime evidence for the analyzer and
none for `runtime-evidence.test.js`. It is a pre-flight refusal record only.

- Date: 2026-11-01 (Asia/Shanghai)
- Workspace: `/root/dsh-ecosystem-spec`
- Target tests: `projects/dsh-compat-platform/packages/analyzer/tests/*.test.js`
  (`analyze.test.js` 735 lines, `cli.test.js` 286 lines, `runtime-evidence.test.js` 720 lines)
- Machine log: `experiments/acceptance/reports/runtime-evidence-first.log`

## 1. Envelope verification (read BEFORE Node)

A no-Node probe was run under the exact envelope. Effective values read from the unit's own
cgroup path and its transient unit file:

| Property | Required | Observed | Match |
| --- | --- | --- | --- |
| `Type` | `exec` | `exec` | yes |
| `RuntimeMaxSec` | 2 min | `2min` (`RuntimeMaxUSec` = 2min) | yes |
| `memory.max` | 768M | `805306368` (768 MiB) | yes |
| `memory.swap.max` | 0 | `0` | yes |
| `pids.max` | 32 | `32` | yes |
| `cpu.max` | 50% | `50000 100000` (`CPUQuota=50.00%`) | yes |
| sandbox | bwrap ro-bind /, --unshare-pid, --unshare-net, tmpfs /tmp, --die-with-parent | as specified | yes |
| env | `PATH`, `HOME=/tmp`, `NODE_OPTIONS=--max-old-space-size=384` | as specified | yes |

Envelope was **exact**. This part passed.

## 2. Memory gate — FAILED (blocking)

Required: `MemAvailable >= 1200 MiB`. Eight consecutive samples, 1 s apart, on the global
kernel counter:

| sample | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MiB | 1047 | 1011 | 1022 | 1027 | 1023 | 1009 | 1032 | 1010 |

`min=1009 MiB`, `failed_samples=8/8`, `OVERALL=FAIL`.

Host context: `MemTotal` 4013940 kB (~3.8 GiB), `SwapTotal` 4194300 kB, `SwapFree` ~900 MB;
the DSH web service runs in `system.slice/dsh-web.service` with `memory.max = max`.

An earlier ad-hoc probe window showed flapping values (1025–1313 MiB) with one sample above
threshold. That single passing sample was **not** treated as a gate pass — the steady series
above is the record.

## 3. Delivery accounting

- **Assertion totals: none.** Zero tests executed, so there is no pass/fail assertion count.
  This is not a reported `0 passed / 0 failed` run; it is an absence of a run.
- **Exit code of the test suite: N/A.** Node was never launched. Probe blocks exited `0`;
  the transient unit reported `result: success` for the probes only.
- **Peak memory: probe-only**, 2.1M–3.6M (swap 0 B) across probes — no test-process peak exists.
- **Effective caps:** as tabulated in §1.

## 4. What must not be concluded

- Do not read this as "analyzer suite passes" or "fails" — it was never run.
- Do not read the `result: success` lines above as authentication of test behavior; they
  authenticate only the probe units.
- Valid-looking envelope numbers are not evidence of an authenticated run; the run never happened.

## 5. Defects found in my own pre-flight capture

Recorded for honesty; blocks v1–v4 in the log are **not** evidence:

1. `p=/sys/fs/cgroup$u` was fed from `basename`, dropping `.slice` → `No such file or directory`
   for all cgroup keys.
2. `awk` program mangled by nested quoting → empty memory readings.
3. Memory parsing inside a `while`/`for` compound returned empty while the identical
   one-liner worked standalone; the gate was therefore measured on the host counter (the same
   global `MemAvailable`; the probe's own cgroup does not alter it).

## 6. Unblock condition

Re-dispatch when `MemAvailable` is stably ≥ 1200 MiB (e.g. 8 consecutive samples ≥ 1200).
Then run, once, with no retry:

```
node --test --test-concurrency=1 projects/dsh-compat-platform/packages/analyzer/tests/*.test.js
```

inside the envelope of §1, recording assertion totals, exit code, and peak.

## 7. Scope compliance

- Created only this report and its `.log`; no source, test, build, install, server, profile,
  or port-3080 change.
- The unfinished acceptance wrapper was **not** used; this was one standalone explicit envelope.
- No delegation; no background jobs were started.

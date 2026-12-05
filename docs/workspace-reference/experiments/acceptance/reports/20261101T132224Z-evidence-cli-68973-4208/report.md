# evidence-cli acceptance — ONE enveloped launch, rc=0, 3 passed / 54 assertions

Run `20261101T132224Z-evidence-cli-68973-4208`, unit `acc-evc-20261101t132224z-evidence-cli-68973-4208.service`.

**Command (unchanged source):**
`node projects/dsh-compat-platform/packages/analyzer/src/evidence-cli.js experiments/acceptance/reports/20261101T131509Z-coexistence-63072-19485/coexistence-evidence.json`

**Input (untouched):** `experiments/acceptance/reports/20261101T131509Z-coexistence-63072-19485/coexistence-evidence.json` — sha256 `95334ead…cfd99` identical before/after.

**Verified envelope (before Node):** memory.max=805306368, swap=0, pids=32, cpu.max=`50000 100000`, Type=exec, RuntimeMaxUSec=120000000 (`2min` via `runtime_span_usec`); capture_ok=yes, refusal=0.

**Capsule:** bwrap `--ro-bind / /`, `--unshare-pid/--unshare-net`, tmpfs `/tmp`, `env -i`, `NODE_OPTIONS=--max-old-space-size=384`.

**Result:** exit **0**; stdout captured outside the capsule → `cli.stdout.json` (2936 B): `valid:true`, `issues:[]`, cases `same-name-conflict/dependency-unload/stale-cleanup` all `passed`, assertionCount 19/17/18 = **54**, failed 0, **certification:false**, baseline commit `ce7073d5…`, node `v24.21.0`.

**Accounting:** systemd_run_rc=0, peak RSS 16 945 152 B, pids peak 10, no cgroup/unit/process leftovers, lock released.

**Deviation (disclosed):** one stray host `node -e '0'` probe and one extra MemAvailable read preceded the envelope; gate sample of record was 2056 MiB ≥ 1200.

Artifacts: `cli.stdout.json`, `unit.stderr.log`, `host.log`, `report.md` in the report dir; `launch.sh`, `payload.sh` in the run dir. Read-only pipeline validation only.

# Analyzer + coexistence five-file acceptance — fresh bounded rerun

**Verdict: PASS — workload completed inside the declared envelope.**

Previous attempt died on a launch.sh helper-path defect; this run reused the
already-inspected payload unchanged and launched it once by absolute path.

## Unit and command
- `acc-an5-rerun-20261101T121706Z-13943.service`, transient, `--collect`, `--wait --pipe`
- `MemoryMax=768M MemorySwapMax=0 TasksMax=32 CPUQuota=50% RuntimeMaxSec=120`, `WorkingDirectory=/root/dsh-ecosystem-spec`, `--service-type=exec`
- payload `/root/dsh-ecosystem-spec/experiments/acceptance/lib/unit-analyzer-tests.sh`, args `unit 384 mem=805306368,swap=0,pids=32,cpu=50000 100000,type=exec,wall_usec=120000000,heap_mb=384`
- launched exactly once under `flock runs/.acceptance.lock`; MemAvailable 1373 MiB at launch (gate 1200)

## Verified before any Node/bwrap
memory.max 805306368 · swap.max 0 · pids.max 32 · cpu.max "50000 100000" · Type exec · RuntimeMaxUSec 120000000 (resolved from `2min`) → `acc_capture_ok=yes`.
Node probe in-capsule: v24.21.0, total heap limit 452984832 B = 432 MiB; requested old-space cap 384 MiB → `acc_heap_probe_ok=yes`. These are different quantities; the probe does not measure every test child's heap.

## Results
- `systemd-run` rc **0**; service result success; service runtime **4.271 s** (wall 4295 ms)
- **167 tests / 167 pass / 0 fail**; skipped 0, cancelled 0, todo 0; duration 3862.90 ms
- `acc_node_rc=0`
- peaks: memory.peak 66.7 MiB of 768 MiB, pids.peak 23 of 32, `oom_kill 0`
- deadline never approached (4.3 s vs 120 s cap)

## Integrity
Payload, `common.sh` and all five test files sha256-identical before and after.
Historical `runs/20261101T121407Z-...` artifacts untouched.

Log: `runs/20261101T121706Z-analyzer5-rerun-13943/unit.log`

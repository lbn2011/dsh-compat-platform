# admission-evidence acceptance batch (RAN ONCE — FAILED)

STATUS: RAN ONCE — 101 tests, 95 pass, 6 fail. **Not accepted**; no retry, no fix.
Raw evidence: `runs/20261103T171140Z-admission-evidence-batch/`. The text below is
the preparation-time description and remains accurate about the envelope; the
result detail lives in the three `docs/testing/2026-11-04-admission-evidence-batch.md`
records.

One serial `node --test --test-concurrency=1` invocation over four literal test
files, inside one transient systemd unit (`Type=exec`), under the proven
admission/acceptance envelope. One launch, one workload, no retry, no automatic
fix.

## Files

| File | Role |
| --- | --- |
| `payload.sh` | IN-UNIT main process: literal target check → envelope readback → single MemAvailable gate → one bwrap'd `node --test`. Fail-closed (exit 70) before the workload. |
| `run.sh` | Host-side launcher: preflight, active-batch refusal, run dir, hashes before/after, one `systemd-run --wait --pipe --collect`, journal. Never runs node itself. |
| `runs/<UTC>-admission-evidence-batch/` | Created only by an actual run (argv, hashes, unit.log, journal, rc). |

## The four literal targets

```
/root/dsh-ecosystem-spec/projects/dsh-compat-spec/src/test/admission-evidence.test.js
/root/dsh-ecosystem-spec/projects/dsh-compat-platform/packages/analyzer/tests/admission-diagnostics.test.js
/root/dsh-ecosystem-spec/projects/dsh-agent-test-driver/tests/admission-evidence.test.js
/root/dsh-ecosystem-spec/experiments/admission-evidence-integration.test.mjs
```

No glob and no discovery: the set cannot grow or shrink between runs.

## Envelope (same proven shape, new unit)

- `Type=exec`, `MemoryMax=768M`, `MemorySwapMax=0`, `TasksMax=32`,
  `CPUQuota=50%`, `RuntimeMaxSec=120`.
- In-unit readback of `memory.max=805306368`, `swap.max=0`, `pids.max=32`,
  `cpu.max="50000 100000"`, `Type=exec`, `RuntimeMaxUSec` → `120000000` µs before
  any workload; mismatch = refusal.
- One `MemAvailable >= 1200 MiB` sample, no polling.
- Sandbox: `bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp
  --unshare-pid --unshare-net --unshare-ipc --unshare-uts --die-with-parent`,
  `env -i` with `PATH`, `HOME=/tmp`, `TMPDIR=/tmp`,
  `NODE_OPTIONS=--max-old-space-size=384`.
- Host `WorkingDirectory` = this batch directory.

## What the four tests are (and are not)

Read at preparation time: all four are in-memory/static contracts over the three
modules — the driver test injects fake validators, the platform test injects a
test double at the validator boundary, the spec test exercises its own validator,
and the integration test joins the three through their published seams with
explicit static imports. None boots a host runtime, installs, builds, listens on a
socket, or launches the current GUI; the analyzer/driver tests only `readFile`
their own source for shape checks, which the read-only root satisfies.

## Disclosure — one out-of-envelope command (protocol author, not this batch)

Before this batch's files existed, the **protocol author** ran one unrestricted
`node --check src/admission-evidence.js` (dsh-compat-spec), outside the
systemd/bwrap envelope, and self-reported exit 0. Consequences that the final
records MUST state:

- This is **not** a formal acceptance result, and it does not satisfy the
  envelope, the gate, or the readback requirements.
- Records for this batch must **not** claim "no commands were run" about the
  whole lane; they must disclose that out-of-envelope invocation, its self-reported
  exit 0, and that it was not reproduced here.
- Batch preparation itself ran no `node` and no `bash -n`; the only planned
  node invocation is the single in-unit one above.

## Gate to run

Formal execution waits for the Lead's explicit GO after the platform and driver
sources are final. Until then this batch stays NOTRUN; `run.sh` must not be
invoked, and no result may be pre-filled into the three `docs/testing/` drafts.

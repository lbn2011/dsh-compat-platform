# Single-plugin shim experiment (opt-in, unqualified runtime)

This is a research comparison entrypoint, disabled by default. It is not an
installation feature, runtime default, compatibility guarantee or GUI plugin.
The only admitted plugin is the local harmless
[shim-serial-fixture@1.0.0](fixture/package.json), on the installed DSH
`0.2.2-rc.1` and Node `v26.13.1`. There is no arbitrary plugin, host, command,
profile or dependency-directory option. No CTF automation is imported or run.

## Invocation

From the platform repository:

```sh
# Refuses with 70, creates no run and imports no plugin.
bash scripts/shim-experiment/run.sh

# Explicit fixed-target request; still refuses unless every hard gate passes.
bash scripts/shim-experiment/run.sh \
  --enable-experiment --plugin shim-serial-fixture@1.0.0 --host 0.2.2-rc.1

# Control-plane tests only: no DSH, plugin, shim or bwrap execution.
python3 -B -m unittest discover -s scripts/shim-experiment/tests -v
```

[run.sh](run.sh) first reads package metadata. The fixture has exactly one
`engines.dsh` requirement, no peers, dependencies, scripts or exemption. Its
conservative exact-match admission follows the host's engines-before-peers
precedence; it does not claim the fixture was installed into a live profile.
Only after admission does [policy.py](policy.py) enumerate a bounded literal
import closure and hash each code, metadata and Node runtime-library file.
The scanner does not execute JS or promise general module-resolution support.
Missing dependencies cause refusal/import failure, never broader mounts.

## Required execution envelope

The platform [bounded-runner](../bounded-runner/README.md) owns the shared
acceptance lock and a new `shim-experiment-*` systemd task. Its receipt,
InvocationID, task membership, wall limit and controller values must verify
before the workload. The GUI's cgroup is never reused or changed. A missing
system bus is recorded separately from cgroup delegation; this entrypoint has
no delegated-cgroup fallback and refuses without the verified systemd task.

Required aggregate task limits are memory `402653184` bytes, swap `0`, processes
`32`, CPU quota `50000 100000`, and wall time `120` seconds. CPU quota is a task
rate cap; the wall limit bounds the overall run. Each arm also has a 45-second
supervisor deadline. The Node heap cap is `192` MiB and is not a substitute for
cgroup memory accounting.

Each arm uses a separate `bwrap --unshare-all --clearenv --cap-drop ALL` process,
with an empty root, individual read-only file binds, private `/proc`, `/dev`,
`/tmp` and `/work`, and four declared environment variables. No home/profile,
root directory, whole package tree, credentials, host `/run`, socket or writable
host path is mounted. Only exact task-limit files are additionally bound read-only.
[verify-sandbox.mjs](verify-sandbox.mjs) checks mounts, limit origins, task
membership, replacement environment, absent credential paths, network namespace,
loopback-only interfaces, absent IPv4 routes, zero capabilities and no-new-privileges
**before any DSH, driver, fixture or shim import**. The hardcoded namespace
arguments plus these runtime checks are required; unavailable isolation refuses.

## Comparison and evidence

[policy.py](policy.py) joins the off process before launching on; unexpected off
failure stops the pair. Both run inside the runner's exclusive acceptance lock.
There is no global loader hook, GUI/app boot, profile install, service restart,
Fiber patch or event patch.

[arm.mjs](arm.mjs) uses the installed real Cordis context, ToolsService and
NativeToolExecutor. System-prompt plumbing is a no-model stub; tool registration,
policy dispatch and tool execution use the actual installed service and executor.
The invocation driver is imported directly from the kit, not copied. Its Agent
is a synthetic plain `{ ctx }`, not an app-managed Agent. Root registrations and
default native policy run without a complete app's identity, permission hooks,
Agent lifecycle or approval configuration. The allowlist and exact-definition
ownership predicate are fixture admission checks, not a full-host authorization
proof. Native service execution and complete host authorization are separate
claims; the latter is outside this synthetic experiment and remains unverified.

Phases are recorded separately as sandbox, host, import, mount and native-call.
The fixture imports in both arms; off is expected to fail mounting because
`executionMode` is absent, with native-call explicitly `not-reached`. On uses
only the research `mountCompat` service facade. The kit invokes the registered
fixture through `ctx.tools.execute`. The fixture asks for `exclusive` and awaits
two harmless timer/ordinal calls. Assertions require actual native batch results,
`maxParallelToolCalls=1`, one call per batch, `maxActive=1`, and start/end order.
The test verifies a cooperative legacy caller respecting `exclusive`; it does not
claim the shim globally serializes arbitrary concurrent callers.

Fresh evidence goes under platform `docs/testing/runs`: command, admission,
version-bearing metadata and file hashes, exact bwrap argv, limits, raw stdout,
stderr, native batch inputs/results, process statuses and bounded-runner receipts.
Early refusals keep preflight evidence and never fabricate arm outputs.

The implementation run on 2026-11-28 UTC was **refused before plugin import**:
the system bus was unavailable and the cgroup mount read-only, with no qualified
task delegation. Off/on native behavior remains unverified. See the
[test record](../../docs/testing/2026-11-28-single-plugin-shim-experiment.md).

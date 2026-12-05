# Single-plugin shim experiment — implementation and refusal record

Date: 2026-11-28 UTC (2026-11-29 in the local session timezone).
Status: **runtime validation blocked; no compatibility pass**.

The [opt-in entrypoint](../../scripts/shim-experiment/run.sh) and
[experiment contract](../../scripts/shim-experiment/README.md) are implemented.
The executable sample is a fixed, local harmless fixture. No CTF automation,
profile installation, GUI change, service restart, commit or push was performed.

## Fixed inputs and provenance

| Input | Version / revision |
| --- | --- |
| Fixture | `shim-serial-fixture@1.0.0`, exact `engines.dsh=0.2.2-rc.1` |
| Installed host metadata | `@deepseek-ai/dsh@0.2.2-rc.1` |
| Required Node | `v26.13.1`; not started in this validation attempt |
| Kit driver | `dsh-plugin-kit-test-driver@0.1.0-draft.1` |
| Research shim | `@dsh-compat/shim@0.1.0` |
| Platform base | `77530f15ac05afdbc201a36628bebe39bac7217f` plus local changes |
| Kit base | `3d727dee9881c63775fe220b096b9ea468747b53` |
| Specification/research base | `aa94996ee782c27ae29c084262d73e34219c37d1` |

[Raw metadata/revisions](runs/20261128-shim-experiment-implementation/versions.json)
and the [preflight-time file manifest](runs/shim-preflight-UVQtKdAt/manifest.json)
retain source paths and SHA-256 digests. The frozen implementation is separately
identified by the [final source hash list](runs/20261128-shim-experiment-implementation/final-source-sha256.json);
runtime code changes after the last refused preflight are limited to provenance
labels; documentation and evidence-retention rules were finalized separately. The fixed Node binary digest is
`d931c649850ffa7155b8ceffb400dc916ef325866e509cc52ae36e33e8fbb9a9`.
Version evidence comes from metadata and immutable file inspection, not a
successful host launch.

## Commands and observed results

Working directory: the platform repository. The
[final command ledger](runs/20261128-shim-experiment-implementation/final-verification.json)
contains exact argv, exit codes and corresponding stdout/stderr artifact names.

| Check | Observed result |
| --- | --- |
| `python3 -B -m unittest discover -s scripts/shim-experiment/tests -v` | 11 tests, exit 0; control plane only |
| `bash -n scripts/shim-experiment/run.sh` | Exit 0 |
| `bash -n scripts/shim-experiment/payload.sh` | Exit 0 |
| `bash -n scripts/bounded-runner/policy.sh` | Exit 0 |
| Python AST parsing of experiment sources | Exit 0 |
| Recomputed bounded-runner manifest SHA-256 check | Exit 0 |
| New prefix admitted / arbitrary prefix refused | Exit 0 |
| `git diff --check` | Exit 0 |
| `bash scripts/shim-experiment/run.sh` | Exit 70, default disabled |
| Explicit enable with host `0.2.2` | Exit 70, fixed identity refused |
| Explicit enable with fixed plugin and host | Exit 70 after install gate, before plugin import |

Explicit fixed-target command:

```sh
bash scripts/shim-experiment/run.sh \
  --enable-experiment --plugin shim-serial-fixture@1.0.0 --host 0.2.2-rc.1
```

TDD evidence includes the initial
[8-test expected red result](runs/20261128-shim-experiment-implementation/policy-red.log),
then the package-scope metadata
[regression red](runs/20261128-shim-experiment-implementation/metadata-red.log),
and the final [11-test green output](runs/20261128-shim-experiment-implementation/control-tests.stderr).
The metadata regression expanded only the admitted research package scope to
include its own package metadata. It did not introduce a directory bind.
The scheduling tests mock subprocesses; they prove supervisor ordering and
abort-before-spawn behavior, not runtime isolation or native execution.

## Actual admission and isolation findings

The [fixture admission](runs/shim-preflight-UVQtKdAt/installation-gate.json) is accepted:
its exact engine matches the fixed installed host. This is conservative metadata
admission for the synthetic fixture, not installation into a live DSH profile.
The import-closure scan and file hashing run without importing JS.

The [actual environment](runs/shim-preflight-UVQtKdAt/environment.json) cannot
supply the mandatory execution envelope:

- cgroup2 is mounted read-only at `/sys/fs/cgroup`.
- Current membership is `0::/system.slice/dsh-web.service`, the GUI service.
- Its `cpu.max=max 100000`, `memory.max=max`, `memory.swap.max=max`,
  and `pids.max=4652` do not meet the experiment's task limits.
- `systemctl` exits 1 with `Failed to connect to system scope bus via local transport: No data available`.
- No task-owned writable delegated experiment cgroup was supplied or verified.
  The missing manager bus alone is not treated as proof about delegation.

The entrypoint therefore records
[`pluginImported=false`, `armsStarted=0`](runs/shim-preflight-UVQtKdAt/result.json)
and exits 70. It never reuses or alters the GUI service's cgroup. No DSH,
fixture, research shim, kit driver, Node syntax subprocess or bubblewrap workload
was started for the experimental arms. No alternative server was started.

Required task limits remain memory `402653184` bytes, swap `0`, PIDs `32`,
CPU quota `50000 100000`, wall time `120` seconds, and a `192` MiB Node heap.
The implementation requires individual read-only dependency-file mounts, cleared
environment, a fresh disconnected network namespace and task ownership/limits.
The child verifier rechecks these before any dynamic DSH/plugin import.
These are implemented checks, **not measurements from a successful sandbox**.

## Unverified runtime acceptance

The intended pair uses independent off/on processes in sequence under the
platform's exclusive acceptance lock. It separately records import, mount and
native-call phases. Off is expected to import but fail mounting at legacy
`executionMode`; on is expected to return `exclusive`, reuse the kit invocation
driver and run two harmless calls through the installed ToolsService and native
executor. Exact registered definition identity attests fixture ownership.
The passed Agent is only a synthetic plain `{ ctx }`, not a host-managed Agent;
the system-prompt service is also synthetic no-model plumbing. The native
pipeline uses root/default policy without full-app identity, permission hooks,
Agent lifecycle or approval configuration. The kit allowlist and exact-definition
predicate do not demonstrate complete host authorization. That separate claim
remains unverified even if a future synthetic native-call test passes.

Neither expectation was executed. There are no off/on native raw results to
compare, no observed native serial trace, and no validated sandbox mount/network
snapshot. JavaScript syntax/import closure completeness, Cordis lifecycle behavior
and real native execution still require independent verification inside a
qualified fresh task. The fixture tests a cooperative legacy caller respecting
`exclusive`; it does not prove global serialization of arbitrary concurrent calls.

The existing full bounded-runner negative suite was not run: its header requires
a separately authorized bounded run, and this environment lacks the mandatory
task envelope. Only non-workload control checks listed above were performed.

The implementation task must remain blocked/failed for runtime acceptance until
a suitable isolated environment is provided. A future run must retain fresh
raw results and must not relabel this refusal as an execution pass.

## Evidence retention

All original implementation, regression and refusal outputs remain under
platform `docs/testing/runs`. The platform ignore file contains narrow exceptions
for these four fixed records only; future run directories remain ignored by the
existing repository rule. The earlier
[metadata refusal](runs/shim-preflight-T55AN50O/prepare.stderr) and
[first environment refusal](runs/shim-preflight-lUkJtV9S/result.json) are retained
alongside the final [preflight](runs/shim-preflight-UVQtKdAt/result.json).

# Workbench test limits in the DSH sandbox, 2026-11-30

**Defer workbench builds and tests here.** Read-only inspection found no supported task-scoped runner with both a CPU quota and a memory ceiling in this session. The shell shares the GUI service cgroup. Its CPU and memory limits are unlimited, and its cgroup filesystem is mounted read-only. The DSH shell tool exposes a timeout but no CPU or memory controls. No build, test, daemon, container or transient unit was started.

## Current shell evidence

Commands below ran from `/root/dsh-ecosystem-spec`. The socket checks inspected filesystem metadata only.

```console
$ read -r cg < /proc/self/cgroup; printf '%s\n' "$cg"
0::/system.slice/dsh-web.service
$ p=/sys/fs/cgroup${cg#0::}; for f in cpu.max memory.max; do IFS= read -r v < "$p/$f"; printf '%s=%s\n' "$f" "$v"; done
cpu.max=max 100000
memory.max=max
$ findmnt -T /sys/fs/cgroup -no TARGET,FSTYPE,OPTIONS
/sys/fs/cgroup cgroup2 ro,nosuid,nodev,noexec,relatime,nsdelegate,memory_recursiveprot
$ for cmd in systemd-run docker podman bwrap prlimit taskset; do command -v "$cmd" || printf '%s absent\n' "$cmd"; done
/usr/bin/systemd-run
/usr/bin/docker
podman absent
/usr/bin/bwrap
/usr/bin/prlimit
/usr/bin/taskset
$ for s in /run/docker.sock /run/systemd/private; do stat -c '%n %F' "$s"; done
/run/docker.sock socket
/run/systemd/private socket
```

Socket presence grants no authorization to launch work through a host manager. CPU affinity, per-process resource limits, a Node heap cap and namespace isolation do not establish an aggregate CPU quota and memory ceiling for the test process tree.

## Project runner and safe next step

The project’s shared runner creates a task-specific systemd service and checks its effective limits inside the unit before starting a suite. The standard policy specifies 384 MiB memory, no swap, 32 tasks, 50% CPU, 120 seconds, a 192 MiB Node heap and a one-time 800 MiB available-memory gate. Each suite wrapper selects its own workload. [Runner contract](../../scripts/bounded-runner/README.md#L34)

A prior UI suite recorded `memory.max=402653184`, `cpu.max=50000 100000`, a Chrome-specific `pids.max=256`, and 146 passing tests. On November 28 a sandbox preflight recorded the shared service cgroup, no verified task-owned delegation, and zero experimental arms started. Neither record establishes workbench coverage in this session. [UI run](2026-11-19-ui-phase3-5-repair.md#L150) · [Sandbox refusal](2026-11-28-single-plugin-shim-experiment.md#L78)

For now, use static review and mark runtime results pending. On an authorized bounded worker, select a suite wrapper that covers the workbench, run one slice at a time, and require the fresh task’s CPU, memory, swap, PID and runtime readbacks to match the wrapper policy before executing the workload. Preserve the readbacks, test counts and terminal status with that run. If a limit is absent or mismatched, stop before launching the suite.

### Workbench suite selection verified from source

On an authorized worker matching the checkout and Node paths in the [Chrome wrapper](../../scripts/e2-chrome-batch/run.sh), run `bash scripts/e2-chrome-batch/run.sh` from the platform repository. Its [payload](../../scripts/e2-chrome-batch/payload.sh#L124) selects `packages/host/tests/*.test.js` with concurrency 1. This includes `forge.test.js`, `forge-history.test.js`, `forge-upgrade.test.js`, `workbench-route.test.js`, `workbench-ui.test.js`, and `workbench-shim.test.js`. Check the fresh run's TAP log for individual outcomes and skips. Record authenticated browser interaction and importer-scoped activation separately, with their own observations.

The older [host API payload](../../scripts/host-api-batch/payload.sh#L68) rejects any peer dependencies. The [current host manifest](../../packages/host/package.json) declares optional peers, so that historical manifest gate conflicts with this revision. The shell recheck still showed the shared GUI service, `cpu.max=max 100000`, `memory.max=max`, and a read-only cgroup2 mount. Suite selection was inspected statically.

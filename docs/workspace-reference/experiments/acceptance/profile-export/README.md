# profile-export — execution design (PREPARE ONLY)

Status: **design only, no scripts, nothing executed, no execution GO issued.**
Plan: [`2026-11-07-isolated-profile-export-dev-plan.md`](../../../docs/requirements-and-design/2026-11-07-isolated-profile-export-dev-plan.md).
Fixture author: `experiments/profile-export-fixture/` (owned by 032). Observation pure function: owned
by dfdf. This directory will own only the launcher and its evidence.

## 1. What is exercised

The **official already-built CLI**, invoked in its ordinary export mode:

```
/root/dsh-ecosystem-spec/experiments/dsh-live-lab/build-checkout/apps/cli/lib/bin.js
```

`node` is a fixed absolute path, never resolved from `PATH`. Only `--profile <controlled-name>
--dump-config` is used. Explicitly **not** used: `--from-default-profile`, schema export, plugin
installation, production profile discovery, GUI, publishing.

Three scenarios, each with its **own private home**, one launcher each, serial:

| id | fixture intent | what the observation may claim |
|---|---|---|
| `compose` | normal composition of the controlled manifest + patch layer | that export produced these streams under these inputs |
| `skipped` | one bundle that **cannot be resolved** (its package is not found) is skipped, export still exits | that an unresolvable bundle was recorded as skipped **and** that completeness is unknown |
| `unevaluated` | `!!js` text present, not evaluated | that the text appears unevaluated in the rendered output |

## 2. Isolation (reuses the existing acceptance launcher pattern)

- `systemd-run --wait --pipe --collect --unit=profile-export-<run>-<id>`.
- Read-only root; exactly one writable `out/` bind; **tmpfs private home** per scenario; private
  PID/net/IPC/UTS namespaces; `env -i` with a minimal fixed environment (`PATH`, `HOME=<private>`,
  `TMPDIR=<tmpfs>`, and `DSH_HOME` **explicitly bound to that same private home** — never inherited,
  never left to a default that could resolve outside it).
- Shared lock `experiments/acceptance/runs/.acceptance.lock` for the whole serial batch.
- Active-unit preflight over the real family names; fail-closed if unreadable.

### Candidate envelope — **not yet committed as suitable**

| field | candidate | note |
|---|---|---|
| `MemoryMax` | `384M` | carried over from earlier slices, **unproven for this CLI** |
| `MemorySwapMax` | `0` | |
| `TasksMax` | `32` | |
| `CPUQuota` | `50%` | |
| `RuntimeMaxSec` | `120` | export is not a test run; the ceiling may be wrong in either direction |
| node heap | `--max-old-space-size=192` | |
| capacity gate | `800MiB` `MemAvailable` | single sample before launch |

These are placeholders pending evidence. The **384 MiB budget itself is user-approved for a staged
trial**; that approval is not evidence that the CLI fits inside it — **fit remains unproven** until an
export stage actually runs within it. A silent raise is forbidden: if a stage fails on a limit, that
is recorded as an envelope result, not repaired by widening the budget.

## 3. Two separate stages, each with its own GO

1. **`unit`** — the observation pure function and its tests, in isolation. Passing here says nothing
   about the CLI.
2. **`export`** — the three scenario launches above.

Each stage is authorised separately, runs **once**, serially, with **no automatic retry** and no
"retry after a transient failure" path. A failed stage is reported, not re-run.

## 4. Stream capture discipline

`stdout` (YAML) and `stderr` are captured **separately**, each with its own hard cap (suggested
`1 MiB` per stream).

- Reading is **incremental and continuous** from both pipes; neither stream is buffered whole.
- On exceeding a cap the run is **terminated**, and the launcher must then observe the stream's
  `close` and record whether it arrived. Waiting for `close` is **not** proof that no descendants
  remain: it speaks only for the process whose stream it is. Containment of the whole process tree is
  the **outer cgroup/unit terminal state** (unit gone, `MainPID=0`, judged as settled) — that is what
  the launcher checks and records, and a `close` alone is never recorded as "nothing is left running".
- Do **not** rely on `exec` plus `maxBuffer` for the cap. An `exec` cap error is not by itself
  evidence that the child stopped: the error must be followed by an explicit **close confirmation and
  cleanup**, and an error without both is recorded as a capture failure, not as a bounded capture.
  Prefer explicit pipes and explicit termination so the ordering is visible.
- **Capture failure outranks the workload result.** Truncation, a reader error, or a close that never
  arrives is recorded as a capture outcome — it is never "export succeeded with short stderr".

## 5. Evidence recorded

Real `exit` code **and** signal, separately; which cap (if any) fired; the candidate envelope as read
back from the unit; the capacity gate sample; per-file `sha256` of the selected inputs (controlled
fixtures, launcher) before and after; terminal state (`not-found`, `MainPID=0`, judged, no blind
stop); raw artifact paths. Empty `stderr` is recorded as empty, never as completeness.

## 6. Trust boundary and non-claims

This runs the **trusted built CLI and its dependencies** — code the project already executes. It is
**not** a sandbox that makes untrusted code safe, and it is not a defence against a program that reads
secrets or exfiltrates them: read-only root limits writes, not reads.

Not claimed by any observation here: plugin loadability, admission success, dependency satisfaction,
compatibility certification, configuration completeness, layer counts, or any host/global health.
Raw YAML and paths may be sensitive. Keeping artifacts inside `runs/` is **placement, not access
control** — it says where bytes land, not who may read them; file permissions, redaction and any
sharing decision are separate and are not established by this design. No raw payload is a public
diagnostic.

## 7. Blocking items before any script exists

- Fixture layout and canonical names from `experiments/profile-export-fixture/` must be frozen.
- The observation pure function's field set must be frozen before the `export` stage can consume it.
- The candidate envelope must be justified or replaced; "it worked for the test slice" is not
  justification for a CLI invocation.
- A runner must be reviewed **before** the first GO; this document is not that review.

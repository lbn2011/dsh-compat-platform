# Workbench shim evidence · 2026-11-30

**Status.** Desired settings and a fixed experiment request path are implemented in the worktree. Real importer-scoped activation, a host-issued receipt, same-host isolation and disable/reload remain open. No runtime acceptance was run in this session.

## Installed surfaces inspected read-only

Root for the following package paths is `/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/`. Installed host version is `0.2.2-rc.1`.

| Source | Observation |
| --- | --- |
| `dsh-app-boot/lib/index.js:1799–1810,3105–3115` | App boot evaluates the manifest against host compatibility requirements and the profile's exact exemptions. |
| `dsh-app-boot/lib/index.js:4872–4885` | The root include supplies the shared bare-module base to `internal.import(specifier, bareModuleBaseUrl, {})`. |
| `cordis-plugin-loader/lib/index.js:338–352` | The entry tree dispatches to `internal.import(name, this.ctx.baseUrl, {})` or the native import path. |
| `cordis-plugin-loader/lib/index.js:580–592` | An entry imports the plugin namespace before patching its context and invoking `registry.plugin`. Imported ESM bindings have already been resolved at that point. |
| `cordis-plugin-loader/lib/index.js:637–686` | Entry isolation and interception configure Cordis service contexts. |
| `dsh-cordis-host-runner/lib/index.js:953` | The dynamic mount path receives a plugin object and passes a guarded plugin to `group.ctx.plugin`. |

These supported entrypoints expose neither a per-entry resolver for transitive imports nor a verified load result carrying the settings revision and adapter identity. The host extension needed for activation must accept a host-resolved entry identity and an admitted package, establish an importer-specific module context **before linking**, preserve ordinary install and permission checks, and report successful mount or failure with a load generation, host/package versions, adapter and settings revision. It must retire the previous generation on unload. Confirm this with two benign entries sharing the dependency, then disable and reload the target before claiming activation.

The web profile's direct dependencies were inspected via `/root/.dsh/profiles/web/package.json`. A static search of those non-core packages' JS/MJS files (files ≤4 MB, excluding nested dependencies) found no references to `renderToolsSdk`, `jsonSchemaToTs` or `tools.executionMode`. The known historical target `@swimmwatch/dsh-tool-search@1.0.0` is absent from the profile. Its named-import break and exact host engine restriction are documented in [historical evidence](../../../dsh-compat-spec/docs/testing/2026-11-28-real-plugin-shim-pairing.md#L39-L49). The catalog describes this one legacy SDK effect. It does not grant an exemption. No installed real target/control pairing was demonstrated.

## Workbench contract

The authenticated route provides `profileId`, `profileDir`, `rows`, `hostVersion` and the operator configuration `shimExperimentEnabled` and `shimExperimentRoot`. Browser input cannot select the profile, host path, runner or command.

- `shim_list {}` returns resolved-version rows and fixed experiment metadata. Each row contains `pluginId`, `name`, `packageName`, `version`, `hostVersion`, `adapterId` (null without an exact match), `effect`, desired `enabled`, `revision`, `observed: 'unsupported'` and `receipt: null`. The UI should display `当前宿主不支持`.
- `shim_save {pluginId,version,adapterId,expectedRevision,enabled}` requires `persistentIdentityVerified === true` and writes desired intent for a known combination and returns `{plugin}`. A SQLite insert-if-absent or revision-conditional update commits atomically. The key includes profile, entry, package, package version, host version and adapter ID. Unknown entries, stale versions/revisions and unsupported adapters are rejected. The profile-owned store is `.workbench-shim/preferences.sqlite`. Host changes are not applied by this operation.
- `shim_experiment {confirm:true}` requires operator opt-in and `0.2.2-rc.1`. It requests only `shim-serial-fixture@1.0.0`. A refusal/incomplete result includes a reason and available per-arm exit codes. Each arm reports `mount`, `nativeCall` and `outcome` projected from the fixed fixture JSONL. Missing observations stay `unknown`. The off arm requires the recorded expected mount failure and unreached call. The on arm requires exclusive mode, the exact sequential trace and `maxActive: 1`. A completed result requires these two outcomes, successful process exits and pair evidence. Only allowlisted fields reach the response. `evidence` identifies the evidence directory. The provisioned runner root must pass fixed-file, ownership and permission checks before Settings advertises availability. Its shell entrypoints resolve the platform root from their own paths. See [operator provisioning](../../packages/host/README.md#provisioning-the-optional-fixture-experiment). Runtime admission and task limits are verified by the runner.

The [fixed runner](../../scripts/shim-experiment/run.sh#L9-L35) checks its literal arguments, fixture metadata and system manager. The [payload](../../scripts/shim-experiment/payload.sh#L13-L23) must enter a verified separate task before executing either arm. Required hard limits are 402653184 bytes of task memory, zero swap, CPU quota `50000 100000`, 32 processes and 120 seconds wall time. The fixture's isolated mount/native-call results cannot serve as a settings load receipt.

## Verification ledger

- `findmnt -no FSTYPE,OPTIONS /sys/fs/cgroup` returned `cgroup2 ro,nosuid,nodev,noexec,relatime,nsdelegate,memory_recursiveprot`.
- `systemctl is-system-running` returned exit 1 with `Failed to connect to system scope bus via local transport: No data available`. No verified task-level CPU/memory envelope was available. Neither dedicated tests nor fixture workloads started. No CTF plugin was executed. No host installation, exemption, deployment or commit was made.
- `node --check` on both implementation modules and the dedicated test file returned exit 0 for all three. This checks syntax without importing them.
- Written tests cover persistence, revision races, profile isolation, version drift, unsupported controls, disable intent, missing receipt and fixed-experiment refusal. The command awaiting a verified task envelope is `node --test --test-concurrency=1 packages/host/tests/workbench-shim.test.js` from the platform root.
- `bash -n` on both updated runner entrypoints and `git diff --check` returned exit 0. Tests for unstable identity and absent runner provisioning were added but not executed.
- Current SHA-256 fingerprints follow. Earlier runner evidence applies only to the earlier source revision.

| File | SHA-256 |
| --- | --- |
| `shim-experiment.js` | `c8a758b3d2118c242f84ac6716c9c82ef4f2a64d130202ff27337bb4acd1cfdb` |
| `shim.js` | `3e4acb99e4586e687b9c2eca1d452db59bdc29369ac68f8d88c596ad59d32db0` |
| `workbench-shim.test.js` | `e23584bb8acf29b4c355c2247db77cca7138eb8d2d3a357c667776fb3260880b` |
| `scripts/shim-experiment/run.sh` | `aed2f4995ac70a3dc8e651a6a0dc7cf07f41533376f2a3315cadc1d1bbb83fda` |
| `scripts/shim-experiment/payload.sh` | `53af9ddc81b71ae57bf4c5958c812c86d27acf38b227f17bc9c58e14c9e4ba43` |

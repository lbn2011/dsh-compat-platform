# Workbench operation route evidence — 2026-11-30

## Verification status

Test source was written before the implementation. Neither RED nor GREEN ran. The system bus preflight returned `Failed to connect to system scope bus via local transport: No data available`. A dedicated test cgroup with verified CPU quota and memory maximum was unavailable in this session. Live authenticated/unauthenticated browser requests, the installed plugin composition and dispatch integration remain unverified. No install, deploy or commit was performed.

The scoped `git diff --check -- packages/host/src/api.js packages/host/src/index.js packages/host/tests/api.test.js` returned successfully. From the platform root, use `node --test --test-concurrency=1 packages/host/tests/workbench-route.test.js packages/host/tests/api.test.js packages/host/tests/gui.test.js` inside a verified bounded task for the pending tests. The route suite covers a carrier double, an origin refusal, validated request shapes, the body limit, source read errors, package resolution from distinct bases, shim dispatch and disposal. A live carrier acceptance check must independently exercise rejected anonymous and non-owner peers and successful authenticated owner requests.

## Host and operation contract

`POST /api/workbench/operation` takes `application/json` with exactly `{operation,input}`. A 256 KiB cap applies both to declared length and stream consumption. `connection.fetch.register` owns admission and lifecycle. The handler checks the browser origin authority against the admitted Host header. DSH's node bridge uses a synthetic `http://dsh.internal` request URL and preserves physical headers. In installed `@deepseek-ai/dsh-client-connection/lib/types/rpc.d.ts:119–131`, exact routes are accessible only to owner peers after transport trust and authentication. Carrier refusals may precede the handler's JSON envelope. Handler success returns `{ok:true,result}`. Handler errors return `{ok:false,error}` with a closed string code. Both dispatchers accept `(operation,input,context)`.

| Current-profile source | Projection and availability |
|---|---|
| `profileContext.name`, `.dir`, `.installAnchor` | Profile identity and storage root come from the launching host. Missing identity or absolute directory yields `WORKBENCH_PROFILE_UNAVAILABLE`. Archive root is `<profileDir>/compat-workbench/archives`. Host version is read only when the launcher's install anchor names a readable `@deepseek-ai/dsh` manifest. |
| `pluginInventory.list()` | Host entries and optional preset compositions in inventory order. Healthy presets are indexed by ID. Broken preset compositions are omitted. Host rows use profile- and scope-bound loader IDs. Preset display IDs use profile, scope, composition position and module across mount transitions. Duplicate module rows occupy distinct display slots. Display coordinates do not establish persistent identity. Operator declarations require a verified persistent identity. Unmounted conditional enablement is represented as unknown. |
| `pluginManager.listPlugins()` | Host-row fallback when the inventory service is absent. This source has no preset roster. A failed inventory read yields `WORKBENCH_INVENTORY_UNAVAILABLE`. |
| `pluginPackages.packageOf(moduleName,parentURL)` | The loader entry's owning tree supplies host resolution base. Preset resolution uses `agentPresets.inspectCompositions()` only when one retained revision and one module match the inventory row. A root-mounted bare import explicitly flagged `useHostBase` uses the host base. Other imports require their declaring base URL. Missing bases or resolution yield unknown package/version. The shim dispatcher receives only rows with resolved package and version. Dependency, peer and optional maps contain ranges, with non-range specs masked. |
| `workbench.declarations` in operator config | Optional row-ID → declaration object mapping, labelled `operator:workbench.declarations`. Absent keys provide no declaration. Forge resolves the validator. |
| `fiberPhase` | Present phases project as lifecycle observations. The inventory supplies no load-generation receipt or shim activation evidence. |
| Existing conflict service | A successful read supplies `conflictReport`. Absence or failure leaves report evidence unavailable. |
| `workbench.shimExperimentEnabled` | Only exact boolean `true` opts in. The shim dispatcher owns its additional preflight gates. |

Installed sources inspected under the runtime's `node_modules/@deepseek-ai`: `dsh-app-boot/lib/types/profile-context.d.ts:10–29`, `dsh-app-boot/lib/types/profile-resolution/service.d.ts:11–22,54–65`, `dsh-host-plugin-inventory/lib/index.js:121–166`, `dsh-plugin-manager/lib/types/types.d.ts:53–60`, and `dsh-client-connection/lib/index.js:40–49,236–268`. The DSH launcher sets `INSTALL_ANCHOR` to its own package manifest in `lib/profile-boot-e2mS45fC.js:120`.

## Reviewed data boundaries

The shell accepts a missing legacy path and renders independently of envelope availability. The legacy JSON endpoint continues returning a closed 503 refusal. The operation endpoint still requires the owner fetch carrier.

The installed loader generates missing IDs and qualifies nested runtime IDs. Only `pluginManager.listPlugins()` supplies an explicit persistent `patchId` after checking uniqueness, matching module, editable scope and management restrictions (`dsh-plugin-manager/lib/index.js:2098–2115`). The context verifies it against the unique loader owner and local `options.id`. Every other row carries `persistentIdentityVerified:false` and omits `entryId`.

For `audit_configuration`, only a uniquely matched host loader `EntryOptions.config` is available (`cordis-plugin-loader/lib/types/config/entry.d.ts:5–18`). It is a non-enumerable row property used in memory. Baseline serialization excludes it. Presets and ambiguous owners report unavailable. The schema check additionally requires a valid operator declaration, its config schema, and the optional local config-check Hyperjump engine. Engine loading is lazy and performs no install. Raw config and values are excluded from findings. The dedicated test source invokes the actual Forge audit dispatcher and checks both secret redaction and baseline independence.

The preset importer contract is documented in `dsh-agent-preset-registry/lib/types/composition-inventory.d.ts:45–57` and consumed by the installed `dsh-plugin-package-inventory-deepseek/lib/index.js:109–117,143–144`. Duplicate module rows, multiple retained revisions and absent importer evidence yield unknown package/version. Trusted `workbench.shimExperimentRoot` must be absolute to be forwarded. Browser input naming this setting is rejected.

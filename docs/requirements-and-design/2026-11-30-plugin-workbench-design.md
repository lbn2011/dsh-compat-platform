# Embedded plugin workbench design

> Draft for review, 2026-11-30. [Decided] Rewrite the embedded UI, cover all 14 Forge stable tools, use spec results, and provide persistent per-plugin shim configuration plus a separate isolated experiment. Reference: https://github.com/mkiea/dsh-forge (0.1.16 stable feature list). Desktop bridging and unattended upgrades belong to the upstream unreleased scope.

## Current state and proposed approach

|Gap|Current implementation|Required change|
|---|---|---|
|D1 Navigation|`packages/host/src/client.js:35` frames `/compat-diagnostics` inside Settings. `packages/host/src/page.js:294` starts with technical report metadata.|Add a sidebar entry and keep the existing route and Settings entry. Implement one responsive Chinese workbench shared by both.|
|D2 Feature coverage|`packages/host/src/page.js:337` exposes diagnostics, conflict refresh and repair controls.|Map stable features to user tasks and server-side operations. Reuse existing report and approval services.|
|D3 Shim|`scripts/shim-experiment/run.sh:10` accepts an exact fixture and host. `:30` checks the system manager.|Add persistent scoped preferences and a loader integration with runtime receipts. Keep experiments separately invokable.|

Candidate approaches were to embed Forge's standalone report or implement native platform views over existing services. The proposed native approach keeps diagnostics and approved repair in the same authenticated workflow and gives spec findings first-class representations. Pin the reference release and establish a per-operation parity matrix before implementation, including input fixtures, meaningful results, output formats and supported execution modes.

## Screens and operations

Home shows current profile, analysis time, affected plugins, outstanding problems and a primary action `检查插件组合`. A persistent `设置` button opens display preferences and plugin-specific compatibility settings. Small screens use a labelled view selector. Use keyboard-operable controls, visible focus, text status alongside color, light/dark themes and legible empty, stale, busy and error states. Preserve page snapshots, log stream and repair preview/approval/execution.

|View|Stable operations|User outcome|
|---|---|---|
|插件与依赖|`analyze_dependencies`, `visualize_plugins`, `verify_rows`|Explore dependency graph and ranges, view dashboard or text/diagram outputs, inspect a row's static and observed runtime evidence.|
|诊断|`check_conflicts`, `audit_configuration`, `suggest_patch`|Find scope-aware collisions and configuration issues, see affected rows and preview suggested patch text.|
|组合预演|`simulate_combination`, `preset_compare`|Try proposed changes against the current baseline, compare presets and see introduced/resolved findings.|
|快照历史|`archive_snapshot`, `snapshot_history`, `diff_combinations`, `history_stats`|Archive dated composition snapshots, reopen one, compare two and inspect trends. Keep page diagnostic snapshots separately labelled.|
|升级预演|`check_upgrades`, `plan_upgrade`|Inspect registry results, unavailable lookups and projected changes by target version.|

Use the sibling spec declaration schema and validator as the authority for declaration fields and rule outcomes. Show rule, affected field, plain-language consequence and suggested next action. Link raw evidence in an expandable section. Missing declarations, invalid declarations, valid declarations and runtime observations have distinct labels. Each server response identifies the profile, baseline, timestamp and evidence source. Preserve input ordering and scope identities in comparisons. Confine archive I/O to a profile-owned directory with server-issued identifiers. Mutation endpoints use host session authentication, same-origin checks, validation and existing approval where applicable. Registry queries are bounded and tied to a user action.

## Shim controls and evidence

Select an installed plugin by host-resolved identity. Show plugin version, host version, supported adapters, declared effect, and desired versus observed state. Store choices atomically per profile and plugin, bound to package/version and adapter identity. Protect concurrent updates with revision checks. Saving a change indicates `等待下次加载`. On load, match the selected plugin and compatible host, then activate the supported adapter for that plugin alone. A host receipt correlated with this load, config revision and plugin identity allows `已生效`. Revalidate after package changes. Disabling takes effect at the next supported load, clearly reporting the prior active generation until then. Other plugins continue using their normal loader. Retain installation and tool authorization gates.

[Pending engineering investigation] Establish a supported loader seam for importer-scoped adapters. Validate two plugins using the same dependency in the same host with only the selected one adapted, plus disable/reload. If the installed host lacks such a seam, show `当前宿主不支持` and record the required host change. This remains an open delivery criterion until a supported host demonstrates real activation. No global resolver substitution. `运行隔离对照` displays its actual supported target, requests a separately bounded job, and displays both arm outcomes or the exact preflight refusal.

## Acceptance and rollout

Verify each of the 14 operations from UI input through the backend to an expected result and a meaningful error/empty state. Exercise existing repair approval, failed authorization, missing data, offline registries and spec validation. Verify preference persistence and cross-profile isolation, reload and version drift, current-generation receipts, and a denied experiment. Validate keyboard and narrow layout and the authenticated DSH entry. Scope changes to the platform repository unless a documented host integration change is separately authorized. Run heavy tasks serially under verified CPU and memory limits. A delegated recorder writes commands, hashes, limits, outcomes and evidence in the platform testing archive for lead review. Retain distinct records for checks that passed, failed or never ran.

## Builder review decisions

Before UI integration, inventory the pinned Forge release by operation, input, output and execution mode. Identify the authenticated host source for profile and scoped plugin rows, the baseline identifier and observation generation. Trace the isolated job path from authenticated request to enforceable CPU and memory limits. Record any missing backend in the parity matrix.

For persistent shim acceptance, select a benign real plugin with a documented adapter effect and a second plugin using the same dependency. Record the exact plugin, host and adapter versions. Observe the targeted change, the control plugin's original behavior, and disable/reload in the same host. If a host extension is required, document the missing interface and seek authorization for that separate change. Delivery of the complete feature requires real activation evidence.

## Source index

- `packages/host/src/client.js:54` — Settings registration.
- `packages/host/src/page.js:366` — existing conflict controls.
- `packages/host/src/page.js:387` — existing repair controls.
- `scripts/shim-experiment/run.sh:10` — fixed experiment target.
- `../dsh-compat-spec/spec/declaration.schema.json:1` — declaration contract.

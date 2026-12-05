# Forge workbench backend evidence — 2026-11-30

**Status:** 14 dispatcher branches implemented. Syntax checked only. Behavioral, authenticated route, browser, live profile and live registry acceptance remain unexecuted in this backend task.

## Source and licensing

Reference [mkiea/dsh-forge release commit](https://github.com/mkiea/dsh-forge/tree/813445eae5b8a19198098b7f5762f6d1453e8eb4). No `0.1.16` tag was returned. The pinned commit declares `0.1.16` in `package.json` and precedes master `29acf8668b5cf76531dcf074862ec42b6a1b9a9b`. Its [license](https://github.com/mkiea/dsh-forge/blob/813445eae5b8a19198098b7f5762f6d1453e8eb4/LICENSE) is Apache-2.0, SHA-256 `1eb85fc97224598dad1852b5d6483bbcf0aa8608790dcc657a5a2a761ae9c8c6`. The native implementation uses the public feature inventory. No upstream JS, data, graphics or templates were vendored. Platform base `77530f15ac05afdbc201a36628bebe39bac7217f`, sibling spec `aa94996ee782c27ae29c084262d73e34219c37d1`.

Inspection commands (temporary bare clone, no checkout or install):

```sh
git ls-remote https://github.com/mkiea/dsh-forge.git 'refs/tags/*0.1.16*'
git clone -q --bare https://github.com/mkiea/dsh-forge.git /tmp/reference
git --git-dir=/tmp/reference log --oneline -15
git --git-dir=/tmp/reference rev-parse 813445e
git --git-dir=/tmp/reference ls-tree -r --name-only 813445e src
git --git-dir=/tmp/reference show 813445e:package.json
git --git-dir=/tmp/reference show 813445e:LICENSE | sha256sum
git --git-dir=/tmp/reference grep -n 'description:' 813445e -- 'src/*tools*'
```

## Operation matrix

The pinned [tool definitions](https://github.com/mkiea/dsh-forge/tree/813445eae5b8a19198098b7f5762f6d1453e8eb4/src/tools) accept composition files, datasets, or auto-discovery. Here the authenticated host supplies the inventory. Clients select opaque row IDs and issued snapshot IDs. Each row below specifies the native JSON input and observable result. All checks in this table await behavioral execution.

|Operation|Input|Result / error and limits|
|---|---|---|
|`analyze_dependencies`|`{}`|Nodes, directed manifest edges, declared ranges, installed-row versions and shared consumers. Missing metadata listed separately. Missing composed provider does not establish a broken npm installation. No transitive filesystem scan.|
|`visualize_plugins`|`{format?}`|`dashboard`/`json` graph data, `ascii`/`text` rows and dependency lines, script-free `html`, Mermaid or DOT source. Unknown formats or write paths rejected. HTML is a text report. Dashboard rendering belongs to UI.|
|`verify_rows`|`{rowId?}`|Missing, valid or invalid declaration with actual spec issues, including warnings, plus separate host observation when supplied. Unknown row 404. No dynamic imports of plugins or subprocess probes.|
|`check_conflicts`|`{}`|Analyzer rule outcomes grouped by host scope. Candidate ranges are graph metadata only. Author resource scope remains part of the resource tuple. Optional host conflict report returned separately. Absent runtime evidence is null.|
|`audit_configuration`|`{}`|Per-row recognized config field findings, severity, consequence and action. Parsed config omitted from response. `fieldRuleStatus` describes these rules. `schemaCoverage` exposes the separate schema status and reason (configuration-unavailable, no-schema, invalid-declaration, engine-unavailable or a checker outcome). `schemaCheck` contains closed outcomes and counts from config-check when evaluated. Unexposed config is unavailable.|
|`suggest_patch`|`{rowId}`|Preview of an entry-disable mitigation with composition entry ID only, owning scope and reasons. Ambiguous or missing coordinates and rows without actionable findings return null text. No patch execution or approval.|
|`simulate_combination`|`{enable?:id[],disable?:id[]}`|Installed rows selected against the current baseline, introduced/resolved static findings. Reject unknown or contradictory selections. Does not introduce uninstalled packages or accept arbitrary config snippets.|
|`preset_compare`|`{left,right}` where each side is an ordered row ID array or server-supplied preset ID|Named presets preserve original enablement (including conditional and disabled) and preset order. An explicit array simulates enabling its listed rows in the given order. Unknown preset 404. Shipped presets require host-provided membership.|
|`archive_snapshot`|`{label?,dryRun?}`|Atomic creation, UUIDv4, timestamp, profile, baseline, count of static findings and ordered row summaries. Dry run writes nothing. 64 records/hashed profile, 256 KiB/record. Full archive fails with 503 and preserves older entries.|
|`snapshot_history`|`{}` or `{id}`|Newest-first metadata or reopen exact record in current profile. Empty list for fresh profile, 404 for unknown issued ID, 400 for invalid ID, 503 for corrupt records.|
|`diff_combinations`|`{fromId?,toId}`|Ordered added, removed and changed rows with verified persistent identity. `identityUncertain.before` and `.after` preserve unverified rows and potentially overlapping verified rows (matching key, or unmatched in the same scope/name bucket). Older records without the flag read as unverified. Omit `fromId` for live-to-archive comparison. Snapshots exclude config values so config-only changes are not reported.|
|`history_stats`|`{}`|Oldest-first row, enabled, conditional/unknown and static finding counts, including a scope breakdown. Fresh archive returns zero points.|
|`check_upgrades`|`{rowIds?:id[]}`|At most 12 scoped rows with deduplicated fixed-origin npm `/latest` requests, 3.5s deadline and 256 KiB limit per response. Newer/current/ahead/unavailable plus omitted count. An offline lookup returns unavailable.|
|`plan_upgrade`|`{rowId,targetVersion}`|One version projection with same-scope consumer before/after range checks. Exact version runs offline, literal `latest` uses bounded registry. Unsupported ranges or host constraints stay unknown. No package acquisition or installability claim.|

## Authenticated route integration

Call named `dispatchForgeOperation(operation, input, context)` in `packages/host/src/workbench/forge.js`. Supply server-owned `profileId` and `rows` from the current composition. Each row requires unique `id`, `name`, `scope`, `enabled` (`true`, `false`, or `null` for conditional). Supply `version` as a string or explicit `null`. Supply `persistentIdentityVerified: true` only for rows with proven durable identity. Optional fields are `packageName`, `entryId` (actual entry in owning composition scope), parsed `config`, spec `declaration`, a sanitized host `observation` and manifest maps `dependencies`, `peerDependencies`, `optionalDependencies`. An unavailable declaration is omitted. Explicit invalid JSON values are handed to the spec validator. Row scope and resource scope have different meanings.

Optional context fields: `baselineId` (defaults to hash of ordered profile/rows), `evidenceSource`, `hostVersion`, absolute host-owned `archiveRoot`, `presets` (record of ordered row ID arrays), `availableCapabilities` (explicit array, omit if unknown), `conflictReport` (already sanitized host claims and conflicts), `validateDeclaration` (trusted spec implementation), `configEngine` (trusted `check` API), `fetchRegistry` (fetch-compatible). Spec fallback resolves `dsh-compat-spec` then the sibling checkout. Analyzer fallback resolves `dsh-compat-platform` then local analyzer source. The config checker resolves `@dsh-compat/config-check` from its public entry point, then local config-check source. No third-party installation needed for basic range projections. The route owns authentication, origin, body size and sanitizing host runtime observations. Never accept these context fields from the request body.

Response `{operation,profileId,baselineId,timestamp,evidenceSource,data}`. Classified request/service errors expose `.statusCode` and `.code`. Handle unexpected faults as closed generic 500s. Network access occurs on explicit registry operation requests. Archive directories must be host-owned with trusted ancestors and support hard links.

## Verification record

The three focused test files were authored before their corresponding implementations. Assertions include two host scopes, missing and warning-only declarations, offline registry, conditional provider, invalid scoped identity, config redaction, concurrent archive writers, cross-profile reopening and hostile IDs. Tests and full build/install were **not run**. No verified per-task CPU + memory lane was available. `systemctl is-system-running` reported `Failed to connect to system scope bus via local transport: No data available`. Parent recorder confirmed refusal. No RED/GREEN, performance or deployment claim. No commits.

`node --check` completed successfully for all seven files with Node `v26.13.1` using this command from the platform root:

```sh
for f in packages/host/src/workbench/forge*.js packages/host/tests/forge*.test.js; do node --check "$f" || exit; sha256sum "$f"; done
```

```text
1e114e08ba64bd74066fa75e4aac3c11e59b27b09f32e7454d139abe7cea19ef  forge-analysis.js
9ffb7a43aba4ad59585f73c1285014769ec0c170697983531a4eed6fade00f12  forge-history.js
2be4aa85521ef7b2e5746b731dd57f489542662633f172c334ad5a62a8a72e07  forge.js
6d9549c864235fca4ffe390e083a39ebe01fc44554f1247c8d59ec472019c491  forge-upgrade.js
e70abc77132c47aa7cf10b98c19f353258a6ecca3a09a742da5313b2608760aa  forge-history.test.js
e980eff583b1513343fb434c4c9468a4e382f0731407237a221a09e9a9f07c1d  forge.test.js
143f5045fbe162f43e8b9d7a7375fbb3ff648846aa4658e997def75b8eeab516  forge-upgrade.test.js
```

Review regression coverage includes ordinary npm dependencies, optional utilities, mutually exclusive presets, same-scope candidate version mismatches, false disable suggestions and configuration engine errors. Every manifest graph edge identifies importer resolution as `unverified`. Missing candidates and range mismatches stay outside the conflict and patch pipelines. The syntax checks above were repeated following these changes. Behavioral execution remains pending.

# Read-only snapshot comparison development plan

Date: 2026-11-06; acceptance updated 2026-11-07. Status: implemented and bounded acceptance passed: snapshot 41/41 and CLI 36/36, zero failed/skipped/cancelled tests, both workload exits and batch exit 0. Historical failures remain preserved.

> [Decided — user, 2026-11-06] Compare explicitly supplied before/after combined reports, read-only. No host scanning, configuration changes or GUI expansion.
> [Decided — implementation contract] Start with channel-level structural comparison, not finding-level resolution or entity matching. Existing report and CLI contracts remain unchanged.
> [Verified — bounded execution] Two serial targets passed on the selected inputs recorded in the final acceptance report. Publication and stable protocol status remain outside this slice.

## 1. Current state

`buildCombinedReport()` emits five envelope fields and three independent channels. It deliberately reports `certification: false` and `correlation: 'not-established'`; a source alias is not an authenticated entity identifier. Its exit-code helper checks outcomes rather than validating a complete serialized snapshot, so it cannot serve as the new input validator.

The existing CLI also emits valid failure channels containing codes such as `INPUT_READ_FAILED`. Restricting issues to the four library wrapper codes would incorrectly reject these reports. The bounded file reader already provides regular-file checks, a 1 MiB limit and strict UTF-8 decoding.

## 2. Gaps and solution

| Gap | Current | Required |
|---|---|---|
| D1 | No before/after entry | Pure comparison library and explicit two-file CLI |
| D2 | Outcome-only exit helper | Independent closed-envelope validation before comparison |
| D3 | Missing evidence could resemble improvement | Incomparable status for absent/invalid/error channels; never infer resolution |
| D4 | Same alias could imply identity | Preserve unestablished correlation; source change is only a field change |
| D5 | Nested output may vary without outcome changes | Compare bounded JSON structure without duplicating nested evidence schemas |

## 3. Library contract

New `compareCombinedReports(before, after)` in analyzer `src/snapshot-diff.js`, with sibling declarations. Inputs are parsed JSON snapshots, not raw declaration or evidence documents. It neither calls validators nor re-runs analysis.

Output fields:

- `diffVersion: 'combined-report-diff/0.1-draft.1'`.
- `valid`, `certification: false`, `correlation: 'not-established'`.
- `issues`: fixed safe `{ side, code, path }` records. Paths never interpolate arbitrary keys or values.
- `channels`: null on invalid input; otherwise exactly `static`, `runtime`, `admission`.
- `limitationsChanged`: null on invalid input; otherwise structural equality of the two top-level limitation arrays determines this boolean.
- `limitations`: fixed comparison limitations, including structural-only inspection, no nested semantic validation, no authentication/correlation and missing evidence not implying resolution.

Each valid channel comparison contains `comparison` (`unchanged`, `changed`, `incomparable`), `changedFields` in fixed order (`state`, `source`, `outcome`, `issues`, `result`), and before/after summaries containing only `state` and `outcome`. Do not echo source values or nested payloads.

Both sides must be provided, have `clear` or `attention` outcomes and non-null plain-record results to be structurally comparable. Otherwise the channel is incomparable even when its recorded fields are equal; field changes are still listed. For comparable channels, any changed field yields `changed`, otherwise `unchanged`. This is not an entity comparison, health transition or proof of repair. No `resolved`, `improved` or `degraded` fields.

Object key order is ignored; array order is preserved, including issues and limitations. Full result values participate structurally: comparing only result types would miss changed observations. No finding matching, cross-lane merging or timestamps are invented.

### Input validation

Validate the exact five-field combined-report envelope and exact three channel names against the current `COMBINED_REPORT_VERSION`. Certification and correlation literals must match. Each channel has exactly `state`, `source`, `outcome`, `result`, `issues`.

- Absent: source/result null, outcome unknown, issues empty.
- Provided: outcome clear/attention/invalid/error; source null or nonempty already-trimmed alias of at most 128 UTF-16 units; issues are exact `{ code: nonempty string }` records without a code vocabulary whitelist.
- Clear/attention require a valid non-null source and plain-record result. Invalid/error may carry null or plain-record results.
- Top-level limitations are arrays of nonempty strings; comparison does not require the builder's current fixed list.

Check JSON structure before further access: root depth 0, maximum depth 64, 100000 value nodes per snapshot, and 2097152 cumulative UTF-16 units across keys and string values. Refuse rather than truncate. Reject accessors without invoking them, symbols, non-enumerable data, sparse arrays, extra array properties, cycles, non-finite numbers and non-plain objects; allow null-prototype records. These budgets are not hard memory isolation. Proxy traps are outside the parsed-JSON boundary. Do not mutate or freeze borrowed inputs.

`snapshotDiffExitCode(result)` maps invalid to 2, any change/incomparability or changed limitations to 1, otherwise 0. Zero means unchanged comparable structures, not healthy plugins. Invalid helper API calls use a fixed safe TypeError.

## 4. CLI contract

New `dsh-compat-compare`, implemented by `src/compare-cli.js`, exports async `main(argv, io)`. Require `--before FILE --after FILE`, each exactly once; allow standalone `--help`. Reject stdin, positional arguments, unknown/duplicate flags and empty values. No validator import, environment fallback, output-file option or plugin loading.

Attempt both fixed-order reads using `readEvidenceFile`, then parse. Any read or parse failure prevents comparison; read failure takes precedence over parse failure. Emit fixed safe JSON errors and no supplied paths or exception messages. For structurally invalid snapshots, emit the library's invalid result. Valid results are emitted unchanged.

Exit codes: 0 unchanged comparable structures; 1 change or incomparability; 2 structurally unusable snapshot; 3 usage/read/JSON failure; 5 internal/serialization/output failure. Output failure wins. Await synchronous or asynchronous injected sinks; test stream error/callback races and falsy thrown values. Default entry detection must work through symlinks without altering existing CLI modules.

## 5. Delivery and verification

Parallel code-only authors own the comparison library/types/tests and CLI/tests in disjoint scopes. Lead owns package exposure, documentation and contract review. Add dedicated subpaths/bin without changing root exports or the existing test glob. All new tests remain NOT RUN until reviewed and admitted to the single bounded execution queue.

Cover actual builder JSON round trips, legitimate CLI failure channels, absent and invalid transitions, changed nested results, reordered keys versus arrays, version/shape refusal, resource budgets, getters, source labels and input immutability. CLI tests cover strict flags, both reads before comparison, actual bounded-reader failures, default comparison, output errors and no implicit module loading. Missing implementation imports must fail, not skip.

The most recently approved lightweight reference is separate serial units with 384 MiB memory, swap 0, CPU 50%, 32 tasks, Type=exec, 120 seconds, old-space 192 MiB and one 800 MiB availability gate. Any execution must have verified limits, an approved one-shot runner, shared lock, selected input hashes and repository records. Stop on refusal/failure; do not automatically retry or raise limits. This document alone does not launch a workload.

## 6. Risks and mitigations

- Fabricated snapshots: validate structure but always retain no-authentication/no-certification limitations.
- Outcome contradicts nested data: do not claim semantic validation; compare the recorded structure only.
- False resolution from missing evidence: incomparable, never resolved.
- Excessive data: bounded JSON traversal and bounded CLI reads, plus external execution caps.
- Disclosure: emit field names and fixed errors rather than arbitrary source/payload content; CLI remains a file reader, not a confidentiality sandbox.
- Schema drift: reject unknown report versions; preserve old APIs and add explicit tests.

## 7. Pending

The first batch measured snapshot 40/41 (an expected-key ordering error); the second passed snapshot 41/41 but the CLI test module failed to parse (a residual brace). The third CLI launch reached its 120-second ceiling without a complete summary. Source review found concurrent writes could overwrite the pending sink token; the implementation now refuses the second in-flight write without disturbing the first. The fourth batch passed snapshot 41/41 and completed CLI 34/36. Both remaining failures were in tests advertised as real-reader cases that still retained a throwing readFile stub; other refusal cases in that block therefore did not establish real-reader behavior. After the test-only injection corrections, the fifth batch passed snapshot 41/41 and CLI 36/36 with complete TAP summaries and exit 0. The [final repository record](<../../projects/dsh-compat-platform/docs/testing/2026-11-07-snapshot-compare-unit-split-recheck-4.md>) identifies raw run `20261106T163553Z-snapshot-compare-unit-split-489359-18294`. Both units verified 384 MiB/swap 0/32 tasks/CPU 50%/120 seconds, old-space 192 MiB, and a single 819200 KiB availability gate; 20 selected file hashes matched before/after, not a dependency-closure proof. Both terminal checks found no remaining unit process. All earlier failures and the timeout remain preserved. Detailed finding-level comparison, baseline/entity correlation, native GUI, repair and publication are deferred.

## Appendix A. Source references

| Context | Reference |
|---|---|
| Report envelope and construction | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:496-516` — `buildCombinedReport` |
| Outcome helper, not input validation | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:534-550` — `combinedReportExitCode` |
| CLI-specific failure issues | `projects/dsh-compat-platform/packages/analyzer/src/combined-cli.js:311-318` — `failedLane` |
| Bounded regular-file reader | `projects/dsh-compat-platform/packages/analyzer/src/evidence-cli.js:182-243` — `readEvidenceFile` |
| Package exposure | `projects/dsh-compat-platform/packages/analyzer/package.json:12-32` |

Documentation template resource access was denied with `PATH_RESTRICTED`, `retry=never`; no alternate access was attempted. This document follows the loaded skill's explicit current-state/gap/solution/decision/risk/reference requirements.

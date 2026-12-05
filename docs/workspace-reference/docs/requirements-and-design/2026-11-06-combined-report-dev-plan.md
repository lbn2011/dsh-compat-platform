# Read-only combined report development plan

Date: 2026-11-06. Status: bounded split acceptance passed: report 34/34, CLI 40/40, integration 11/11; Lead reviewed raw TAP and batch records. Prior 75/83 failure and capacity refusals remain preserved.

## 1. Objective and decisions

[Decided] Add a pure report library and a local stdout-only CLI. Accept explicitly supplied static declarations, coexistence evidence and admission evidence. Preserve existing APIs, schemas and CLI exit codes. No GUI, host discovery, configuration writes, repair, install or publication.

The user selected library plus local CLI. The detailed interface below is an implementation contract, not a ratified protocol.

## 2. Current implementation and gap

The analyzer already exposes static `analyze`, runtime `summarizeRuntimeEvidence` and admission `diagnoseAdmissionEvidence`. Their results and exit-code meanings differ. A caller currently assembles them manually. The new layer must preserve each lane's evidence and limitations, not equate declaration claims with runtime observations.

Sources: [static analyzer](<../../projects/dsh-compat-platform/packages/analyzer/src/analyze.js>), [runtime evidence](<../../projects/dsh-compat-platform/packages/analyzer/src/runtime-evidence.js>), [admission diagnostics](<../../projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js>), [bounded reader](<../../projects/dsh-compat-platform/packages/analyzer/src/evidence-cli.js>).

## 3. Library contract

`buildCombinedReport(input, options = {})` accepts at least one own `static`, `runtime` or `admission` input. Each is exactly `{ source, document }`. Source is a nonempty trimmed public alias, at most 128 characters; identical aliases do not establish identity. A present null document is invalid input, not an absent lane.

Options are explicit `validateDeclaration` and `validateAdmissionEvidence` functions for their respective lanes. Runtime validation uses the existing built-in implementation. Missing validators fail only their own lane.

The result has `reportVersion: 'combined-report/0.1-draft.1'`, `certification: false`, `correlation: 'not-established'`, fixed `channels` and fixed limitations. An absent channel has state `absent`, source null, outcome `unknown`, result null and empty issues. Provided channels carry outcome `clear`, `attention`, `invalid` or `error`, the original lane result when available and fixed wrapper issue codes. There is no global compatibility verdict, score, cross-run merge or failure cancellation.

Static incomplete analysis is invalid; completed error findings require attention. Runtime failed/not-run cases require attention. Admission failed/not-run/unknown coverage requires attention; expected refusal alone does not. Existing static validator-contract normalization stays unchanged; do not parse diagnostic prose to reclassify it.

`combinedReportExitCode(report)` uses error 4, invalid 2, attention or absent 1, otherwise 0, in that precedence. Zero describes supplied report processing, not certification. Top-level malformed API envelopes throw a fixed TypeError. Parsed JSON and trusted validator functions are the supported boundary; this is not protection against malicious JavaScript objects or Proxy traps. Do not mutate or freeze caller-owned objects.

## 4. CLI contract

New entry: `dsh-compat-report`. Flags: `--static FILE`, `--runtime FILE`, `--admission FILE`, each at most once and at least one required. `--declaration-validator MODULE` is required only with static input; `--admission-validator MODULE` only with admission input. Export names are fixed. No positional inputs, stdin, environment defaults, `--out`, scans or capability inference.

Read and parse all supplied files before importing selected validators. Reuse the bounded regular-file reader: 1 MiB per file and strict UTF-8. A read/parse/load failure preserves other channels; even all-file failure produces the report envelope where output is still possible. Public source aliases are fixed slot names rather than file paths. Selected validator modules and dependencies execute trusted code with process privileges; stdout and filesystem purity cannot be guaranteed against their side effects.

New CLI codes: 0 clear all three channels; 1 attention/absent; 2 invalid input (including unreadable files or invalid JSON, recorded per channel); 3 usage or validator module load failure; 4 lane execution/validator error; 5 internal/serialization/output failure. Precedence: 5 > 3 > 4 > 2 > 1 > 0. Preserve older CLI tables. Diagnostics from this wrapper do not echo arbitrary exception messages. Original lane payloads can contain caller-supplied content and are not sanitized publication artifacts.

## 5. Implementation boundaries

Parallel ds authors own new report library/types/tests and CLI/tests respectively. Lead owns package exposure, documentation and review. Add dedicated subpath exports and the new bin without changing existing root exports or the old test script. Its existing `*.test.js` glob does not cover `.mjs`; acceptance therefore uses a literal reviewed file list and never claims `npm test` covers this batch.

## 6. Acceptance and execution gate

Before execution, review both modules, types, package entries and tests. Check partial failures, absent versus null, three-lane coexistence, expected refusal, malformed/async/throwing validators, unchanged input objects, module URLs, bounded UTF-8 reads and output failure. Exercise actual existing lane implementations, not only mocked combined reports.

The first workload execution completed with 75/83 tests passing and eight failures; the preceding three attempts were capacity refusals, not test runs. The [failed workload record](<../../projects/dsh-compat-platform/docs/testing/2026-11-06-combined-report-unit-recheck-3.md>) is preserved. Static review identified a file-URL resolution defect and inconsistent test fixtures; corrections are pending recheck, not accepted yet. Any authorized sole executor must use the established serial envelope: 768 MiB memory, zero swap, 32 tasks, CPU 50%, Type=exec, 120 seconds, Node old-space 384 MiB, one available-memory gate of 1200 MiB, shared lock, read-only root and private network/PID namespace with narrowly scoped output. No automatic retries or increases. Preserve failures, raw output, exit codes, measured limits, selected hashes and exact test scope in a platform repository record. No production GUI or home changes.

### Approved split recheck (2026-11-06)

After the corrected-byte recheck was refused before Node started, the user approved a separate split entry, static review, and then one serial acceptance batch. Preserve the old entry and all its records unchanged.

- Fixed order: report library test, CLI test, integration test; one shared acceptance lock held across the whole batch.
- Each unit: 384 MiB memory hard limit, no swap, 32 tasks, CPU 50%, Type=exec, 120 seconds, Node old-space 192 MiB, one MemAvailable gate of 800 MiB. These are approved experimental limits, not a demonstrated fit.
- Compare each unit's before/after selected input hashes against one exclusive initial batch snapshot. This selected witness is not a dependency closure.
- Stop on the first refusal, failure, incomplete evidence or drift; later units remain not-run. No polling, automatic retry or limit increase.
- Each passing unit requires a complete nonempty TAP summary, all tests passing, no skipped/cancelled/todo cases, successful process exit and confirmed terminal state. Accept the batch only when all three pass.
- Preserve started-workload resource failures separately from preflight refusals. Exit codes 134/137 alone do not establish OOM; retain cgroup events and raw logs without hiding any test results. No arbitrary peak-percentage acceptance threshold.
- The earlier runner already used test concurrency 1. The split changes unit/process boundaries and memory settings; it is not a fix for previously parallel test execution, and its counts are a distinct acceptance scope.

One invocation completed with all three targets green (34/34, 40/40, 11/11), zero skipped/cancelled/todo tests, and batch acceptance exit 0. Each unit read back memory.max=402653184, swap=0, pids=32, CPU quota 50000/100000 and resolved runtime=120000000 microseconds; each terminal query reported not-found with PID 0. The 17 selected input hashes matched the batch snapshot before and after each target; this is not a dependency closure. The [repository record](<../../projects/dsh-compat-platform/docs/testing/2026-11-06-combined-report-unit-split.md>) retains raw evidence links and process deviations. This verifies the selected library/CLI/integration tests, not a real host or installation.

## 7. Risks and mitigations

- Unrelated inputs may look mutually supporting: always mark correlation not established and retain lane boundaries.
- Missing evidence may look successful: absent is unknown and exit 1.
- A lane failure may suppress useful evidence: isolate lane processing and preserve partial reports.
- Custom validators may execute arbitrary code: require explicit modules, read inputs first, document trust and avoid sandbox claims.
- Counts may inflate verification: report the actual selected suite, not historical totals or whole-host certification.
- New output may drift from protocol rules: call existing validators and diagnostics; do not copy their catalogs.

## 8. Pending

Implementation, static review, minimal source/test repairs and package subpath/bin integration are complete. The original entry has five recorded attempts: three capacity refusals, one executed failure (75/83 passing), and a corrected-byte capacity refusal before Node started. Refusals are neither test passes nor test failures. The separate split batch completed successfully and Lead reviewed its raw TAP, per-target statuses and batch verdict; bounded acceptance for this slice is complete. See the [initial record](<../../projects/dsh-compat-platform/docs/testing/2026-11-06-combined-report-unit.md>) and [split record](<../../projects/dsh-compat-platform/docs/testing/2026-11-06-combined-report-unit-split.md>). Release naming, stable report standardization, cross-version support and GUI integration are outside this slice.

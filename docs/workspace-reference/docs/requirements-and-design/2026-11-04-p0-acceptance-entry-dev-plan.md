# P0 — reusable acceptance and explicit evidence command

Date: 2026-11-04. Updated: 2026-11-05. Status: P0 library and read-only command slice accepted after bounded recheck (66/66); no new live-host or packaged-install acceptance.

> [Decided] User approved the recommended roadmap, starting with P0 only. Provide reusable library surfaces and a thin local command; no production GUI, host boot by default, repair, installation, publication or permission expansion.
> [Decided] Parallel disjoint code ownership; one bounded execution queue. Execution agents write repository records and Lead reviews raw evidence.

## 1. Current state

The existing driver projector accepts explicitly evaluated input. The canonical protocol exports CASE_CATALOG, including expectedOutcome and assertionIds (`projects/dsh-compat-spec/src/admission-evidence.js:184-199`). The platform already diagnoses canonical admission evidence, with distinct failed/refused/not-run/unknown findings (`projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js:92-120`). These are not host health certificates.

The experimental run loop includes host defaults and machine-specific dependencies. Moving the whole loop into a public library would couple pure consumption to Loader and local paths. Keep its actual teardown gates; they are not redundant with document validation.

## 2. Gaps and implementation

| Gap | Implementation |
|---|---|
| D1 No importable host-free acceptance helper | Driver `./acceptance` exporting `judgeAdmissionAcceptance(document,{catalog,caseSet='required'})` |
| D2 Projector reachable only by source path | Driver `./admission-evidence` typed subpath; preserve root host plugin |
| D3 Admission diagnostics lack explicit command | Platform `admission-cli.js`, `dsh-compat-admission` bin and typed diagnostics export |
| D4 Stale descriptions and missing user-facing evidence | Update affected documentation and add bounded test records |

## 3. Frozen contracts

### Driver

Already canonical-validated document + explicitly injected catalog -> frozen `{accepted,failures:[{code,caseId?}],caseSet}`. Case sets are `required|all`, deliberately independent of fixture `required-4|all-8`. Expected outcome `refusal` maps to `refused`; `completion` maps to `passed`. Selected cases need exact assertion IDs and literal true values. Unknown/duplicate cases fail. Known optional cases in required mode are not judged or claimed covered. Invalid configuration throws TypeError; parsed JSON defects produce failures. Accessors/Proxies are outside this data contract. No imports of host, filesystem or sibling repositories, and no mutation/freezing of caller input. Test-only catalog imports may cross repositories; this is not standalone packaging proof.

### Platform command

`dsh-compat-admission --validator <module> [--export <name>] <document.json>`; default export name `validateAdmissionEvidence`. Exactly one explicit regular input file, bounded strict UTF-8 read, no stdin/default scan/environment fallback, no output-file mutation. Stdout is the existing diagnostic result, without added baseline reflection. Explicit validator loading executes trusted module code and dependencies: this is not a sandbox or a universal no-code-execution command.

Exit codes: 0 valid with no failed/not-run/unknown coverage; 1 valid with those findings; 2 canonical validation rejection; 3 usage/input/JSON/module loading failure; 4 wrapper validator throw/async/malformed/inconsistent result; 5 unexpected internal/output failure. Expected refusal alone is informational and exits 0. Canonical and wrapper issue codes must be read from existing implementation, not invented.

## 4. Ownership and verification sequence

- Driver author: `src/acceptance.js`, `.d.ts`, `tests/acceptance.test.js`, package exports.
- Platform author: CLI, tests, package exports/bin, index and relevant README.
- Lead: shared contract, source review, integration scope and acceptance.
- Future sole executor: literal selected tests in a new runner and per-repository records. No execution authorized until inputs freeze.

First test source review found contradictory never-throws wording and sparse catalog array acceptance. Correction required before execution. Driver author disclosed two forbidden read-only shell inspections during code-only work; retain this process deviation in records, do not count them as verification.

## 5. Acceptance and limits

1. Pure helper tests cover injected actual and synthetic catalogs, expected refusal, failures, missing/duplicate/unknown assertions, sparse catalog rejection and no mutation.
2. CLI tests cover explicit dependency loading, bounded file handling, exit table, safe failures, deterministic output for a deterministic validator and inert import.
3. Caller-owned integration consumes a previously accepted explicit document through the new interfaces; do not silently accept a run wrapper as the canonical document.
4. Review an isolated live-wrapper integration separately before any new Loader run. Preserve historical accepted runs and failures; do not rerun whole historical matrices for documentation changes.
5. Runtime reference limits: systemd Type=exec, MemoryMax768M, swap0, Tasks32, CPU50%, timeout120s, Node old-space384MiB, one MemAvailable gate1200MiB, shared lock and bwrap isolation. No automatic retries or cap increases.

## 6. Risks and pending work

- Valid evidence is not real host success: keep Loader teardown/source-review gates outside the pure helper.
- Injected code may be hostile: explicit trusted-module warning and no authority expansion; do not claim sandboxing.
- Catalog schema evolution: no copied case IDs, but semantic compatibility still requires review.
- Packaging false confidence: current test-only sibling imports and private local dependencies are not published-consumer proof.
- [Decided, 2026-11-05] This slice verifies the host-free library, read-only command and historical-evidence consumer; no live-wrapper changes were made, so a fresh Loader run would not verify a changed host path. Live-wrapper reuse and packed-consumer installation remain separate future work.

## 7. Recorded acceptance

The first bounded run had 66 tests / 65 pass / 1 fail / 0 skipped. The CLI test incorrectly expected unknown coverage before the informational expected-refusal finding. Only that test's expected array was corrected; protocol, diagnostics and exit-code semantics were unchanged.

Authorized recheck `20261104T160325Z-p0-entry-unit-407801-11268` passed 66/66, no skips, Node/systemd/launcher exit 0. Raw log: `experiments/acceptance/p0-entry-unit/runs/20261104T160325Z-p0-entry-unit-407801-11268/unit.log:94-104`. Observed peak was 65351680 bytes (~62.3 MiB), with the §5 limits verified and one availability gate. The 23 selected inputs matched before/after; compared with the first attempt, only the CLI test differed. This is a selected witness, not a dependency closure or complete causal proof.

Records: `projects/dsh-agent-test-driver/docs/testing/2026-11-05-p0-entry-recheck.md` and `projects/dsh-compat-platform/docs/testing/2026-11-05-p0-entry-recheck.md`. First-failure records dated 2026-11-04 remain unchanged. Code-only process deviations are disclosed there.

Tests exercise actual canonical validation and dynamic module loading, current-source ESM export resolution, and a historical eight-case document. They do not establish a newly executed Loader run, packed-package independence, TypeScript compilation, browser compatibility or cross-version support.

## Appendix

- Roadmap: `docs/requirements-and-design/2026-11-04-platform-next-roadmap-dev-plan.md`.
- Canonical catalog: `projects/dsh-compat-spec/src/admission-evidence.js:184-199`.
- Existing bounded file reader: `projects/dsh-compat-platform/packages/analyzer/src/evidence-cli.js:182-243`.
- Diagnostic codes: `projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js:92-120`.
- Prior actual eight-case evidence: `projects/dsh-plugin-kit/docs/testing/2026-11-04-admission-optional-real.md`.

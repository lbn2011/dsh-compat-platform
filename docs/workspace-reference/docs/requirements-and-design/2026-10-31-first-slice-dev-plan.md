# Three-repository first slice — Development and acceptance plan

Date: 2026-10-31. Status: implementation delegated; acceptance pending.

> **[Decided by user, 2026-10-31]** Start development with ds4.1flash under Lead review. Target official DSH commit `ce7073d51254c26cd63b22a60835b8f948deb447` (0.2.2-alpha.2), not the installed 0.2.1-rc.2. Scope: minimum protocol, thin author kit and read-only diagnostics. Private ESM packages, Node built-in test runner and preferably no added dependencies. No publication, license selection or current-host installation.

## 1. Scope and source basis

Native tool registration owns effect cleanup, requires an output schema/renderer, and rejects per-layer duplicates: [official register, lines 120–152](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/core/tools/src/index.ts#L120-L152). The kit must retain this rather than emulate another registry. Official [schema dumping](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/apps/cli/src/dump-config-schema.ts#L1-L18) executes module code; this first static slice must not invoke it.

| Gap | First-slice response | Not included |
|---|---|---|
| No minimum executable declaration | Protocol validator and positive/negative vectors | Full normative release, semver solver |
| No author generation loop | JS ESM host scaffold and focused scaffold/verify Skills | TS/client template certification |
| No shared static report | Explicit-input analyzer using injected protocol validator | Live profile inspection, runtime enforcement |

## 2. Integration contract

Experimental version: `0.1.0-draft.1`. All declarations explicitly contain `schemaVersion`, `plugin: { id, version }`, `capabilities: { required, optional }`, and `resources: [{ kind, name, scope }]`. Resource kinds are `tool` or `service`; scope is a caller-supplied static label, not an observed agent scope. Unknown fields, invalid types and duplicates are rejected. Plugin version is only a nonempty label until version semantics are agreed.

Protocol API: `validateDeclaration(value)` returns `{ valid, issues: [{ code, path, message }] }`. JSON input errors produce findings rather than exceptions. Libraries must not trigger registration, I/O or subprocesses upon import.

Platform API: `analyze(input, { validateDeclaration })`, with input `{ declarations, availableCapabilities }`. Output has static-declaration evidence, findings and explicit limitations. Required-capability absence and equal resource claims are static findings, not host-health certification. Invalid declarations prevent a safe-combination conclusion. The analyzer does not duplicate the protocol implementation.

Cross-repository testing may use explicit local ESM imports controlled by the test caller. Production libraries must not hardcode sibling or machine paths. A CLI that imports an explicitly selected validator must disclose that trusted-code execution; analyzed plugin modules are never imported.

## 3. Delegation and ownership

- Protocol child owns only `projects/dsh-compat-spec/`: validator, schema, vectors, types and documentation.
- Kit child owns only `projects/dsh-plugin-kit/`: generator, host template, tests, focused Skills and documentation.
- Platform child owns only `projects/dsh-compat-platform/`: analyzer, optional CLI, fixtures, tests and documentation.
- Lead reviews public interfaces and independently runs all tests and cross-repository checks after children finish. Do not edit active child scopes concurrently.

## 4. Acceptance checklist

- [ ] Each private package runs its documented test command without added dependencies.
- [ ] Protocol rejects malformed, duplicate and unknown data and accepts its documented fixtures.
- [ ] JSON Schema and executable validator agree on documented constraints, or limitations are explicit.
- [ ] Generator refuses existing destinations and cannot silently overwrite user files.
- [ ] Generated host code is checked against the pinned official exports and output contract.
- [ ] Kit-generated declaration validates through the actual protocol package.
- [ ] Platform consumes the actual protocol validator and detects injected conflicts/missing capabilities.
- [ ] Static mode neither imports plugins nor executes configuration nor scans current profiles.
- [ ] Reports are deterministic and malformed input fails closed.
- [ ] Evidence clearly separates generated-project/unit checks from actual Loader/profile execution.
- [ ] Documentation names implemented commands only and records all deferred features.

## 5. Review history (initial findings; see acceptance results below)

- Protocol first submission incorrectly restricted `scope` to `plugin|shared` and permitted absent/null `resources`. A ds4.1flash correction task is active; required arrays and open static labels remain the agreed contract.
- Platform in-progress preview uses `{value, declarationIndex}` wrappers and extra capability-source fields. These diverge from the fixed direct-declaration input. Review after the owner finishes, then correct before integration. An attempted steering message failed because this runtime does not address subagent ids through `send_message`; do not assume the owner received it.
- Private package previews contain `license: UNLICENSED`; remove that field at acceptance because license selection is deferred. Check unnecessary unpublished peer dependencies and unsupported host-compatibility metadata at the same time.
- Platform preview also groups resource claims only by kind/name instead of kind/name/scope, and emits DUPLICATE_CAPABILITY_PROVIDER for repeated optional requirements. Both violate the minimal rules: compare complete tuples; requirements are not providers. Check deterministic resource comparison without coercing resource objects to strings.
- Kit preview (`src/protocol.js`) duplicates declaration shape validation and a closed SCOPES list, puts ctx.tools under optional despite inject=['tools'], and incorrectly says ~0.2.2 includes 0.2.2-alpha.2. Correct all before acceptance: injected validator only for validity, required tools capability, open scope labels, actual per-package pinned versions from official metadata. Node target must respect official >=24.9.0; host metadata and unload comments must not overclaim runtime testing.
- Kit preview `validateWith` accepts `{valid:true}` without an issues array as valid. Reject malformed and inconsistent validator results; test `{valid:true}`, null, Promise, invalid issue members and false-with-empty issues. CLI verification must use the real injected validator rather than fallback shape checks.
- Kit generated test wrongly asserts Config is an object with Object.prototype. Pinned official `vendor/schemastery/src/index.ts:254-283` creates a callable function and sets Schema.prototype. Correct template tests and test doubles, and do not present double-based execution as real dependency execution. Remove any leftover DBG CLI output.
- Initial green child tests do not constitute Lead acceptance or prove interface agreement.

## 6. Risks and pending items

| Risk | Mitigation |
|---|---|
| Child implementation diverges from shared fields | Lead cross-repository integration against real artifacts |
| Old installed host masks incompatibility | Never use its success as evidence for 0.2.2-alpha.2 |
| Static scope labels imply runtime truth | Explicit evidence labels and unknown runtime limitations |
| Unpublished packages make tests depend on sibling layout | Caller-injected functions and explicit artifact paths only |
| Generated package cannot yet execute without target dependencies | Report that limit rather than fabricate real-host acceptance |

Pinned source metadata reviewed: `@deepseek-ai/dsh-tools` = `0.2.2-alpha.2`, `@deepseek-ai/cordis` = `4.0.6-alpha.1`, `@deepseek-ai/schemastery` = `3.18.6-alpha.1`. These are source versions, not proof of registry availability or executed host compatibility. Generated peers must use these individual versions rather than one common DSH range. Official `engines.dsh` is an installation/startup gate, so an inaccurate range can reject the intended prerelease.

Pending: npm scope, license, support range, final schema names and full runtime tests. No arbitrary package installation is authorized. Full GUI, approval-bound writes, shared runtime and cross-version claims are outside this slice.

## 7. Independent acceptance evidence

- Protocol: Lead ran `node --test` (50/50), `node tools/schema-sync.mjs --check` (in sync), and `node tools/cli.mjs --conformance` (40 implemented vectors pass; 4 JSON-text duplicate-key vectors explicitly unimplemented). Schema resource uniqueness uses `uniqueItems` with closed three-field items; cross-list capability disjointness still requires the executable validator. No JSON Schema engine was installed or executed.
- Analyzer: Lead independently ran the 59-test suite and exercised the real protocol validator through the CLI: clean fixture exit 0, conflict fixture exit 1. Relative validator file arguments require `./`; otherwise Node interprets them as package specifiers. The selected validator executes trusted code, not sandboxed code. Determinism assumes a deterministic validator; invalid-input positions are order-sensitive.
- Three-repository integration: Lead ran 7/7 tests against the actual protocol, kit and analyzer, including real scaffold/check CLI execution and existing-target refusal. The final post-handoff rerun also passed 7/7. The caller-owned integration test is [first-slice-integration.test.mjs](../../experiments/first-slice-integration.test.mjs); no production package depends on this parent workspace.
- Kit: ds4.1flash completed the correction handoff; Lead independently ran the full suite (54/54) and reviewed the updated Skills. CLI declaration checks require an explicitly selected validator; no local duplicate protocol validator remains. Generated dependencies have individual source-version pins, Config is callable, and partial scaffold writes are explicitly non-transactional. Generated-plugin execution tests use host-package doubles, not a real Loader/profile. Skills are delivered as files only, not installed or registered.
- First-slice acceptance is complete under these static/source/unit boundaries. No dependencies were installed, no license chosen, no packages published, and no live host or GUI changed.
- All evidence above is source/unit/static evidence. It does not establish real Loader/profile startup, native fiber unload behavior of the generated plugin, browser behavior, or cross-version compatibility.

# Admission history conversion — caller-layer tech plan

Date: 2026-11-04 (Asia/Shanghai). Type: tech plan for one experiment slice. Status:
code written, **not executed**, frozen pending Lead review.

> [Decided] (user, 2026-11-04) The slice is a **caller-owned experiment layer**, translating **one historical run record**. No new public entry point in any of the four repositories, no new Loader run, no change to any existing file or to any of the four repositories' interfaces.
> [Decided] (user) Counting is allowed only from **caller-owned** counters: the host `register` counter and the counted disposer the caller itself installs. Reading a host registry table to guess a count is forbidden.
> [Decided] (user) Scope is exactly `41-arm.json` + `42-run.json` of the **same** historical run `20261102T150305Z-admission-loader`. The 35 new runs' records must never be mixed in to "fill" coverage.
> [Decided] (Lead, verified) **Three** required assertions have no observation in that run: `admission-admitted/reservation-precedes-activation`, `admission-refused-conflict/holder-claim-still-held`, and `admission-activation-throw/registered-rollback-callbacks-settled`. A refusal is therefore the correct acceptance outcome, not a task failure.
> [Decided] (Lead, 2026-11-04) Those three are recorded as an **empty source list**, i.e. "the audited historical collection program did not observe this", and no input can upgrade them. An earlier draft invented probe ids (`a-claim-held-before-activation`, `b-holder-claim-after-refusal`) so the record could appear complete; that was the forbidden external-boolean bypass and was removed. A future probe contract is a separate task and is **not** designed here.
> [Decided] (user) Missing observation must never be answered with `false`, with `not-run`, or with a caller-supplied boolean; aggregate `ok:true` / total `status` must never be used as a pass verdict.
> [Decided] (user) The converter is a **pure function**: no IO, no hashing inside. The source digest of the record bytes is produced later by the single executor and recorded by them, not fabricated here.
> [Decided] (Lead, 2026-11-04) The composition is a **refusal gate only**. It converts first, then refuses immediately, and calls none of the three injected seams. The success chain (projection → validation → diagnosis) is **not connected in this batch**; a complete conversion, if it ever arrived, is refused with `HISTORY_COMPOSITION_NOT_CONNECTED` instead of being forwarded.
> [Pending] Whether a later slice derives `coordination` (`coordinatorIdentity`, `provisioning`, `scopeVisibility`) from the `shared-coordinator-*` observations instead of taking it as caller provenance. This slice keeps it as provenance because the field map of those raw entries was not verified.
> [Pending] Whether the lab's arm script should gain probes for the three unobserved assertions. Separate slice, separate run record; this batch does not name a probe contract.

## 1. Requirement summary

The admission evidence lane (`admission-evidence/0.1-draft.1`,
`projects/dsh-compat-spec/spec/admission-evidence.md`) defines a document grammar,
eight cases, per-case assertion sets and a closed issue vocabulary, and three
repositories implement the seams around it. What is missing is the step between
*a real run that produced records* and *a caller who can honestly say which
assertions it observed*.

This slice builds that step for exactly one historical run, and builds it so that
the honest answer for that run is a documented refusal:

1. per required assertion: the raw record entry, the fields read, the comparison
   rule, and `observed` (with an evaluated boolean) or `missing` (with no verdict);
2. a closed refusal with reasons when anything required is unobserved or
   unreadable — and in that case **no** document, summary or platform finding;
3. a refusal gate around the three published seams: the seams are injected and
   validated, the conversion runs first, and an incomplete conversion reaches none
   of them. The success chain itself is out of scope for this batch.

Non-goals: re-running the Loader, collecting new observations, adding ids or
fields to the protocol, changing any of the four repositories, computing hashes,
or certifying anything.

## 2. Current-state analysis

### 2.1 Call chain this slice plugs into

```
experiments/dsh-live-lab/admission/arm.mjs        (real run, 2026-11-02, 57 raw assertions)
        │  writes
        ▼
projects/dsh-plugin-kit/docs/testing/runs/20261102T150305Z-admission-loader/
        41-arm.json, 42-run.json                  ← the only supported input of this slice
        │  read by the caller (not by the converter)
        ▼
experiments/admission-history-conversion/converter.mjs   ← this slice
        │  1. convertAdmissionHistory: per-assertion audit + caller-evaluated
        │     cases, or a refusal with reasons
        │  2. composeAdmissionEvidence: refusal gate — the three seams below are
        │     injected, type-checked, and never called
        ▼
projects/dsh-agent-test-driver/src/admission-evidence.js   projectAdmissionEvidence(input, deps)  :508
        │  { valid, issues, document?, summary? }                        ← NOT CONNECTED
        ▼                                                                 in this batch
projects/dsh-compat-spec/src/admission-evidence.js         validateAdmissionEvidence(value)      :802
        │  { valid, issues, summary? }                                   ← NOT CONNECTED
        ▼                                                                 in this batch
projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js
                                                          diagnoseAdmissionEvidence(value, deps) :524
                                                                          ← NOT CONNECTED
                                                                            in this batch
```

The lower half of that chain is the lane this slice was written *for*, not the lane
it drives. It is drawn to show where the caller layer sits and to make the missing
segment explicit: this batch converts and refuses, and stops. `seams.calls === 0` in
the gate's result is how a reader can see that the stop is real.

### 2.2 Existing pieces and what each one already guarantees

| Piece | Location | What it already does | What it does not do |
|---|---|---|---|
| Real arm record | `…/runs/20261102T150305Z-admission-loader/41-arm.json` | 57 raw assertions, each with detail fields | say which spec assertion each one supports |
| Real run record | `…/42-run.json` | aggregate `status`, `selfCheck`, `coveredAssertions` | distinguish observation from agreement |
| Arm script | `experiments/dsh-live-lab/admission/arm.mjs` | the moment each assertion is probed (`:116`–`:647`) | record a pre-callback claim probe, or a post-refusal holder probe |
| Caller counters | `fixtures/admission-trace.mjs`, `fixtures/admission-core.mjs:226-246` | `registers`, `activations`, `applies`, and `invocations`/`exact` on a counted disposer | read host tables |
| Driver projection | `dsh-agent-test-driver/src/admission-evidence.js:223-240`, `:508` | copies only `baseline`/`coordination`/`labels`/`cases`/`limitations`; never fills defaults; copies `case.status` verbatim | derive a status, or invent provenance |
| Spec validator | `dsh-compat-spec/src/admission-evidence.js:802` | grammar, catalog, §5 status/count agreement, `checkBaseline` `:472-489` | observe a run |
| Platform diagnostics | `dsh-compat-platform/…/admission-diagnostics.js:524` | findings from the returned summary; `certification:false` always | observe a run, or judge the record |

### 2.3 Reusable precedents

- `experiments/admission-evidence-integration.test.mjs` (764 lines) — the existing
  caller-layer test that joins the same three seams by injection and pins the
  record command `node --test …` for the executor. This slice follows its shape:
  static imports of the three seams, no stand-in, no skip path.
- `projects/dsh-compat-spec/src/admission-evidence.js:91-121` — `ASSERTION_IDS`
  is the authority for assertion-set membership and order; the converter's source
  table is pinned against it by a test rather than trusted.
- `admission-diagnostics.js` `WRAPPER_ISSUE_CODES` — the precedent that a layer
  which cannot answer returns a **closed, namespaced** code list instead of
  borrowing protocol codes. This slice's `HISTORY_*` codes follow it.

## 3. Gaps

| ID | Gap | Current | Required by this slice |
|---|---|---|---|
| D1 | No mapping from raw record entries to spec assertions | 57 fixture-specific ids, no spec ids | 22 required assertions, each with raw id + fields + rule |
| D2 | No way to say "not observed" | aggregate `status: passed`, `ok: true` everywhere | per-assertion `observed` boolean / `missing` with no verdict |
| D3 | Aggregate verdicts are the only run-level signal | `ok`/`status`/`selfCheck` | ignored; rules re-evaluated from detail fields |
| D4 | No refusal semantics for an under-observed record | nothing exists | closed `HISTORY_*` refusal, no document/summary/findings |
| D5 | `baseline.node`/`commit` are absent from the records | validator `checkBaseline :472-489` requires both | not built in this batch: the gate refuses rather than inventing provenance; a later slice supplies it |
| D6 | No audit trail of where a verdict came from | — | per-entry record file, raw id, field names, rule, verdict |
| D7 | Source digest not reproducible in a pure function | — | documented as the executor's job; nothing fabricated |
| D8 | The record cannot prove which run it is | no run directory, file name or timestamp in a checkable form | check the format and `arm.root === run.root`; identity stays the caller's claim, recorded by the executor |
| D9 | No path from a complete conversion to a document in this batch | success chain not connected | explicit `HISTORY_COMPOSITION_NOT_CONNECTED` refusal instead of a silent forward |

## 4. Solution

### 4.1 D1 + D6 — the source table and the audit attachment

`ASSERTION_SOURCES` is one frozen entry per **required** case (the four of
`REQUIRED_CASE_IDS`), with the case's §6.2 assertion ids in catalog order. Each
assertion names `sources: [{ record, assertionId, fields: [{ name, kind }] }]`,
an authored `rule` string, and `holds(values)`, the same rule as code over
already type-checked values.

The audit entry is the observable form of that table:

```js
{ caseId, assertionId, verdict: 'observed' | 'missing', observed: boolean | null,
  rule, sources: [{ record: '41-arm.json', assertionId, fields: ['registers'] }],
  note }
```

Three consequences, all deliberate:

- **Field names, never values.** The records contain absolute paths, a `file://`
  coordinator URL and free-text notes; §4 forbids echoing producer text, so the
  audit carries structure and the evaluated boolean only. A test asserts that the
  serialised result contains no `/root/`, no `file://`, no `root`/`pluginDir`/
  `coordinatorUrl` value and no error-name text.
- **Two assertions may read one probe.** `d-activation-error-rethrown-by-identity`
  supports two §6.2 assertions through different fields (`activation-entered-then-threw`
  with `entered` from the sibling entry, and `rethrow-same-error-identity` with
  `sameObject`), and `c-claim-held-after-failed-cleanup` supports two. The audit says
  which field fed which assertion, so this is visible rather than implied.
- **Three assertions read nothing at all.** Their `sources` is an empty array and
  their `rule` says `(not evaluated: no observation exists in the audited record)`,
  so the audit cannot be misread as "evaluated and found true".
- **Table ↔ protocol is pinned by a test**, not by memory:
  `ASSERTION_SOURCES.map(caseId) === REQUIRED_CASE_IDS` and, per case,
  `assertions.map(id) === ASSERTION_IDS[caseId]`.

### 4.2 D2 + D4 — observed vs missing, and the refusal

`evaluateAssertion` returns exactly one of three outcomes:

| outcome | condition | effect |
|---|---|---|
| `fatal` | a field the rule needs is absent (`HISTORY_MISSING_FIELD`), of the wrong kind (`HISTORY_WRONG_TYPE`), or two sources expose one field name (`HISTORY_SOURCE_CONFLICT`) | conversion aborts, empty audit |
| `missing` | the assertion has an **empty source list** (the audited collection program never recorded it), or the raw entry named by the table is not in the record | audit entry `verdict:'missing'`, `observed:null`, contributes `HISTORY_MISSING_OBSERVATION` |
| `observed` | every field read and the rule evaluated | audit entry `verdict:'observed'`, `observed: boolean` |

The empty-source case is checked **before** the record is consulted, which is what
makes the verdict impossible to upgrade: appending an entry named like the probe
those assertions would need changes nothing, and a test asserts exactly that.

Any `missing` anywhere ⇒ `valid:false`, **no `evaluation`**, and therefore no
document, no summary and no findings. The audit is still returned in full, because
the audit is the deliverable: `22` entries, `19` observed, `3` missing.

Status derivation, only when a case is complete (§5, §6.4 rule 6):

- all assertions hold → `statusWhenAllHold`, which is `refused` for
  `admission-refused-conflict` and `passed` everywhere else;
- one or more observed `false` → `failed` (a real observation, never a refusal);
- missing → no status at all, and since that aborts the conversion, no case list
  exists to carry a `not-run` or a manufactured `false`.

### 4.3 D3 — `ok` and every aggregate verdict are never read

The converter reads only the detail fields named in the table. Tests pin both
directions without going through a document: a record whose `ok: true` sits next to
a contradicting detail (`a-native-register-count-one.registers = 0`) yields an
audit entry with `observed: false` for `caller-effect-observed-once`, and flipping
every `ok` to `false`, or rewriting `status`/`selfCheck`/`missing`/
`coveredAssertions`/`steps`, leaves the conversion deeply equal. A wholly forged
record (`ok: true` everywhere, `status: "passed"`, `assertionsHold: true`,
`selfCheck.passed: true`) still refuses with the same three gaps.

### 4.4 D5 — the refusal gate replaces the success chain

`composeAdmissionEvidence(history, options)` takes the three seams **by injection**
(`validateAdmissionEvidence`, `projectAdmissionEvidence`,
`diagnoseAdmissionEvidence`), type-checks them, converts, and returns a refusal.

- An incomplete conversion returns `reasons` + `audit` and **no** `document`,
  `summary` or `findings` member, and calls none of the three seams. The result
  states this itself: `seams: { injected: [...three names...], calls: 0 }`.
- A test measures the zero-call property with spies over the real modules, rather
  than trusting the paragraph above.
- There is no parameter through which a verdict can enter: a test passes extra
  `evaluation`, `observations`, `statuses` and `document` keys and observes that the
  result is unchanged.
- A complete conversion is refused with `HISTORY_COMPOSITION_NOT_CONNECTED`. This
  branch is unreachable from any input while three assertions have an empty source
  list; it exists so that no future input can be forwarded without the chain having
  run, and the docs say it is unexercised rather than pretending to test it.
- `baseline`/`coordination` are absent from the records and `checkBaseline`
  (`dsh-compat-spec/src/admission-evidence.js:472-489`) requires both, so a document
  built from this record alone would be `MISSING_FIELD` — or a fabrication, which is
  worse. Provenance therefore belongs to whoever connects the success chain, in a
  later slice.

### 4.5 D7 — no hash, by construction

A digest of the record bytes is IO. The converter performs none, emits none, and
the README states that the digest belongs to the executor who converts. Nothing in
this slice asserts that the files it was written against are the files that will be
converted.

## 5. Data-source ground rules

> [Decided] Interpretation of every assertion is taken from **source**, not from the record's own verdict: `arm.mjs` for the probe moment, `fixtures/*` for counter ownership, `spec/admission-evidence.md` §1–§6 for the rules.
> [Decided] An assertion whose probe does not exist is `missing`, with the reason attached, and never `false`.
> [Decided] The only counts used are caller-owned: `registers`/`activations`/`applies` from the caller trace, `invocations`/`exact` from the caller's counted disposer. No host registry table is read anywhere in the slice.
> [Decided] Only records of the supported **format** are converted: `admission/arm` + `admission/run` at `admission-prepare/0.1`, with `arm.root === run.root`. Anything else is `HISTORY_UNSUPPORTED_FORMAT` or `HISTORY_RUN_MISMATCH`, and the 35 later runs are not consulted at all.
> [Decided] The converter cannot verify *which* run a pair of values came from: no field carries the run directory, the file name or a timestamp in a checkable form. That claim is the caller's, and it is recorded by the executor. The module therefore does not export a `runId` and does not pretend to refuse "every other run".
> [Pending] Whether `shared-coordinator-token-matches` / `shared-coordinator-instance-identical` / `shared-coordinator-url-is-provisioned` can be promoted from "caller provenance" to "derived observation". The field names inside those entries were not verified, so deriving them now would be a guess.

### 5.1 The three verified gaps, with evidence

| Assertion | Evidence | Verdict |
|---|---|---|
| `admission-admitted/reservation-precedes-activation` | `arm.mjs:219-224` is the only pre-admission claim probe; it runs after the pause loop at `arm.mjs:182-185`, whose predicate requires `entry.activation?.entered === true`. Nothing probes between the reservation and callback entry. | `missing` |
| `admission-refused-conflict/holder-claim-still-held` | Beta's refusal block `arm.mjs:238-280` ends with no reservation probe; `a-stale-close-no-effect-on-b-claims` (`:433-437`) probes after beta's retry admission (`:387-408`); `c-claim-held-after-failed-cleanup` (`:499-503`) probes another plugin in case C. | `missing` |
| `admission-activation-throw/registered-rollback-callbacks-settled` | No entry records the settlement of the callbacks registered before the throw. `d-activation-error-rethrown-by-identity` (`:566-578`) reports `sameObject`/`aggregateSize` (the rethrown value was the original error, not a cleanup aggregate) and `d-rollback-ran-register-disposer-once` (`:581-589`) counts one disposer. Settlement would have to be inferred from `projects/dsh-plugin-kit/src/admission.js:688-700`, where `await scope.close()` precedes `if (!rollbackFailed) throw activationError`. | `missing` |

All three are recorded as absences of observation. None is inferred from normal
source logic, and neither the run's `status: passed` nor its `selfCheck` is consulted
to decide them.

### 5.2 How far the source claims bind to the historical run

The run recorded a digest for each of 20 files in
`01-sources-before.sha256` (`arm.mjs`, `fixtures/admission-core.mjs`,
`fixtures/admission-trace.mjs`, `fixtures/counted-disposer.mjs`,
`projects/dsh-plugin-kit/src/admission.js`, `projects/dsh-plugin-kit/src/cleanup.js`,
…), and `03-sources-diff.txt` in the same directory is empty, so no tracked source
changed across the run.

That establishes: *the run recorded which bytes it loaded, and they did not change
during it.* It does **not** establish, in this batch, that the bytes on disk today
equal those digests — recomputing a digest is execution. So the mapping above is
written against the source read today, the digests are quoted as **the run's own
record** rather than as a proof of byte identity, and §8 hands the re-derivation to
the executor. Where that distinction could change a verdict, the verdict is `missing`
(the third gap above is exactly that case).

## 6. Impact and risks

| Risk | Impact | Mitigation |
|---|---|---|
| A reader treats the refusal as a task failure | wrong conclusion about the slice | README and this doc state the refusal as the acceptance outcome; a test asserts the exact three gaps |
| Someone "completes" the record by appending the probes the run never took | manufactured coverage | the three gaps have an empty source list, checked before the record is read; a test appends probe-shaped entries and asserts the verdict does not move |
| The source table drifts from §6.2 | silently wrong audit | tests pin case ids and assertion ids against `REQUIRED_CASE_IDS`/`ASSERTION_IDS` |
| Raw record text (paths, URLs, error names) leaks into output | disclosure of machine detail | audit carries field names only; the duplicate-id refusal names the entry position and never repeats the id; tests scan the serialised result for `/root/`, `file://`, the `root`/`pluginDir`/`coordinatorUrl` values, and the detail-only values `SyntheticActivationFault`, `alpha_probe`, `fiber-cleanup`, `reserved` (protocol vocabulary such as `ERR_ADMISSION_CONFLICT` is excluded from the scan because it legitimately appears inside the authored rule strings) |
| A caller passes a boolean to "complete" a case | manufactured evidence | the gate has no parameter for a verdict; a test passes `evaluation`/`observations`/`statuses`/`document` keys and asserts the result is unchanged |
| The gate result is mistaken for a document | the lane receives material it never validated | the refusal has no `document`/`summary`/`findings` member, and `seams.calls === 0` states that nothing downstream was asked |
| The unexercised `HISTORY_COMPOSITION_NOT_CONNECTED` branch is read as tested | overclaimed coverage | README, §4.4 and the test header state it is unreachable from any input in this batch and is deliberately not exercised |
| Today's bytes differ from the digests the run recorded | the mapping explains the wrong source | §5.2 states the binding exactly; the executor re-derives the digests; the one assertion that would hinge on it is `missing` |
| File layout assumptions (paths in the test) break if the record moves | test error, not silent wrongness | the test imports the run directory once via `new URL(..., import.meta.url)`; a move fails loudly at `readFileSync` |
| The module is executed while still frozen | out-of-order evidence | README states nothing was executed; only the single executor runs the command |

Boundary statement: this slice adds files under
`experiments/admission-history-conversion/` and this document only. It edits no
existing file, adds no export to any of the four repositories, changes no
interface, runs no Loader, and adds no protocol id, field or issue code.

## 7. Open questions

1. **Coordination derivation** — promote `shared-coordinator-*` to observed
   coordination values, or keep provenance? Lean: keep provenance until the field
   map is verified. ([Pending] above.)
2. **Probes for the three unobserved assertions** — should `arm.mjs` (a lab file, not
   a repository) gain probes for `reservation-precedes-activation`,
   `holder-claim-still-held` and `registered-rollback-callbacks-settled`? Lean: yes,
   but in a separate slice with its own run record. This batch deliberately does not
   name a probe contract, because naming one inside the history conversion is how
   the earlier draft talked itself into a pass.
3. **Connecting the success chain** — projection → validation → diagnosis needs
   `baseline` (`commit`, `node`) and `coordination`, neither of which the records
   carry. Lean: a later slice takes them as explicit caller provenance, or derives
   `coordination` once the `shared-coordinator-*` field map is verified.
4. **Output versioning** — the conversion result carries no version string.
   Lean: add one only if a second consumer appears; inventing a namespace now
   would look like a protocol.
5. **Optional cases** — `admission-lease-state`, `admission-tuple-shape`,
   `admission-remount-same-coordinator`, `admission-visibility` are not converted.
   Lean: separate slice, each with its own verified probes.

## 8. Delivery plan

| Step | Owner | State |
|---|---|---|
| 1. Read spec, records, arm script, the three seams | this agent (read-only) | done |
| 2. Write `converter.mjs`, `converter.test.mjs`, `README.md` | this agent (code only) | done, frozen |
| 3. Write this tech plan | this agent | done |
| 4. Record the run command for the executor | this agent (in README/test header) | done |
| 5. Review the frozen files against the record | Lead | round 1 and round 2 done; findings applied (three fixed gaps, no synthetic success, no `runId` claim, gate instead of success chain, duplicate-id no longer echoed) |
| 6. Re-review the applied changes | Lead | pending |
| 7. Execute `node --test experiments/admission-history-conversion/converter.test.mjs` | the single executor, nobody else | **not run** |
| 8. Record the source digest of `41-arm.json`/`42-run.json` **and** of the collection sources this mapping was reasoned from (`arm.mjs`, `fixtures/admission-core.mjs`, `fixtures/admission-trace.mjs`, `fixtures/counted-disposer.mjs`, `projects/dsh-plugin-kit/src/admission.js`, `projects/dsh-plugin-kit/src/cleanup.js`), then compare with `01-sources-before.sha256` | the single executor | not produced |

Sequencing is strict: read → write → freeze → Lead review → single execution. No
step may be reordered, and no execution may happen before review, because a test
run is the only thing that can turn these files into evidence. Step 8 is the one
that turns §5.2's "the run recorded these bytes" into "the bytes converted are the
bytes reasoned about"; until it happens this document says the binding is partial.

## Appendix A. File and line quick reference

| Concern | Location |
|---|---|
| Supported record pair | `projects/dsh-plugin-kit/docs/testing/runs/20261102T150305Z-admission-loader/41-arm.json`, `42-run.json` |
| Recorded digests of the collection sources (the run's own record, not re-derived here) | same directory, `01-sources-before.sha256` (20 files) and `03-sources-diff.txt` (empty) |
| Probe of the only pre-admission claim read | `experiments/dsh-live-lab/admission/arm.mjs` `a-claim-held-while-paused` `:219-224`; pause predicate `:182-185` |
| Beta refusal block, no holder probe | `arm.mjs:238-280` |
| Nearest holder probes, other moments | `arm.mjs:433-437` (after retry admission `:387-408`); `arm.mjs:499-503` (case C) |
| Rethrow / rollback records | `arm.mjs:566-578` (`d-activation-error-rethrown-by-identity`), `:581-589` (`d-rollback-ran-register-disposer-once`) |
| Source of the settlement semantics the third gap declines to infer | `projects/dsh-plugin-kit/src/admission.js:688-700` (`await scope.close()`, then `if (!rollbackFailed) throw activationError`) |
| Caller counters | `fixtures/admission-trace.mjs`; `fixtures/admission-core.mjs:226-246` |
| Raw assertion ids of the record | `experiments/dsh-live-lab/admission/lib/expectations.mjs` (`EXPECTED_IDS`, `ARM_EXPECTED_IDS`) |
| Spec lane | `projects/dsh-compat-spec/spec/admission-evidence.md` §4 (document), §5 (statuses), §6.1–§6.2 (catalog), §6.4 (driver obligations), §6.7 (issue codes) |
| Catalog authority | `projects/dsh-compat-spec/src/admission-evidence.js` `CASE_IDS` `:70`, `REQUIRED_CASE_IDS` `:82`, `ASSERTION_IDS` `:91`, `validateAdmissionEvidence` `:802`, `checkBaseline` `:472` |
| Driver seam | `projects/dsh-agent-test-driver/src/admission-evidence.js` `projectDocument` `:223`, `projectAdmissionEvidence` `:508` |
| Platform seam | `projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js` `DIAGNOSTIC_CODES` `:92`, `diagnoseAdmissionEvidence` `:524` |
| This slice's code | `experiments/admission-history-conversion/converter.mjs`, `converter.test.mjs`, `README.md` |

## Appendix B. Disclosure

- An earlier read-only audit of this slice used shell utilities (`bash`/`ls`;
  `find`/`grep`/`sed`/`cat`/`wc`; a `python` JSON reader). Those reads wrote
  nothing, ran no node and no test, and are **not** acceptance evidence.
- While authoring, one further read-only shell command was run by mistake
  (`ls experiments/ && ls docs/requirements-and-design/`). It listed two
  directories, wrote nothing, and is likewise not evidence.
- No `node`, no test run, no syntax check, no build and no installer was executed
  for this slice. Every expectation in `converter.test.mjs` was authored by
  reading the sources above.

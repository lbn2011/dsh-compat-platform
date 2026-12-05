# Structured profile input — boundary design

> Version: v1.0　　Date: 2026-11-08　　Related modules: `dsh-compat-platform/packages/analyzer`, `experiments/profile-export-fixture`
>
> **Confirmed decisions (all pre-existing, restated here, none newly made in this document)**:
> - **Export observation is process-level only**: the accepted public projection carries process exit/signal, captured stdout/stderr byte counts and capture completeness — nothing derived from the dump text. (`2026-11-07-isolated-profile-export-dev-plan.md` §5)
> - **One authorised real export batch has run**: `20261107T062654Z-profile-export-real-512194-18141`, probe 3/3, denied 4/4, script-probe 5/5, all exits 0.
> - **Export success is not loadability**: not plugin activation, dependency satisfaction, admission success or compatibility certification. (dev plan §1, and its closing paragraph of "Real-export acceptance")
> - **No profile lane exists** in the combined report, and none is added by this document. `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:73` fixes `LANE_IDS` to `static`, `runtime`, `admission`.
> - **No parser may be added implicitly**: "Any later structured row extraction requires a separately reviewed parser strategy. Do not evaluate YAML tags or add dependencies implicitly." (dev plan §5, `[Pending]`)
>
> This document **proposes** a boundary. It decides nothing about parser choice, schema, a new lane, or executor ownership; every such item below is marked `[Pending]` and carries a lean, not a verdict.

## 1. Requirement overview

The question this document answers: **what may a future "structured profile input" be allowed to be, and what must it never be read as** — given that today the only profile evidence is a five-field process observation over an opaque YAML dump.

Core points:

- **Keep the process observation as the floor.** It is already accepted, already bounded, and already refuses to claim meaning.
- **Separate three things that are easy to conflate**: (a) the dump *process* succeeded; (b) the dump *text* contains rows; (c) those rows are *declarations* of plugins, capabilities, resources or activation. Today only (a) is established. This document exists mainly to keep (b) from sliding into (c).
- **Name the boundary**, not the implementation: which inputs are in scope, which provenance each input carries, which claims each input can and cannot support.
- **Leave the parser, the schema, the lane and the executor as open questions with leans**, because each of them changes the trust surface and none has been reviewed.

Out of scope here: writing the parser, adding a `profile` lane, changing the combined report, running any export, or editing the accepted observation record.

## 2. Current state analysis

### 2.1 Key call chain (evidence, not background)

```
summarizeExportObservation(observation)          // experiments/profile-export-fixture/observation.mjs:224
  ├─ assertExactFields(input)                    // :164  exact five own fields; accessors/symbols refused
  ├─ assertExitCode / assertSignal               // :183 / :189   null-or-int 0..255; fixed signal vocabulary
  ├─ exclusivity check                           // :235  exactly one of exitCode / signal non-null
  ├─ assertByteCount ×2                          // :195  non-negative safe integers
  └─ classify                                    // :240-244
       captureComplete !== true        → 'incomplete'
       exit 0 && signal null && stdout>0 → 'observed'
       otherwise                       → 'failed'
```

```
buildCombinedReport(input, options)              // projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:496
  ├─ readPresence(input)                         // :189  only static|runtime|admission; accessor → TypeError
  ├─ readOptions(options)                        // :210  only validateDeclaration / validateAdmissionEvidence
  ├─ staticChannel    → analyze(...)             // :306  classification owned by analyze
  ├─ runtimeChannel   → summarizeRuntimeEvidence // :378  valid:false → invalid; failed/not-run → attention
  ├─ admissionChannel → diagnoseAdmissionEvidence// :428  wrapper codes → error; valid:false → invalid
  └─ freeze { reportVersion, certification:false, correlation:'not-established', channels, limitations }
combinedReportExitCode(report)                   // :534  error→4, invalid→2, attention|unknown→1, else 0
```

Key conclusions that matter for this design:

- The observation module is **pure**: no I/O, no imports, no clock, no randomness (`experiments/profile-export-fixture/observation.mjs:1-11`). It cannot read a dump even if it wanted to — the caller must supply every byte count.
- The combined report **merges nothing** (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:15-16`): each lane keeps its own full result object at `channels.<lane>.result`, `correlation` is the literal `'not-established'` (`:19-21`), `certification` is the literal `false` (`:17-18`).
- Absence is never cleanliness: `absentChannel()` yields `outcome:'unknown'` (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:265-273`), and a lane key present with `null` is *provided but invalid*, not absent (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:486-488`).
- The report's own limitation list is fixed and identical for every report (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:114-120`), including `CORRELATION_NOT_ESTABLISHED`, `LANES_NOT_MERGED`, `ABSENT_CHANNEL_IS_UNKNOWN`, `CERTIFICATION_NOT_CLAIMED`, `INPUT_IS_PARSED_JSON_NOT_A_SANDBOX`.

### 2.2 Existing logic inventory

| Block | Trigger | Logic | Effect on this requirement |
|---|---|---|---|
| `summarizeExportObservation` | caller has five measured facts | validates exact field set, then classifies three ways | ✅ reusable as the floor; no change needed |
| `NOT_DERIVED` | every record | frozen five-name list copied per record (`experiments/profile-export-fixture/observation.mjs:75-81`, `experiments/profile-export-fixture/observation.mjs:255`) | ✅ the list this design must keep intact |
| `SIGNAL_NAMES` | signal supplied | closed 30-name Linux vocabulary (`experiments/profile-export-fixture/observation.mjs:93-124`), unknown refused | ✅ pattern to copy if any new closed field appears |
| `readLaneEntry` | lane provided | exactly `{source, document}`, trimmed non-empty ≤ `MAX_SOURCE_LENGTH` 128 (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:237-259`) | ✅ reusable shape if a lane ever gains profile input |
| `staticChannel` | static lane | delegates entirely to `analyze`, reads only own `code` property on a throw (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:349-368`) | ✅ shows the "adapter decides outcome, lane owns vocabulary" idiom |
| dump-row extraction | — | **no implementation found in the analyzer package or the fixture paths this design examined** | ❌ the whole gap surface |

### 2.3 Reference implementations

- **`staticChannel` / `staticFailure` (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:306-368`)** is the pattern for "consume a foreign result without adopting its vocabulary": the adapter reads one own data property, never `message`, and maps to a fixed outcome enum. Any future profile adapter should be written this way.
- **The observation record itself** (`experiments/profile-export-fixture/observation.mjs:246-256`) is the pattern for "publish counts, not content": no paths, no layer labels, no row counts, no byte offsets, no captured text (`experiments/profile-export-fixture/observation.mjs:40-45`).
- What is *not* a reference: `analyze.js` classifies declared metadata, not dump text. Reusing its vocabulary for dump rows is exactly the conflation this design forbids.

### 2.4 Interface / enum / table status

| Concern | Current state | Impact |
|---|---|---|
| profile dump parsed into rows | no implementation found in the analyzer package or the fixture paths examined here (this is a statement about those paths, not a repository-wide search) | ❌ needs a separately reviewed strategy |
| `profile` lane in combined report | does not exist; `LANE_IDS` is 3 long (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:73`) | ❌ adding one is a `[Pending]` design question |
| declaration ↔ row identity | never established; rows carry `id/name/config/group/disabled/inject`, not `declaration.plugin.id` | ❌ the central semantic gap |
| completeness of a row set | `completeness:'unknown'`, fixed (`experiments/profile-export-fixture/observation.mjs:253`) | ✅ already honest; must not be "improved" without evidence |
| YAML tag evaluation | never evaluated; `!!js` stays text (dev plan §2) | ❌ any parser must state its behaviour here |
| dependency / availability claims | caller-supplied only, `[]` means none, "unknown" not accepted (`experiments/profile-export-fixture/observation.mjs:28-30`) | ✅ keep caller-supplied |

## 3. Gap table

Numbering is local to this document. The dev plan's own D1–D5 (`2026-11-07-isolated-profile-export-dev-plan.md` §3) addressed profile isolation, capture completeness, path leakage, export integration and declaration/resource semantics; they are cited where they overlap, not renumbered.

| # | Gap | Current state | What would be required |
|---|---|---|---|
| D1 | No structured profile input exists | only five process-level facts (`experiments/profile-export-fixture/observation.mjs:127-133`) | a boundary that says what a structured input *would* have to carry before any consumer may read it |
| D2 | Row ≠ declaration, unstated at the type level | dump rows carry `id/name/config/group/disabled/inject`; a `plugin.id` string inside `config` is arbitrary config text (`experiments/profile-export-fixture/observation.mjs:18-27`) | explicit prohibition: no row may be read as `declaration.plugin.id`, `.capabilities.required` or `.resources[]` |
| D3 | Row-set completeness unprovable | denied rows still print, denied bundles contribute no row, skipped bundles are free-form stderr (`experiments/profile-export-fixture/observation.mjs:31-35`) | completeness must stay `unknown`; a row count may never be published as an inventory |
| D4 | No envelope for profile input | `LANE_IDS` is `static|runtime|admission`; there is no lane, no `{source, document}` slot, no outcome mapping | decision on whether profile input is a lane at all, and if so what `source` means (see D6) |
| D5 | No parser strategy | absent; dev plan §5 keeps it `[Pending]` and forbids implicit dependencies and YAML tag evaluation | a separately reviewed strategy covering: subset accepted, tag handling, anchors/aliases, duplicate keys, size caps, error surfacing |
| D6 | Provenance is weak by construction | 23-input witness hash is "not a dependency closure"; source pin does not authenticate ignored build artifacts (dev plan "Real-export acceptance", §2) | state that a digest authenticates bytes of a named selection only; nothing about the producing build's completeness |
| D7 | Content is sensitive | dump carries paths, layer labels and arbitrary plugin config values (dev plan D3) | public projection stays counts-only; raw text never enters a shared diagnostic payload |
| D8 | Semantic over-reach risk | "export succeeded" reads as "plugins load" | every consumer-facing string must say export observation ≠ loadability / dependency satisfaction / admission / certification |

## 4. Proposed boundary (all items `[Pending]` unless noted)

### 4.1 What a "structured profile input" may carry (D1, D2)

**Problem.** The word "structured" invites a consumer to treat rows as typed facts. The dump is a *composed entry list*, and its composition rules (bundle, profile, home, overlay patch layers) are not recoverable from the text alone.

**Proposal, as a boundary not an implementation.** Any future structured input must, at minimum:

1. carry the **same five process facts** unchanged, so the new input is strictly additive over the accepted record;
2. declare a **closed set of fields** with exact own-property semantics, following `assertExactFields` (`experiments/profile-export-fixture/observation.mjs:164`) and refusing accessors, symbols and extras;
3. carry `notDerived` **including the current five names**, and keep `completeness:'unknown'` unless a specific, separately reviewed mechanism establishes otherwise;
4. carry `certification:false` and a fixed limitation list in the shape of `COMBINED_REPORT_LIMITATIONS` (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:114-120`).

> ⚠️ Items 3 and 4 are the load-bearing ones. A structured input that quietly drops `notDerived`, or that upgrades `completeness`, is a regression even if every row it publishes is correct.

### 4.2 What may not be derived *from a dump or a process observation alone* (D2, D3, D8) — `[Decided]` as a prohibition

Restating a prohibition already implied by `NOT_DERIVED` (`experiments/profile-export-fixture/observation.mjs:75-81`) and the dev plan's closing paragraph, and proposing it be made explicit in any future schema.

**Scope of this prohibition.** It binds the derivation *from a profile dump text or from a process observation of an export*. It does **not** say these facts can never be established by anything: a separate, independently designed runtime-evidence source could in principle establish activation or loadability on its own terms, and `NOT_DERIVED` as it exists today is a statement about *this observation*, not a repository-wide prohibition. What is forbidden is deriving them *from the dump*, and allowing a dump-derived record to stand in for one that was actually measured. `NOT_DERIVED` keeps its current five names unchanged; nothing here removes or renames an entry.

| Never derived from a dump / export observation | Why |
|---|---|
| `declarations` | a row is not a declaration and carries no declaration meaning |
| `availableCapabilities` | availability is caller-supplied; `[]` is "none", never "unknown" |
| `resources`, `activation`, `loadability` | absent rows are ambiguous between "not configured" and "bundle skipped"; a future runtime source would need its own evidence, not a reinterpretation of rows |
| dependency satisfaction | resolution is installation-first in the real batch; no closure was established |
| completeness of the row set | denied bundles contribute no row; skipped bundles are stderr prose |

### 4.3 Where profile input sits relative to the three lanes (D4)

**Problem.** The combined report deliberately merges nothing, and `correlation` is `'not-established'`. A profile lane would be a fourth document that is *about the same profile* as a static lane might be — and the envelope would still refuse to join them.

Options, with leans only:

| Option | Shape | Lean |
|---|---|---|
| A | keep profile input **outside** the combined report entirely; a separate artifact consumed separately | **preferred lean** — smallest trust surface, no change to `LANE_IDS`, no new join temptation |
| B | add a fourth lane `profile` with the existing `{source, document}` entry shape | possible, but `source` would become a caller-chosen alias over a dump — the exact identity confusion `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:19-21` warns about |
| C | fold profile rows into the `static` lane | rejected lean: conflates dump text with declared metadata |

Whichever is chosen, the envelope's guarantees must survive: no merging, no score, `correlation:'not-established'`, absent ≠ clear.

### 4.4 Parser strategy (D5) — `[Pending]`, no implementation

Not decided here. The reviewable questions a future strategy must answer:

- **Accepted subset**: which YAML constructs are in scope (block mappings/sequences, scalars, quoting styles) and which are refused outright.
- **Tags**: `!!js` and friends stay **unevaluated text**; any transformation is a separate, declared step.
- **Anchors/aliases and merge keys**: expanding them changes row identity; refusing them is simpler and more honest.
- **Duplicate keys**: must be an error, not last-wins, or a row set silently loses entries.
- **Size and depth caps**: the real batch capped capture at 1 MiB per stream with a 60-second child timeout; a parser needs its own bounds.
- **Dependencies**: none may be added implicitly (dev plan §5).
- **Error surfacing**: parse failure must be a distinct outcome, never an empty row list — "no rows" and "could not parse" must never collapse.

### 4.5 Provenance statement (D6)

Any structured input must state, in its own record, that: the hashed witness authenticates **the bytes of a named selection**, that the selection is **not a closure**, and that the source pin does **not** authenticate ignored build artifacts. This mirrors the accepted batch wording rather than inventing a stronger one.

## 5. Data provenance (field-level)

The five observation inputs. Two different things are recorded per field: the **API contract** the module enforces, and — where it exists — the **actual call site in this repository** that supplies the value. The contract column is what the design may rely on; the call-site column is the only evidence about who currently supplies it.

| Field | API contract (`experiments/profile-export-fixture/observation.mjs`) | Actual call site in this repo | Type / range | Limit |
|---|---|---|---|---|
| `exitCode` | caller-supplied; `null` or integer `0..255`, `null` iff signalled | `experiments/profile-export-fixture/capture.mjs:448` — assigned from the child `close` handler's `code` argument (`:442`), `null` when not a number | `null` or integer `0..255` | validated at `experiments/profile-export-fixture/observation.mjs:183-187` |
| `signal` | caller-supplied; `null` or one of the 30 frozen `SIGNAL_NAMES` | `experiments/profile-export-fixture/capture.mjs:449` — from the same `close` handler's `signal` argument, `null` when empty | `null` or frozen name | unknown names refused (`experiments/profile-export-fixture/observation.mjs:189-193`); Linux-only claim |
| `stdoutBytes` | **measured by the caller**; non-negative safe integer | `experiments/profile-export-fixture/capture.mjs:388-397` accumulates `bucket.bytes` per chunk (only the retained part counts); passed at `:331` | non-negative safe integer | module verifies no byte count and proves no authenticity (`experiments/profile-export-fixture/observation.mjs:219-220`) |
| `stderrBytes` | measured by the caller | same accumulation path on the stderr bucket; passed at `experiments/profile-export-fixture/capture.mjs:332` | non-negative safe integer | same |
| `captureComplete` | **asserted by the caller**; boolean | computed by `captureComplete(record)` at `experiments/profile-export-fixture/capture.mjs:153-163` (errors empty, both buckets `ended`, not `closedWithoutEnd`, not `truncated`), passed at `:328` | boolean | a capture that dropped bytes past a limit yields `false` (`experiments/profile-export-fixture/observation.mjs:216-220`) |

A second call site re-derives the record from a settled capture: `experiments/profile-export-fixture/evaluate-export.mjs:263-269`. It passes `captureComplete: true` **only after** `:253-258` have required intact buckets, empty collections and a green terminal state, and `:260-261` state that justification explicitly; the recomputation is then compared structurally with the original observation at `:270-274`. That is a guarded consistency check, not a second, independent measurement.

Derived, fixed strings: `exportStatus` ∈ `{incomplete, observed, failed}` (`experiments/profile-export-fixture/observation.mjs:66, :240-244`); `completeness:'unknown'`; `runtimeValidation:'not-performed'`; `certification:false`; `stderrPresent = stderrBytes > 0`.

Provenance limits worth stating in any successor schema:

- **`observed` requires `captureComplete === true`.** The classification at `experiments/profile-export-fixture/observation.mjs:240-244` checks capture completeness *first*: any `captureComplete !== true` is `incomplete` regardless of exit code. Only then does exit 0 + no signal + `stdoutBytes > 0` yield `observed`. So `observed` can never coexist with `captureComplete: false`, and "the transfer finished as far as the caller could tell" is a precondition of the word, not an extra.
- **That precondition is the caller's assertion, and the module does not independently verify it.** `captureComplete` is a boolean the caller sets; the module checks its type, never re-derives it from bytes. The distinction matters: the *caller* claims both streams reached EOF with nothing dropped, the *module* only claims it recorded that claim. `observed` therefore means "a caller-reported complete capture of a zero exit that produced bytes" — nothing about well-formedness, and nothing about a profile that exists.
- **A `Proxy` is checked once, not contained** (`experiments/profile-export-fixture/observation.mjs:50-57`); the "exact five fields" statement is a check performed at entry.

## 6. Risks and mitigations

| Risk | Description | Mitigation |
|---|---|---|
| Row read as declaration | a `plugin.id` string inside a row's `config` is taken as a declaration pointer | keep `NOT_DERIVED` verbatim; forbid any consumer from iterating `config` for protocol keys |
| Row count published as inventory | a count looks authoritative | `completeness:'unknown'` stays; counts, if ever added, must carry the unknown marker |
| Absent lane read as clean | a missing profile lane looks like "nothing wrong" | `absentChannel()` semantics: absent → `unknown`, never `clear` |
| Silent parser widening | a subset parser grows features until it is a general parser | strategy is separately reviewed; refused constructs error out rather than degrade |
| Duplicate-key last-wins | a row set silently loses entries | duplicates are an error |
| Path/secret leakage | dump text carries paths and arbitrary config values | counts-only public projection; raw text stays private |
| Over-claim by association | a green export batch quoted as loadability evidence | every output string states export observation ≠ loadability / dependency / admission / certification |

## 7. Open questions

1. **`[Decided]`** Export observation is process-level only; nothing is derived from dump text. (dev plan §5)
2. **`[Decided]`** No implicit dependencies and no YAML tag evaluation in any parser. (dev plan §5)
3. **`[Decided]`** The combined report merges nothing and claims no correlation. (`projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:15-26`)
4. **`[Pending]`** Does profile input belong in the combined report at all? Lean: **no** (option A, §4.3) — keep it a separate artifact.
5. **`[Pending]`** If a structured record is added, does it extend `profile-export-observation/0.1-draft.1` or become a new version? Lean: new version string, since `OBSERVATION_SCHEMA_VERSION` is bumped only when the shape changes (`experiments/profile-export-fixture/observation.mjs:62-63`).
6. **`[Pending]`** Which YAML subset is acceptable, and is `!!js` text preserved verbatim or refused? Lean: preserve as opaque text, never evaluate.
7. **`[Pending]`** Who owns the parser — the analyzer package, the fixture experiment, or a new module? Lean: a new isolated module, so `analyze.js`'s declaration semantics are not diluted.
8. **`[Pending]`** What executor runs a future structured-input acceptance? Lean: the existing envelope (384 MiB / swap 0 / TasksMax 32 / CPU 50% / Type=exec / 120 s / old-space 192 MiB, one 819200 KiB gate, serial, stop on first non-green), unchanged.

## 8. Landing overview

Nothing lands from this document alone. If the pending questions resolve toward a structured input, the shape would be:

```
(future) structured-profile-input
   ├─ process facts: unchanged five
   │      ← experiments/profile-export-fixture/observation.mjs:127-133
   ├─ rows: opaque, closed shape   ← NOT a declaration
   ├─ completeness: 'unknown'      ← experiments/profile-export-fixture/observation.mjs:253
   ├─ notDerived: the current five, verbatim
   │      ← experiments/profile-export-fixture/observation.mjs:75-81
   └─ certification: false, limitations
          ← projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:114-120
```

**This round does not modify any existing file.** No change is made here to `experiments/profile-export-fixture/observation.mjs`, `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js`, `analyze.js`, the accepted batch records, or the vendor pointers.

That is a statement about this document, not a permanent prohibition. Whether a future slice may touch an existing interface — for example by extending the observation record rather than adding a new module — is a decision that needs its own approval and its own versioning: changing a published shape means bumping `OBSERVATION_SCHEMA_VERSION` (`experiments/profile-export-fixture/observation.mjs:62-63`) or introducing a new version string, and the §7 options (including option B, a fourth lane) stay open until that review happens. Nothing in this design pre-excludes them.

## Appendix A: file:line quick reference

All paths are repository-relative; every entry names a full path and a line range.

| Content | Location |
|---|---|
| Observation entry point | `experiments/profile-export-fixture/observation.mjs:224-257` (`summarizeExportObservation`) |
| Exact five input fields | `experiments/profile-export-fixture/observation.mjs:127-133` (`INPUT_FIELDS`) |
| `NOT_DERIVED` list | `experiments/profile-export-fixture/observation.mjs:75-81` |
| Signal vocabulary | `experiments/profile-export-fixture/observation.mjs:93-124` (`SIGNAL_NAMES`) |
| Classification rules | `experiments/profile-export-fixture/observation.mjs:240-244` |
| Published record shape | `experiments/profile-export-fixture/observation.mjs:246-256` |
| Proxy caveat | `experiments/profile-export-fixture/observation.mjs:50-57` |
| Schema version constant | `experiments/profile-export-fixture/observation.mjs:62-63` |
| Actual call site (production path) | `experiments/profile-export-fixture/capture.mjs:327-333` |
| `exitCode` / `signal` origin | `experiments/profile-export-fixture/capture.mjs:442-451` (child `close` handler) |
| Byte accumulation | `experiments/profile-export-fixture/capture.mjs:388-397` |
| `captureComplete()` definition | `experiments/profile-export-fixture/capture.mjs:153-163` |
| Guarded recomputation | `experiments/profile-export-fixture/evaluate-export.mjs:253-274` |
| Combined report entry | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:496-517` (`buildCombinedReport`) |
| Lane ids | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:73` (`LANE_IDS`) |
| Channel outcomes | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:79-85` (`CHANNEL_OUTCOMES`) |
| Report limitations | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:114-120` (`COMBINED_REPORT_LIMITATIONS`) |
| Lane entry contract | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:237-259` (`readLaneEntry`) |
| Absent ≠ clear | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:265-273` (`absentChannel`) |
| Static adapter idiom | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:306-368` (`staticChannel`, `staticFailure`) |
| Exit-code mapping | `projects/dsh-compat-platform/packages/analyzer/src/combined-report.js:534-551` (`combinedReportExitCode`) |
| Real-export boundary statement | `docs/requirements-and-design/2026-11-07-isolated-profile-export-dev-plan.md`, "Real-export acceptance (2026-11-07)" closing paragraph |
| Parser stays pending | `docs/requirements-and-design/2026-11-07-isolated-profile-export-dev-plan.md`, §5 `[Pending]` row on structured row extraction |

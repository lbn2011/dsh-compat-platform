# admission-history-conversion

A caller-layer converter that reads **one historical admission run** and produces
per-assertion audit entries plus a caller-evaluated case list — refusing whatever
the record does not actually observe.

## What it is, and what it is not

- **Pure translation.** `converter.mjs` imports nothing, performs no IO, keeps no
  state, mutates nothing and calls no clock, RNG or host function. The caller
  parses the JSON files; the converter never opens one.
- **Not a public entry point.** Nothing in any of the four repositories imports
  it. It adds no export to `dsh-compat-spec`, `dsh-plugin-kit`,
  `dsh-compat-platform` or `dsh-agent-test-driver`, and no interface of those four
  changes.
- **Not a Loader run.** It replays one existing record. It does not re-run the
  Loader, does not re-collect any observation, and produces no new run.
- **Not a certificate.** `certification` is `false` in every result. A record is a
  self-report about one run (§7).
- **Input is parsed JSON.** `convertAdmissionHistory` expects the result of
  `JSON.parse`, i.e. plain objects with no accessors. It does not defend against
  getters, proxies or exotic prototypes, and it does not claim to: hostile-value
  hardening is out of scope for this slice. Its leak guarantee is about *its own
  output* — see "Never echoed" below.

## The one supported record

| | |
|---|---|
| run directory | `projects/dsh-plugin-kit/docs/testing/runs/20261102T150305Z-admission-loader/` |
| arm record | `41-arm.json` — `type: "admission/arm"`, `schemaVersion: "admission-prepare/0.1"` |
| run record | `42-run.json` — `type: "admission/run"`, `schemaVersion: "admission-prepare/0.1"` |

### What the converter can and cannot check about "which run this is"

It checks a **format** and an **internal association**:

```
format       arm.type === 'admission/arm' && run.type === 'admission/run'
             && both schemaVersion === 'admission-prepare/0.1'
association  arm.root and run.root are both non-empty strings and equal
```

That is all the record values support. Neither file carries the run directory
name, a file name, a timestamp or a repository path in a checkable form, so the
converter **cannot verify that a given pair of values came from that directory**,
and deriving an identity from the last segment of `root` would be a guess wearing
the costume of a check. The claim "these bytes are the 2026-11-02 run" is the
**caller's**, made by choosing which files to parse, and it is recorded by whoever
executes the conversion — not asserted here.

An earlier draft exported a `runId`/`armFile`/`runFile` triple and implied that
other runs were refused. Nothing compared those values against the record, so the
implication was untrue and the constants were split into `SUPPORTED_RECORD_FORMAT`
(checked) and `RECORD_FILES` (an audit-trail label, not a check).

Within that scope, anything else is refused with a closed `HISTORY_*` code: another
`type`, another `schemaVersion`, an arm and a run whose `root` values disagree or
are absent, a non-record shape, a sparse or absent assertion list, an entry without
a usable string id, and a repeated raw assertion id. There is no second format and
no guess path.

## The expected result for that record: refusal

`convertAdmissionHistory({ arm, run })` returns `valid: false` with
`HISTORY_MISSING_OBSERVATION` and exactly **three** reasons. Three of the 22
required assertions have no observation anywhere in that run. Each gap was
verified by reading the arm script, never by trusting the record's own verdicts:

| case / assertion | why it is missing |
|---|---|
| `admission-admitted` / `reservation-precedes-activation` | The only pre-gate claim probe is `a-claim-held-while-paused` (`experiments/dsh-live-lab/admission/arm.mjs:219-224`). It runs *after* the pause loop at `arm.mjs:182-185`, whose predicate requires `entry.activation?.entered === true` — i.e. after the activation callback already entered. A probe taken after callback entry cannot show that the reservation preceded it. |
| `admission-refused-conflict` / `holder-claim-still-held` | Beta's refusal block (`arm.mjs:238-280`) ends with no reservation probe at all. The nearest claim probes belong to other moments: `a-stale-close-no-effect-on-b-claims` (`arm.mjs:433-437`) runs after beta was admitted on retry (`arm.mjs:387-408`), and `c-claim-held-after-failed-cleanup` (`arm.mjs:499-503`) probes a different plugin in case C. |
| `admission-activation-throw` / `registered-rollback-callbacks-settled` | No entry records the settlement of the callbacks registered before the throw. `d-activation-error-rethrown-by-identity` (`arm.mjs:566-578`) reports `sameObject`/`aggregateSize` — that the rethrown value was the original error and not a cleanup aggregate — and `d-rollback-ran-register-disposer-once` (`arm.mjs:581-589`) counts one disposer. Neither says every registered callback settled. Reading the pair as "settled" would be an inference from what the implementation does: `projects/dsh-plugin-kit/src/admission.js:688-700` awaits `scope.close()` and rethrows the original error only when that close did not fail. That reading is plausible and is why an earlier draft accepted it, but the digest recorded with the run has **not** been re-verified here against the source read today, so the observation is `missing`, not `true`. |

That refusal **is the acceptance result of this slice.** Nothing is filled in to
reach a document: no manufactured `false`, no relabelling to `not-run`, no default,
no caller-supplied boolean.

### Historical binding of the source claims above

The arm script and the fixtures are named by the run's own provenance file
`01-sources-before.sha256` in that run directory, which records a digest for each
of 20 files (`arm.mjs`, `fixtures/admission-core.mjs`,
`fixtures/admission-trace.mjs`, `fixtures/counted-disposer.mjs`,
`projects/dsh-plugin-kit/src/admission.js`, `projects/dsh-plugin-kit/src/cleanup.js`,
…), and `03-sources-diff.txt` is empty, so no tracked source changed across the
run. What that establishes is: *the run recorded which bytes it loaded, and they
did not change during it.* What it does **not** establish here is that the bytes on
disk today equal those digests, because nothing was recomputed — computing a digest
is execution. The mapping is therefore written against the source read today, the
digests are quoted as the run's record rather than as a proof of identity, and
whoever executes this slice should re-derive both and say so.

## The 22 required assertions and where each one is read from

Each row is the entry the audit carries: the raw assertion id in `41-arm.json`, the
field names read, and the comparison rule. Three rows have no source at all: the
audited collection program never recorded them, so there is nothing to read.

### `admission-admitted` (all-hold ⇒ `passed`)

| §6.2 assertion | raw assertion | fields | rule |
|---|---|---|---|
| `reservation-precedes-activation` | — | — | **missing**: the audited collection program did not observe it |
| `activation-ran-once` | `a-activation-callback-count-one` | `callbacks` | `callbacks === 1` |
| `caller-effect-observed-once` | `a-native-register-count-one` | `registers` | `registers === 1` (caller counter) |
| `close-fulfilled` | `a-close-settled-fulfilled` | `settled` | `settled === 'fulfilled'` |
| `close-returns-same-promise` | `a-stale-close-same-promise` | `samePromise` | `samePromise === true` |
| `claim-released-after-close` | `a-claims-released` | `held` | `held === false` |
| `disposer-ran-exactly-once` | `a-counted-native-disposer-ran-exactly-once` | `invocations`, `exact` | `invocations === 1 && exact === true` (caller counted disposer) |

### `admission-refused-conflict` (all-hold ⇒ `refused`, the only case where §5 allows it)

| §6.2 assertion | raw assertion | fields | rule |
|---|---|---|---|
| `refusal-code-conflict` | `b-refused-with-conflict-code` | `code` | `code === 'ERR_ADMISSION_CONFLICT'` |
| `refusal-before-any-callback` | `b-activation-callback-zero` | `callbacks`, `entered` | `callbacks === 0 && entered === false` |
| `contender-activation-ran-zero` | `b-apply-count-differs-from-callback-count` | `activations` | `activations === 0` (caller counter) |
| `contender-effect-ran-zero` | `b-native-register-zero` | `registers` | `registers === 0` (caller counter) |
| `holder-claim-still-held` | — | — | **missing**: the audited collection program did not observe it |

### `admission-activation-throw` (all-hold ⇒ `passed`)

| §6.2 assertion | raw assertion | fields | rule |
|---|---|---|---|
| `activation-entered-then-threw` | `d-activation-entered-and-registered` + `d-activation-error-rethrown-by-identity` | `entered`, `sameObject` | `entered === true && sameObject === true` |
| `registered-rollback-callbacks-settled` | — | — | **missing**: the audited collection program did not observe it |
| `rethrow-same-error-identity` | `d-activation-error-rethrown-by-identity` | `sameObject` | `sameObject === true` |
| `rollback-disposer-ran-exactly-once` | `d-rollback-ran-register-disposer-once` | `invocations`, `exact` | `invocations === 1 && exact === true` |
| `claim-quarantined-after-throw` | `d-claim-quarantined-after-activation-throw` | `held` | `held === true` (the probe's own reservation was refused) |

### `admission-cleanup-failure` (all-hold ⇒ `passed`)

| §6.2 assertion | raw assertion | fields | rule |
|---|---|---|---|
| `close-rejected` | `c-close-rejected-independently` | `closeSettled` | `closeSettled === 'rejected'` |
| `close-rejection-code-cleanup-failed` | `c-close-rejection-code` | `code` | `code === 'ERR_CLEANUP_SCOPE_FAILED'` |
| `disposer-ran-exactly-once` | `c-register-disposer-ran-exactly-once` | `invocations`, `exact` | `invocations === 1 && exact === true` |
| `claim-not-released-after-failed-cleanup` | `c-claim-held-after-failed-cleanup` | `held` | `held === true` |
| `later-reservation-conflicts` | `c-claim-held-after-failed-cleanup` | `code`, `conflicts` | `code === 'ERR_ADMISSION_CONFLICT' && conflicts.length > 0` |

Two assertions read one probe (`d-activation-error-rethrown-by-identity`,
`c-claim-held-after-failed-cleanup`) through different fields: one probe can support
more than one assertion, and the audit says so per field.

The three gaps are recorded as an **empty source list**, not as a missing probe id.
That distinction is the whole anti-bypass property: `evaluateAssertion` returns
`missing` before it looks at the record, so appending an entry named like the probe
those assertions would need changes nothing. There is deliberately no
`requiredProbe` to append — naming a probe contract for a future instrumentation
is a different task, and this table does not pre-empt it.

The wording matters too: these say *the audited historical collection program did
not observe this*. They do **not** say that `admission-prepare/0.1` as a format
cannot record it — another collector of the same version is outside this slice's
support scope and was not read.

## Never read

`ok`, `status`, `assertionsHold`, `selfCheck`, `problems`, `missing`,
`coveredAssertions`, `expectedAssertions`, `steps`, `validatedAt` and every other
aggregate verdict are ignored. §6.4 rule 2 says `ok: true` is not evidence for a
passed assertion, so a forged `ok: true` cannot hide a contradicting detail: a
detail that fails its rule becomes an observed `false`, and flipping every `ok` to
`false`, or rewriting every aggregate field, changes nothing at all. The detail
fields that *are* read are caller-owned: `registers`, `invocations` and `exact` come
from the caller's own trace and counted disposer wrapper
(`experiments/dsh-live-lab/admission/fixtures/admission-trace.mjs`,
`fixtures/admission-core.mjs:226-246`), never from a host registry table.

## Never echoed

Every audit entry carries the record *file name*, the *raw assertion id* as
described by the source table, the **field names** read, and the authored rule
text. It never carries a field value, an error message, a filesystem path, a module
URL or the record's `notes` text — the records contain absolute paths and a
`file://` coordinator URL, and §4 forbids echoing producer text.

Refusal details follow the same rule: the duplicate-id message names the *entry
position* and never repeats the id, because a raw id is producer text that can
contain anything, including a path or a secret.

## API

```js
import {
  convertAdmissionHistory,     // ({ arm, run }) -> conversion
  composeAdmissionEvidence,    // ({ arm, run }, options) -> refusal gate
  ASSERTION_SOURCES,           // the source table (the audit's own material)
  CONVERSION_CODES,            // closed HISTORY_* refusal codes
  SUPPORTED_RECORD_FORMAT,     // the format actually checked
  RECORD_FILES,                // the file names this slice was read from (label only)
} from './converter.mjs';
```

```js
const conversion = convertAdmissionHistory({ arm, run });
// {
//   valid: false, certification: false,
//   codes: ['HISTORY_MISSING_OBSERVATION'],
//   reasons: [{ code, caseId, assertionId, record, detail }],
//   audit:   [{ caseId, assertionId, verdict: 'observed'|'missing', observed: boolean|null,
//               rule, sources: [{ record, assertionId, fields: [name] }], note }],
// }
// valid: true would also carry `evaluation: { cases, limitations }`; no input to
// this slice produces it, because three assertions have no source.
```

### The refusal gate

```js
const composed = composeAdmissionEvidence(
  { arm, run },
  {
    validateAdmissionEvidence,     // projects/dsh-compat-spec/src/admission-evidence.js
    projectAdmissionEvidence,      // projects/dsh-agent-test-driver/src/admission-evidence.js
    diagnoseAdmissionEvidence,     // projects/dsh-compat-platform/packages/analyzer/src/admission-diagnostics.js
  },
);
// { valid: false, certification: false, conversion, issues: [], reasons, audit,
//   seams: { injected: [...three names...], calls: 0 } }
```

The three seams are injected; the module imports none of them. They are
**validated but never called**: the conversion runs first, and an incomplete
conversion returns before any downstream module is asked anything. `seams.calls`
states that in the result instead of leaving the caller to infer it, and a test
measures it with spies.

**This slice does not connect the success chain.** Projection, validation and
diagnosis are not wired here, so no document, summary or findings can be produced
from a historical record in this batch — the absence of those members is a property
of the code, not of the record. If a complete conversion ever arrived it would be
refused with `HISTORY_COMPOSITION_NOT_CONNECTED` rather than forwarded, because
forwarding means shipping a document whose chain never ran.

There is no parameter through which an assertion verdict can enter the gate: no
`evaluation`, no boolean map, no status, no document. The only input is the record
pair.

## Tests

`converter.test.mjs` covers: the source table against the protocol's own
`ASSERTION_IDS`/`REQUIRED_CASE_IDS`; the three empty-source assertions and their
wording; the real record refused with exactly those three gaps; the 22-entry audit
(19 observed, 3 missing) with no boolean on a missing entry; an input that appends
the probes the run never took still refusing; a fully forged record (`ok: true`,
`status: "passed"`, `assertionsHold`, `selfCheck`) still refusing; a contradicting
detail with `ok: true` becoming an observed `false`; every `ok` flipped to `false`
and every aggregate rewritten changing nothing; a deleted field; wrong-typed
fields (`callbacks: '1'`, `held: 'false'`, `registers: null`); a repeated id whose
value is a path-like secret and is not echoed; a mismatched arm/run pair; absent
roots; unsupported type, version and missing version; non-record inputs; sparse and
absent assertion lists; entries with no usable id; determinism, order-independence,
non-mutation and freezing; the gate calling none of the three seams, carrying the
audit through, ignoring smuggled `evaluation`/`observations`/`statuses`/`document`
keys, and rejecting a missing or non-function seam.

There is no synthetic success fixture in the test file. The success chain is not
connected in this batch, and a complete conversion is unreachable while three
assertions have an empty source list, so that branch has no input that could reach
it and is left unexercised rather than faked.

## Execution status

**Nothing here has been executed.** No `node`, no test run, no syntax check, no
build, no installer was run while writing these files; every expectation in the
test file was written by reading the records, the arm script and the three module
sources. The run command is for whoever owns execution:

```
node --test experiments/admission-history-conversion/converter.test.mjs
```

No source hash of the record is included anywhere in this slice: hashing the files
is IO, the converter is pure, and the digest of the exact bytes converted belongs to
the executor, recorded by them rather than fabricated here. The same applies to the
digests quoted under "Historical binding": they are the run's own recorded values,
not a re-derivation.

## Disclosure

- An earlier read-only audit of this slice used shell utilities (`bash`/`ls`;
  `find`/`grep`/`sed`/`cat`/`wc`; a `python` JSON reader). Those reads wrote
  nothing, ran no node and no test, and are **not** acceptance evidence.
- While authoring this slice, one further read-only shell command
  (`ls experiments/ && ls docs/requirements-and-design/`) was executed by mistake;
  it only listed two directories, wrote nothing, and is likewise not evidence.
  No other shell, node, syntax-check, test, build or install command was run.

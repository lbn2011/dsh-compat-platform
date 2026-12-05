# Compatibility lab — a fact report

A minimal prototype plus conformance suite for a plugin compatibility protocol on
top of the **installed** Cordis. No production dependencies, `node:test` only.

This file is written as a report of **what was actually verified, against what,
and what remains unsupported**, rather than as a proposal. Read the "Not
supported" section before citing anything here.

---

## Lead review addendum

Independent rerun confirmed the original 36 tests. An additional `test/review-gaps.test.js` contains three passing **limitation reproduction** tests: concurrent dispose returns before the original cleanup finishes; failed same-owner replacement loses the old service; broker-only shutdown clears bookkeeping but retains installed resources. These are acceptance blockers, not successful repairs. Total suite now has 39 tests; never describe that count as 39 compatibility guarantees. This prototype must not replace a production lifecycle coordinator. Full design and evidence classification: [candidate design](../../docs/requirements-and-design/2026-10-31-plugin-compatibility-design.md).

## 1. What this lab is (and is not)

It is an experiment directory (`experiments/compatibility-lab/`), not a product
package. It imports the host's Cordis from the installed location instead of
vendoring a copy, so the lifecycle behaviour measured here is the real one:

| Fact | Value |
| --- | --- |
| Host root | `/www/server/nodejs/v24.21.0/lib/node_modules/@deepseek-ai` |
| Cordis version | `4.0.5` |
| Node used | `v24.21.0` (`engines: >=22`) |
| Production dependencies | none (`dependencies: {}`, `devDependencies: {}`) |
| Test runner | `node:test` |
| Source size | 1,274 lines under `src/`, 736 lines of tests, 436 lines of plugins |

### Evidence ladder

`src/protocol.mjs` defines four levels and refuses unknown ones. Every claim in
this report is tagged with the level it reaches:

| Level | Meaning |
| --- | --- |
| `real-cordis` | exercised against the installed Cordis 4.0.5 lifecycle |
| `simulated-host` | a stand-in context implements the rules; **not** the host |
| `synthetic-version` | version strings inside one project, never real cross-version |
| `documented` | read from source/types only, not executed |

A `synthetic-version` result never borrows cross-version wording; that rule has
its own test (§1).

---

## 2. Recompute everything

From `experiments/compatibility-lab/`:

```bash
node --test test/*.test.js        # 36 tests, 36 pass, 0 fail
node --test test/contract.test.js # 19 tests — protocol rules only
node --test test/cordis.test.js   # 17 tests — real Cordis lifecycle
```

`npm test` runs the same command (`node --test test/*.test.js`). Two caveats
found while doing this:

* `node --test test/` **fails on Node 24** with `MODULE_NOT_FOUND`; the glob form
  above is the one that works. The `package.json` scripts were rewritten to the
  working form and the five scripts that pointed at files which do not exist
  (`test:cordis` → `test/cordis-runtime.test.js`, plus `test:adapters`,
  `test:model-route`, `test:synthetic`, `report`) were removed rather than left
  dangling.
* `npm` is not on `PATH` in this environment; call `node --test` directly.

Per-file baselines for a regression diff: `test/contract.test.js` is 19 tests,
`test/cordis.test.js` is 17, total 36, all passing.

---

## 3. What the protocol actually guarantees

Each clause below names the test that pins it. All of these run against the real
Cordis unless marked otherwise.

### §2 Namespacing
Resource names are namespaced kebab-case (`owner:slug`). Bare host keys are
refused when `strictNames` is on, and the legacy adapter maps a bare name into
its owner namespace instead of letting it collide with a host key.

### §3 Coexistence — exactly three strategies
`exclusive`, `isolated`, `fallback`. There is deliberately **no** `replace`:
"last registration wins" is the failure mode, not a strategy. Covered by:
`§3 conflict strategies are exactly three, and "replace" is not one of them`,
plus one test each for reject-the-challenger, isolated coexistence, and
degrade-leaves-a-warning, plus a same-owner duplicate check and an
unknown-strategy-fails-loudly check.

`isolated` uses *two* real Cordis mechanisms together, and both matter:

* `ctx.isolate(name, label)` (`cordis/lib/index.js:1723-1726`) isolates **one
  service name** per child context — `name` is a service name, not an owner id.
  `label` is a symbol that defaults to a fresh unique one, and two isolates with
  the same service+label share a scope. So a registration that isolates several
  resources must isolate each service separately; `src/broker.mjs` keeps one
  child context per service name.
* Because the label is a `Symbol`, it cannot be interpolated into a string. An
  early version of the broker keyed holds with `` `${scope}\u0000${name}` `` and
  crashed with `TypeError: Cannot convert a Symbol value to a string`; holds are
  now keyed by a stable `isoN:name` id.

### §4 Release, once, in reverse
Every acquisition (a provided service, an effect) is recorded and released
**newest first, exactly once**. A second `dispose()` on the same handle replays
nothing.

### §5 Failure rollback
A registration that throws mid-way releases everything it acquired, in reverse,
before the install promise rejects. The wrapper error preserves the original
diagnosis (`innerCode`, plus the offending fields republished on `details`) so a
caller can tell "conflict on `acme-cache:kv`" from "generic failure".

### §6 Negotiation before any work
With a host manifest present, requirements are checked **before the first
acquisition**, so a refusal leaves zero residue and never reaches the plugin
body. A missing *optional* capability degrades; it never blocks.

### §7 Cross-plugin collaboration
A provider publishes a frozen typed contract under its own namespace; a consumer
resolves it through the context and gets either the contract or a declared
degrade — never a private channel into another plugin's internals.

### §8 Model routes (simulated)
Routing provider + agent options validation is exercised through a stand-in
provider. **This is a simulation** — see §5 below on why it is not an allowlist.

---

## 4. The two defects this lab found in its own broker

Both were real code bugs, found by running against the real host rather than by
reading it. They are recorded because the same mistakes are easy to repeat.

### 4.1 The effect contract is not symmetric

`Fiber#_execute` (`cordis/lib/index.js:1135-1168`) runs the effect body
**immediately** and keeps what it **returns** as the disposer. So:

```js
ctx.effect(() => () => cleanup())   // correct: body runs now, returns the cleanup
ctx.effect(() => cleanup())         // WRONG: cleanup runs NOW, returns undefined
```

An earlier broker accepted "a function" as either a cleanup or a setup and
guessed by wrapping it, which meant a bare cleanup ran at *registration* time and
then again at release. The corrected rule in `src/broker.mjs` runs the body once,
and branches on the **observed** result:

* returns a function / `null` / `undefined` → setup shape; Cordis is handed
  `() => returned`, so the body never runs twice;
* returns anything else → the body already did its work and produced a bare
  value: refused as `Invalid effect` with the owner named, because the side
  effect genuinely happened and treating it as a cleanup would hide the defect.

Residual limitation, stated rather than papered over: a bare cleanup that returns
`undefined` is indistinguishable from a setup returning nothing, so it is
registered as a no-op disposer after its body has already run. Cordis behaves the
same way (`ctx.effect(fn)` with a bare cleanup throws `Invalid effect` *after*
running it), so the broker is not weaker than the host — but callers who want
release-time work **must** write `api.effect(() => cleanup)`.

### 4.2 Release keyed on a name lets a stale generation delete a newer instance

This is the regression the task asked for. A generation counter alone does not
prevent it: if dispose removes "whatever currently holds `acme-cache:kv`", an old
registration finishing late removes its successor.

The broker keys release on the **hold object**, so:

| Regression test | What it proves |
| --- | --- |
| `§9 a stale dispose cannot delete a newer generation holding the same name` | disposing generation 1 after generation 2 took over leaves `acme-cache:kv === 'gen-2'`, and `auditDrift()` is empty |
| `§9 disposing the same handle twice is a no-op, never a second delete` | a replay cannot remove a live successor |
| `§9 effects run only at release, newest first, exactly once` | no work before release; reverse order; replay-free |
| `§9 an effect that returns a non-cleanup is refused, and its work is not hidden` | the eager body is reported honestly, and the refusal leaves no residue |
| `§9 the same name may be re-provided by a new generation after release` | normal re-registration still works |
| `§9 a dispose during plugin unload leaves the replacement fiber intact` | isolated holds use distinct labels and never share a scope |

The same-owner re-install path also had to change: Cordis rejects a duplicate
`provide` (`service "<name>" has been registered at <owner>`) while the old
fiber still holds the name, so the broker releases the superseded hold first and
tracks that promise so the registration's own release still awaits it.

---

## 5. Service shape: read view vs. install

The published `dsh-lab:broker` service is a **read-only view**: `list`, `get`,
`holdsOf`, `failures`, `epoch`. It deliberately does **not** expose `install`.
A joining mount does not extract `install` from the service value; it asks the
adapter which broker currently owns this context (`currentBroker(service)`).

The reason is a capability bound: the service value is handed to every consumer
through the context, and publishing `install` on it would make every consumer
able to mutate the registry. Installs therefore stay with the host plugin that
created the broker, and consumers resolve data only.

Two host facts constrain this design:

* `ctx.provide(name, value)` (`cordis/lib/index.js:800-825`) takes exactly two
  arguments and returns an async disposer; a duplicate in the same scope throws.
  There is no runtime "availability" argument.
* A service provided **inside** a fiber is invisible to a strict
  `ctx.get(name)` until that fiber is `ACTIVE` (`ReflectService._getImpl`
  returns `undefined` while `impl.fiber.state !== 2`). So the adapter creates the
  broker on the **root context before** `ctx.plugin(...)`, not inside `apply`;
  creating it inside the fiber made `brokerByService.set(ctx.get(...))` receive
  `undefined` and threw `Invalid value used as weak map key`.

---

## 6. Not supported — read this before citing the lab

These are **out of scope, not "coming soon"**. None of them is approximated and
presented as done.

1. **No atomic publish.** Registrations are sequential acquisitions with
   rollback-on-failure. There is no two-phase commit, no "all N resources appear
   at once" window, and a concurrent reader can observe a partial registration
   between two `provide` calls.
2. **No whole-host boot.** The lab mounts plugins on a fresh `Context` it
   creates. It never boots the actual DSH host, never loads the host's real
   plugin set, and never touches host configuration.
3. **No browser E2E.** Nothing here drives the Web GUI, a page load, or any
   client-side plugin bundle. Every test is Node-side.
4. **No real cross-version compatibility.** Version handling is exercised with
   **`synthetic-version`** strings inside this one project. Two different Cordis
   *versions* were never both installed, and no plugin here has been run against
   a second host release. Any claim about upgrading between releases would be
   unsupported by this lab.
5. **Model validation is a simulation, not an allowlist.** `§8` routes requests
   through a stand-in provider and validates field shapes. It does **not** read
   the host's real model configuration, and it does **not** grant permission to
   call anything. The model catalog exposed by a provider is **advisory**
   metadata; `knownModels` must never be presented or reused as an allowlist of
   what a host permits. A route that resolves here is a locally consistent
   description of a request — nothing more.
6. **Also unsupported:** persistence across process restarts, hot reload of a
   mounted plugin set, concurrency/ordering guarantees between two brokers, and
   any security claim about a service value that a consumer obtained from the
   context.

---

## 7. What the legacy protocol already had

The legacy plugin path in this lab is evidence **against** novelty claims, and
the tests are written that way:

* `plugins/legacy-adapter/adapter.mjs` wraps an existing legacy plugin with one
  glue line — bare resource names are mapped into the owner namespace, declared
  services are readable, and an **undeclared** service or event is refused
  (`UNSUPPORTED_CAPABILITY`). A legacy plugin's `dsh-lab:broker` read works
  precisely because its manifest declares that service.
* Cleanup hooks, a generation counter and a conformance suite **already existed**
  in the legacy protocol. The contract tests for them are conformance tests, not
  new inventions.
* What is genuinely new here is narrow: the `effect` shape rule from §4.1, and
  generation-safe release keyed on the hold object rather than the name (§4.2).
  Everything else in this report is either faithful re-implementation or
  measurement of the host.

An early version of one legacy test asserted that reading `dsh-lab:broker`
should throw, which **contradicted its own manifest**. That was a test defect,
not a code defect, and it was fixed in the test — the adapter was not loosened to
make it pass.

---

## 8. File map

```
src/protocol.mjs          the rules: names, evidence ladder, strategies, negotiation
src/broker.mjs            the broker: holds, generations, effect shape, release
src/host.mjs              loads the INSTALLED cordis by path (no vendoring)
src/routing-provider.mjs  simulated model routing (§8, simulated-host)
src/agent-options.mjs     agent option validation (§8, simulated-host)

plugins/cordis-adapter.mjs         real Cordis mount; owns createBroker + currentBroker
plugins/cache-provider/plugin.mjs  provider: acme-cache:kv + acme-cache:contract
plugins/report-consumer/plugin.mjs consumer: degrades without acme-cache:contract
plugins/legacy-adapter/            legacy plugin → protocol shim, with manifest enforcement

test/contract.test.js  19 tests — protocol rules, no host
test/cordis.test.js    17 tests — real Cordis 4.0.5 lifecycle
```

`reports/` is empty: the lab produces no report artifacts, and the `report`
script was removed rather than left pointing at a file that never existed.

# profile-export-fixture — candidate design

Status: **MODULE UNIT TESTS PASSED; REAL CLI EXPORT NOT RUN.** Observation 35/35,
capture 21/21 and preparation 42/42 passed in the serial bounded
[unit recheck](../../projects/dsh-compat-platform/docs/testing/2026-11-07-profile-export-unit-split-recheck-2.md).
Earlier refusals and failures remain in that record's history index. These tests do
not establish actual CLI execution, fixture resolution or export success. Facts marked *(src)* are
read from the pinned upstream `ce7073d51254c26cd63b22a60835b8f948deb447`
(`.cache/upstream`) or the existing build checkout
(`experiments/dsh-live-lab/build-checkout`).

Provenance disclosure: while preparing this design I ran read-only shell inspections
(`ls`, `sed -n`) against the build checkout and `apps/cli/lib/bin.js`; other reads used
the read/grep/glob tools. That initial design work was therefore **not** command-free;
at that stage the dsh CLI, node, builds and tests had not run. Subsequent module unit
tests are recorded above; the real CLI export has still not run.

Internal module exports (`prepareProfile`, `loadProfileDirectory`, `renderConfigDump`,
…) are source facts about the pinned tree, **not** published sub-path APIs
(`apps/cli/package.json:170-177` exports only `./profile-boot`, `./lib/*`,
`./package.json`). Do not build a contract on them.

## What this fixture is for

An **isolated export may mutate the profile it exports**: the launcher initializes,
rewrites and can drop entries in the target profile directory *(src:
`profile-boot.ts:194-200`; `profile.ts:684` → `:612-619`; `:742` → `:229-237`)*. This
fixture pins that behaviour on a disposable profile under a throwaway `$DSH_HOME`, so
later work observes the real launcher instead of re-implementing composition. It never
targets a real home and never certifies anything.

## Launch candidate (existence confirmed, execution NOT verified)

Entry point: `bin.dsh = lib/bin.js` *(src: `apps/cli/package.json:14-16`)*. The Lead
confirmed `apps/cli/lib/bin.js` exists by reading it; my own read shows ESM with bare
imports of `@deepseek-ai/dsh-app-boot`, `@deepseek-ai/dsh-home-paths` and `commander`
(`lib/bin.js:2-4`), so it needs `apps/cli/node_modules` present. Whether it loads and
runs is **unverified**.

```
NODE=<node matching engines.node ">=24.9.0">      # apps/cli/package.json:178-180
CLI=<checkout>/apps/cli/lib/bin.js
HOMEDIR=<fresh mktemp -d>                          # becomes $DSH_HOME, never a real home
env -i PATH="$PATH" HOME="$HOMEDIR" DSH_HOME="$HOMEDIR" \
  "$NODE" "$CLI" --profile probe --dump-config
```

Flag facts *(src: `apps/cli/src/args.ts:168-173`, resolver `:111-136`, dispatch
`apps/cli/src/bin.ts:55-63`)*: `--profile` is required and `<name> --dump-config` is
equivalent (`:206-208`); the dump is boot-free and rejects trailing app arguments
(`:125-127`); the three dump flags are mutually exclusive (`:119-121`);
`--dump-default-config` refuses `--patch` (`:132-134`); the reserved name `desktop` is
refused (`:83-87`, `:183`). Skipped-patch warnings go to stderr, not to the document.
The document's exact boundary and stability are **pending runner review**; this README
does not characterise them.

## Fixture layout committed here

`resolveProfileDir(name, home)` = `<home>/profiles/<name>`, rejecting `''`, `/`, `\`,
`.`, `..`, `node_modules` *(src: `profile.ts:165-171`)*. All names below are custom and
non-shipped, so no shipped-template path can be entered.

```
experiments/profile-export-fixture/
  README.md
  profiles/probe/package.json                       # S1 manifest
  profiles/probe/cordis.patch.yml                   # S1 user layer
  profiles/probe/node_modules/@fixture/dsh-bundle-probe/{package.json,cordis.patch.yml}
  profiles/denied/package.json                      # S2 manifest
  profiles/denied/node_modules/@fixture/dsh-bundle-probe/{package.json,cordis.patch.yml}
  profiles/script-probe/package.json                # S3 manifest
  profiles/script-probe/cordis.patch.yml            # S3 user layer
  profiles/script-probe/node_modules/@fixture/dsh-bundle-probe/{package.json,cordis.patch.yml}
```

Formats, read before writing:

- The profile manifest is `package.json` with `dsh.profile.bundles: string[]`, parsed
  and shape-checked by `readProfileManifest` *(src: `profile.ts:548-562`, consumer
  `:684-685`)*. No `dependencies` entry is needed: the dump never installs.
- A bundle manifest declares `dsh.bundle.patch` as a string or a list, resolved to
  absolute paths by `bundlePatchPaths` *(src: `profile.ts:54-71`)*; `dsh.bundle.platforms`
  is omitted so `assertBundlePlatform` allows every host *(src:
  `bundle-platform.ts:25-31`)*; `engines.dsh` is absent, so no compatibility
  requirement exists.
- Bundle resolution is **installation anchor first**, then the profile's own
  `package.json` *(src: `resolveBundleDir` / `packageDirFromAnchor`,
  `profile.ts:629-662`; the installation-first order is stated as the contract at
  `:639-644`)*. The fixture bundles are placed in each profile's `node_modules`, and
  they can only win because the installation has no package of that name — that is a
  **property to be checked, not an established fact**. Before any execution, walk both
  official anchors for `@fixture/dsh-bundle-probe` and require the canonical hit to be
  that profile's own directory; for `@fixture/dsh-bundle-absent` require that no
  candidate holds a `package.json`. If either check fails, the run must be refused
  rather than reinterpreted.
- `removeLinkProjections` only unlinks symlinks pointing into
  `.dsh-module-fallback/node_modules` *(src: `profile.ts:229-237`)*, so these real
  directories survive — also a source reading, not an observed run.
- The three bundle copies keep the fixture self-contained with no install step; they
  are not evidence that resolution picks them.

`cordis.yml` is deliberately absent: `prepareProfile` rewrites it unconditionally to
the empty root entry list before dumping *(src: `profile-boot.ts:194-200`, constant
`:81-88`)*, so a committed copy would only mislead.

## Scenarios

S1 `probe` — **normal composition.** Bundles: `@fixture/dsh-bundle-probe`. The bundle
layer inserts a fixed marker row `fixture-probe-marker`; the profile user layer patches
that same id, so layer order (bundle → user) is observable through one stable row.

S2 `denied` — **a bundle that cannot be resolved may not become a launch failure.**
Bundles: the resolvable fixture bundle plus `@fixture/dsh-bundle-absent`. That the
absent name is unresolvable everywhere is **not asserted here**; it must be established
by the pre-flight anchor walk above. Per source, `loadProfileDirectory` catches
resolution errors into `skippedBundles` *(src: `profile.ts:689-706`)* and
`prepareProfile` reports them to stderr *(src: `profile-boot.ts:197`;
`reportSkippedBundles` `profile.ts:114`)*.

Acceptance is **not** "stderr is non-empty": that admits any unrelated warning. It must
match the fixed missing package name together with the report line's own prefix and the
resolution diagnostic carried in its reason — `dsh: skipping profile bundle
"@fixture/dsh-bundle-absent":` plus `cannot resolve profile bundle`
*(src: `profile.ts:114-116` for the report line, `:658-661` for the reason text)*. The
matched text is kept only in the private run artifact; this directory stores no
captured output. Exit code `0` is necessary but not sufficient, and a non-zero exit must
**not** be recorded as the expected success.

S3 `script-probe` — **`!!js` scalars are printed, not evaluated.** The user layer
carries two expressions over two independent env sentinels (`DSH_FIXTURE_PROBE_A`,
`DSH_FIXTURE_PROBE_B`). Source expectation: the dump path prints these scalars
literally and imports no plugin module (contrast `dump-config-schema`, whose
`collectConfigSchemas` does `loader.import` per row, `config-schema/collect.ts:201`).
The checkable expectations are only: the fixed expression text appears verbatim, and
the actual sentinel values are not substituted into it. Whole-document identity across
two runs is **not** claimed: `groupedDump` emits origin / `patched by` comments and
paths that vary with the home *(src: `packages/boot/app-boot/src/index.ts:696-724`)*,
and no such comparison has been run.

## Not in scope

`--dump-config-schema` (imports plugin modules), `--from-default-profile` (deletes and
recreates the target profile), any real `$DSH_HOME`, any install (`dsh plugin …`),
committed capture of expected output, the production host, any modification of
`.cache/upstream` or the build checkout, and any executor for these profiles.

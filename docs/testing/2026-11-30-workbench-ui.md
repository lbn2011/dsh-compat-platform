# Workbench frontend verification · 2026-11-30

## Scope

The sidebar main panel and the existing Settings entry frame `/compat-diagnostics`. The embedded page groups the 14 stable operations into five views. Settings adds three forms for listing and saving revision-bound shim preferences and requesting a confirmed isolated experiment. The original envelope, page snapshot, log stream, conflict refresh and repair controls remain in the diagnostics tools view.

## Checks performed

From the platform repository, `git diff --check -- packages/host/src/page.js packages/host/src/client.js packages/host/tests/client.test.js` returned successfully. Node v26.13.1 parsed each file below with `node --check`. These are source and syntax checks only.

| File | SHA-256 |
|---|---|
| `packages/host/src/page.js` | `05576a3ca667b17be73f38ed77d419478b25ac256ac76d62f740de2eeaabfb41` |
| `packages/host/src/client.js` | `e9ca58c0ddf4fa999fd70c346d941480a63fd816ee9c1c4110d9c798204f1599` |
| `packages/host/src/workbench-browser.js` | `dc60f4e87612151bd9720323ca9cee4756cb6a7de2e4513aa1559677b6e3ebda` |
| `packages/host/src/workbench-view.js` | `081b6a923c5143c00ddcc92095b8417327aa51eb6f78b1821fd0d4c77741c626` |
| `packages/host/tests/workbench-ui.test.js` | `72a8e7c480e8e353fe98c0daea25ac11bb8ac2193274256464dd2301ac0aaad3` |
| `packages/host/tests/client.test.js` | `8a85419f207f7842d88a05a86d87893041311338cc39e737294fcf35526468fb` |

## Experiment outcome rendering — static trace

`packages/host/src/workbench/shim-experiment.js:110` collects each arm's mode, exit code and observed fields. `packages/host/src/workbench/shim-experiment.js:116` requires both expected outcomes for `completed`. Other executed pairs return `incomplete`, and a preflight refusal carries `refused` and a reason. `packages/host/src/workbench-browser.js:141` passes the full result to `evidence()` and retains its JSON under raw evidence. The renderer at `packages/host/src/workbench-browser.js:69` traverses object keys and renders primitive values as text, so `mode`, `outcome`, `mount`, `nativeCall`, and optional `executionMode` and `maxActive` are visible under each arm. The UI displays the supplied status and exit codes independently. This trace used source inspection only.

## Tests authored, execution pending

Form presence and sidebar/Settings registration expectations were written before implementation. Additional cases cover ordered row IDs, explicit preset mode, optional snapshot IDs, shim revision and adapter binding, JSON success, and an explicit server refusal, experiment refusal reasons (operator opt-out, wrong host version, unavailable trusted runner, and a missing-reason fallback), duplicate package names under distinct host IDs, null-adapter save refusal, and saved intent on an unsupported host. Home statistics cases cover distinct scoped row IDs, static findings and runtime conflict counts, including zero versus missing results. Additional regression source checks HTML source selection, archive dry-run, live-to-archive comparison with no fromId, and the first-12-row upgrade default against form controls and serialized inputs. No automated tests were executed. `systemctl is-system-running` reported `Failed to connect to system scope bus via local transport: No data available`. No alternative task-level CPU and memory budget was verified in this session. There is no observed red/green run.

On an authorized task runner, first verify its effective cgroup `cpu.max` and `memory.max` against the task budget, then run `node --test --test-concurrency=1 packages/host/tests/workbench-ui.test.js packages/host/tests/client.test.js packages/host/tests/gui.test.js packages/host/tests/gui-phase3-4.test.js`. The focused tests use fake transport. Authenticated browser interactions, responsive and keyboard navigation, each real backend path, shim storage and real experimental receipts still require integration evidence. No installation, activation or deployment was performed.

#!/bin/bash
# Opt-in only. No DSH/plugin/shim JS runs in this control process.
set +e
set -uo pipefail
REPO=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P) || exit 70
SLICE=$REPO/scripts/shim-experiment
CORE=$REPO/scripts/bounded-runner
RUNS=$REPO/docs/testing/runs
# All three arguments are mandatory: no environment-based enable or target override.
if [ "$#" -ne 5 ] || [ "$1" != --enable-experiment ] || [ "$2" != --plugin ] || [ "$3" != shim-serial-fixture@1.0.0 ] || [ "$4" != --host ] || [ "$5" != 0.2.2-rc.1 ]; then
  printf '%s\n' 'shim experiment disabled/refused: use --enable-experiment --plugin shim-serial-fixture@1.0.0 --host 0.2.2-rc.1' >&2
  exit 70
fi
umask 077
mkdir -p "$RUNS" || exit 73
PREFLIGHT=$(mktemp -d "$RUNS/shim-preflight-XXXXXXXX") || exit 73
printf '%q ' /bin/bash "$SLICE/run.sh" "$@" > "$PREFLIGHT/command.txt" || exit 73
printf '\n' >> "$PREFLIGHT/command.txt" || exit 73
printf 'preflight_dir=%s\n' "$PREFLIGHT"
/usr/bin/env -i PATH=/usr/bin:/bin /usr/bin/python3 -B "$SLICE/policy.py" prepare "$PREFLIGHT" > "$PREFLIGHT/prepare.stdout" 2> "$PREFLIGHT/prepare.stderr"
rc=$?
printf '%s\n' "$rc" > "$PREFLIGHT/prepare.exit" || exit 73
[ "$rc" -eq 0 ] || exit "$rc"
/usr/bin/env -i PATH=/usr/bin:/bin /usr/bin/python3 -B "$SLICE/policy.py" diagnose "$PREFLIGHT" > "$PREFLIGHT/diagnose.stdout" 2> "$PREFLIGHT/diagnose.stderr"
rc=$?
[ "$rc" -eq 0 ] || exit "$rc"
# The bus and any delegated task cgroup are separate evidence. There is no
# writable/delegated-cgroup backend in this entrypoint: absent verified systemd
# ownership is refusal, never reuse of the GUI service or ancestor limits.
/usr/bin/python3 -B -c 'import json,sys; p=json.load(open(sys.argv[1])); sys.exit(0 if p["systemBus"]["exitCode"] == 0 else 70)' "$PREFLIGHT/environment.json"
rc=$?
if [ "$rc" -ne 0 ]; then
  printf '%s\n' '{"status":"refused","stage":"task-envelope","reason":"system manager unavailable; no verified delegated task cgroup","pluginImported":false,"armsStarted":0}' > "$PREFLIGHT/result.json" || exit 73
  printf '%s\n' 'refused before plugin import: cannot establish exclusive task hard limits' >&2
  exit 70
fi
source "$CORE/common.sh" || exit 70
source "$CORE/policy.sh" || exit 70
source "$CORE/host.sh" || exit 70
BR_EXTRA_CONTROL=()
BR_WORKLOAD_EXITS=(0 70 71 72 73)
BR_SETENV=("--setenv=SHIM_PREFLIGHT=$PREFLIGHT")
BR_SELECTED_INPUTS=("$SLICE/policy.py" "$PREFLIGHT/manifest.json" "$PREFLIGHT/installation-gate.json")
while IFS= read -r file; do BR_SELECTED_INPUTS+=("$file"); done < <(/usr/bin/python3 -B -c 'import json,sys; print("\n".join(json.load(open(sys.argv[1]))["files"]))' "$PREFLIGHT/manifest.json")
(
  set +e
  set -uo pipefail
  br_host_run "$CORE" "$SLICE/run.sh" "$SLICE/payload.sh" "$RUNS" shim-experiment
  rc=$?
  printf 'run_dir=%s\nacceptance_exit=%s\n' "${BR_RUN:-not-created}" "$rc"
  exit "$rc"
)
exit "$?"

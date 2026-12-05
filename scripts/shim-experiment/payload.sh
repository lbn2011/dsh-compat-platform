#!/bin/bash
set +e
set -uo pipefail
REPO=$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P) || exit 70
SLICE=$REPO/scripts/shim-experiment
CORE=$REPO/scripts/bounded-runner
source "$CORE/common.sh" || exit 70
source "$CORE/policy.sh" || exit 70
source "$CORE/envelope.sh" || exit 70
[ "$#" -eq 2 ] || exit 70
br_unit "$1" && br_path "$2" && [ -d "$2" ] || exit 70
BR_UNIT=$1 BR_RUN=$2
shim_payload() {
  local rc
  br_envelope_enter "$BR_UNIT" "$BR_RUN"; rc=$?
  [ "$rc" -eq 0 ] || return "$rc"
  # No syntax probe, JS process, plugin or sandbox is started before the envelope.
  br_path "${SHIM_PREFLIGHT:-}" && [ -f "$SHIM_PREFLIGHT/manifest.json" ] || return 70
  br_evidence_gate || return 73
  cp -- "$SHIM_PREFLIGHT/manifest.json" "$BR_RUN/manifest.json" || return 73
  cp -- "$SHIM_PREFLIGHT/installation-gate.json" "$BR_RUN/installation-gate.json" || return 73
  /usr/bin/env -i PATH=/usr/bin:/bin NODE_OPTIONS="$BR_NODE_OPTIONS" /usr/bin/python3 -B "$SLICE/policy.py" pair "$BR_RUN"
  return "$?"
}
shim_payload
rc=$?
br_payload_finish "$rc"
exit "$?"

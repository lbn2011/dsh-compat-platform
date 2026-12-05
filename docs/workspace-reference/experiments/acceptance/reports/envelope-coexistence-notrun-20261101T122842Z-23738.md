# Coexistence envelope — one authorized invocation: NOTRUN (memory gate)

**Verdict: NOTRUN** — refused by the envelope's own single-sample gate. Not a test failure, not a product failure.

- Invoked exactly once: `bash ./envelope.sh`, cwd `/root/dsh-ecosystem-spec/experiments/dsh-live-lab/coexistence`. No retry, no second memory probe.
- Gate output: `memory: available=1153MiB gate=1700MiB (single sample, no retry)`
- Exit: `ENVELOPE_EXIT_CODE=64` (`refused`), `reason=preflight:memory_below_gate:1153<1700`
- Receipt (890 B, 16 lines): `experiments/acceptance/reports/20261101T122842Z-coexistence-23738-4468/receipt.txt` — `workload_evidence=none`, `requested_limits=type=exec memory_max=1536M swap=0 tasks=32 runtime_max_sec=120 node_heap_mb=1024`
- No `unit.log`, no `coexistence-evidence.json` anywhere under `reports/`, no `coex-env-*` unit loaded, `flock` on `.acceptance.lock` released (`lock_free`), no node/bwrap/in-unit processes remain.
- Preflight itself was clean: systemd-run, systemctl, bwrap, timeout, sha256sum, busctl, flock all present; `build-checkout` HEAD = `ce7073d51254c26cd63b22a60835b8f948deb447` = run.mjs `PINNED_BASELINE_COMMIT`.

Note on evidence tier: this refusal is **real host state**; no mocked units are involved anywhere in this invocation. Zero of the three real headless Loader cases (same-name-conflict, dependency-unload, stale-cleanup) executed — none is claimed passed or failed. Envelope limits exist only as requested literals in the receipt; nothing was observed, because no unit ever existed.

Baseline unit suite 167/167 remains previously accepted and was not rerun. Historical reports untouched (`20261101T122157Z-coexistence-18250-27167`, `analyzer-*.md/.log`, `unit-envelope-*.log`, `runtime-evidence-first.*`).

Continuing requires fresh explicit authorization once MemAvailable ≥1700 MiB.

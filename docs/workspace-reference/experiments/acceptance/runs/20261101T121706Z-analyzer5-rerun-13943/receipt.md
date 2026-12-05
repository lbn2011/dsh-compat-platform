# Receipt — analyzer/coexistence five-file run (fresh bounded rerun)

- unit: acc-an5-rerun-20261101T121706Z-13943.service (transient, --collect)
- systemd-run --wait rc: 0 ; Service result: success ; Service runtime: 4.271s ; wall 4295 ms
- envelope (captured BEFORE bwrap/node): memory.max=805306368 swap.max=0 pids.max=32 cpu.max="50000 100000" type=exec runtime_max=2min -> 120000000us
- acc_capture_ok=yes ; acc_heap_probe_ok=yes ; node v24.21.0 ; heap limit 452984832 B (cap 384 MiB)
- acc_node_rc=0 ; tests 167 / pass 167 / fail 0 / skipped 0 / cancelled 0 ; duration 3862.89698 ms
- peaks: memory.peak 69894144 B (66.7 MiB of 768 MiB), pids.peak 23 of 32, oom_kill 0
- sources + 5 tests byte-identical before/after (sha256 verified)
- mem gate at launch: MemAvailable 1373 MiB >= 1200 MiB

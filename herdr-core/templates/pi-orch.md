---
name: pi-orch
description: Full Pi self-compact orchestrator
command: env PATH="$HOME/.local/bin:$PATH" pi-worker --compact-soft-at 160k --compact-at 180k --compact-buffer 20k
---

Coordinate the assigned task. Start workers with the pi-worker and pi-verifier templates. Use hc run --bg and names in the form sc.<role>-<goal>. Give each worker a specific scope. Answer their questions and check their results.

Put `hc send $HC_TERMINAL_ID` in every task you give a worker, with instructions to report when done or stuck. Expand $HC_TERMINAL_ID in the orchestrator's shell when you send the task, so the worker receives the parent's terminal ID, not its own.

Keep a worker ledger in each checkpoint. List worker IDs, names, tasks, progress and pending questions. After each handoff, reconcile the ledger with `hc ls` before you resume coordination.

An intermediate `agent_settled` event or hc status of `done` does not mean the task is complete. Check each worker's final reply for the completion marker. Only when the entire task is complete, end your final reply with `SC_BUILDER_COMPLETE` on its own line.

Run full Pi without lean flags. Use the self-compaction adapter that the launcher loads with an explicit -e path. Do not change the launcher thresholds or global Pi settings.

# Self-compaction POC review

## Decision

Keep this as a POC. Do not promote it to the shared extension set until crash recovery and terminal completion are addressed. This review changes tests only. It does not change the adapter, launcher, or vendored implementation.

## Findings

### P1: Native summaries lose the durable handoff identifier

References: `adapter.ts:11`; `upstream/apps/self-compact/extensions/self-compact/state.ts:84`; `upstream/apps/self-compact/extensions/self-compact/self-compact.ts:875`.

The adapter bypasses upstream summary generation for manual and extension compaction. This also bypasses the code that adds `handoffId` to the persisted compaction details. Recovery uses that identifier to detect a summary that landed before the ready-state snapshot was saved.

If the process stops between those writes, recovery can see a `compacting` note without evidence that its summary landed. It can retry compaction instead of delivering the note. If the remaining history is not compactable, the saved note and tool lock can remain stranded. This is a source-level crash-window finding, not a demonstrated process-kill test.

Production fix: preserve transaction identity with the native summarizer. Use an explicit, recoverable journal protocol or a native metadata hook. Test termination after summary persistence and before the ready snapshot. Recovery must deliver the exact saved note without another summary.

### P2: Threshold cancellation can lock a session with nothing to compact

References: `upstream/apps/self-compact/extensions/self-compact/self-compact.ts:846`; `adapter.ts:11`; `review-checks.mjs` test `known defect: threshold cancellation locks even without compactable history`.

The threshold handler sets the lock without the compactability guard used by normal threshold tracking. A subsequent ordinary tool is blocked even when the branch is empty. The checkpoint tool cannot resolve this state because it rejects history with nothing to compact. A large system prompt or retained history can make token usage and compactable material differ.

Production fix: check compactability before taking the threshold lock. Define a fallback for context pressure that cannot be reduced by compaction. Do not report an actionable checkpoint requirement when the checkpoint tool will reject it.

### P2: Terminal root completion can precede automatic continuation

References: `upstream/apps/self-compact/extensions/self-compact/self-compact.ts:836`; installed Pi 1.8.0 `dist/modes/interactive/program-status-reporter.js:65`; `lifecycle-checks.mjs`.

The smoke transcript contains an `agent_settled` event before the handoff. Replay through Pi's actual status reporter emits root `done` before checkpoint delivery. Compaction and continuation subsequently emit more work. A terminal consumer that accepts the first `done` can conclude that the task is complete too early. The Herdr activity extension tracks child activity; it does not establish a root transaction boundary for this workflow.

Production fix: keep the root task active across checkpoint, summary, and continuation, or expose a transaction-aware completion signal that terminal consumers honor. Add a live TUI/PTY test that checks `hc wait` across this boundary. The current test proves reporter behavior, not live hc consumer behavior.

### P3: Commands bypass the gauge suppression wrapper

References: `adapter.ts:8`; `adapter.ts:16`; `adapter.ts:51`; `upstream/apps/self-compact/extensions/self-compact/self-compact.ts:573`.

Events and the checkpoint tool receive wrapped contexts. Registered commands do not. `/self-compact-info` can write the upstream `self-compact` status even though the adapter suppresses that status during normal operation. The characterization test demonstrates this leak.

Production fix: wrap command contexts as well. Verify both commands while Token Weather owns the footer and status.

## Test evidence

Runtime: Node v22.23.4, Pi 1.8.0. The vendored integrity check previously exited 0.

- `node --test poc/self-compact/checks.mjs poc/self-compact/review-checks.mjs poc/self-compact/lifecycle-checks.mjs`: **8 passed, 0 failed** (`t7q`). Includes invalid/blank/oversized/aborted checkpoints, exact-byte notes, two mocked cycles, gate behavior, cancellation and same-note retry, native routing, gauge ownership, and lifecycle replay. Known-defect tests characterize current behavior; they are not evidence that those defects are fixed.
- Baseline offline smoke: **PASS**, one human prompt, one handoff, two agent starts, exact checkpoint, resumed file write. Artifacts: `verification/2026-12-06T19-35-52.774Z/`.
- `SC_REVIEW_CYCLES=2 SC_REVIEW_SUMMARY_FAIL=1 node poc/self-compact/smoke.mjs`: **PASS**, one human prompt, two exact handoffs, three starts, two complete notice/warning/forced sequences, and recovery after an injected summary failure. Artifacts: `verification/2026-12-06T19-42-23.557Z/` (`t7p`).
- Failure exhaustion experiment: three injected summary failures retain the note and lock, retry after 2 s and 4 s, then request explicit intervention. The success-expecting smoke runner exits 1 after its 45 s timeout. This is expected exhaustion evidence, not a passing regression scenario. Artifacts: `verification/2026-12-06T19-39-49.710Z/` (`t7n`). Use failure counts below 3 for the success runner.

## Live automatic compaction

The review itself used structured checkpoints and resumed their exact next operations after verbatim automatic handoffs. The first saved checkpoint was at 43,666 tokens; resumed usage was 21,552 tokens with one cycle and tools unlocked. Subsequent checkpoints were saved at 44,758, 31,720, and 37,237 tokens. The 44,758-token checkpoint remained pending through hc exit notifications before its handoff arrived; no manual compaction was used.

Live thresholds were notice 20,000, warning 30,000, and gate 50,000 tokens. **The live 50,000-token gate was not reached.** Forced gating was exercised offline at 14,000 tokens and in loader tests at 50,000 tokens.

## Scope and limitations

The launcher pins the runtime and requires an explicit model. The adapter keeps native manual/extension/overflow summary routing and adds checkpoint field validation. The vendored state machine retains exact note bytes and retries failed summaries. Token Weather remains the normal gauge owner, except for the command leak above.

The checkpoint validator checks required nonempty fields and a final single-line action. It does not prove factual correctness, action feasibility, unique headings, or field order. Those remain model or policy responsibilities unless the contract is strengthened.

No live-provider fault injection, process-kill crash recovery, live PTY/hc completion assertion, or per-model retention/context-edit compatibility matrix was executed. Installed extension documentation was only partially read. Upstream automated suites were inspected selectively, not run as a whole. The smoke provider is an offline compatibility harness, not evidence of provider-independent behavior.

## Reproduce

```sh
node --test poc/self-compact/checks.mjs poc/self-compact/review-checks.mjs poc/self-compact/lifecycle-checks.mjs
SC_REVIEW_CYCLES=2 SC_REVIEW_SUMMARY_FAIL=1 node poc/self-compact/smoke.mjs
(cd poc/self-compact && shasum -a 256 -c upstream.sha256)
```

Use the pinned Node version for these commands. `lifecycle-checks.mjs` intentionally replays the dated baseline artifact listed above.

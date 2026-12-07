# Review checkpoint

GOAL: Implement REVIEW.md P1/P2/P3 fixes in this POC.

CONSTRAINTS: Change only `/Users/tudors/.dotfiles/poc/self-compact/`. Preserve native summaries, overflow routing, pinned vendor bytes, and Token Weather as the sole gauge. Do not change global settings, hc defaults, or running workers. Do not commit, push, or delegate.

VERIFIED PROGRESS:

- P1: The adapter journals native compaction intent and recovers handoff identity from the active branch without changing persisted native summaries or details. Cancellation closes intent. An interrupted compacting snapshot restores the cycle once.
- Real process termination test passes: `node poc/self-compact/crash-check.mjs`. A test-only extension sends SIGKILL after native summary persistence, before ready-state persistence. Restart uses the same session without a prompt. The exact saved note, including trailing newlines, is delivered once. Work writes `done`. Only one summary exists. Evidence: `verification/crash-2026-12-06T20-08-40.428Z/result.json`.
- P3: Both command handlers use gauge-suppressed contexts. Loader tests preserve Token Weather ownership.
- P2 partial fix: No-material threshold compaction does not lock tools or promise impossible checkpoint follow-ups. Native manual and overflow handlers pass through. Preexisting locks after history transitions need more validation.
- `node --test poc/self-compact/checks.mjs poc/self-compact/review-checks.mjs`: 10/10 pass, including cancellation and active-branch isolation negatives.
- `SC_REVIEW_CYCLES=3 SC_REVIEW_SUMMARY_FAIL=1 node poc/self-compact/smoke.mjs`: passes three handoffs with one injected summary failure, one human prompt, four agent starts, and one session. Evidence: `verification/2026-12-06T20-12-54.463Z/result.json`. One premature settled event remains.
- `node --test lifecycle-checks.mjs`: 1/1 passes by reproducing historical premature root completion. This is not a live hc wait regression or proof of a fix.
- `shasum -a 256 -c upstream.sha256` and `bash -n launch.sh`: pass. Vendor unchanged.

BLOCKER: P2 premature terminal completion remains unresolved. Pi 1.8.0 emits public settled before deferred continuation. Native compact first aborts and waits for idle; awaiting it inside before-settle can abort the boundary or deadlock. Boundary compaction requires a supplied summary, not native summarization. The identified public APIs do not provide a settlement-aware native compaction transaction. No completion claim or SC_FIXES_COMPLETE is justified.

NEXT ACTION: Obtain an upstream settlement-aware native compaction API or explicit permission for a scoped runtime solution, then implement P2 and verify real root OSC7501/hc wait behavior before accepting completion.

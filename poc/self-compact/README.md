# Scoped self-compact POC

Opt-in Pi worker launcher. No global settings, auto-loaded extensions, or hc defaults change. No live builder or delegated agent was started. Tests use a local scripted provider, not MiniMax or a network API.

## This machine

Verified 2026-12-07 on Node v26.13.1 and Pi 1.8.0 (`/opt/homebrew/bin/pi`): checks 1/1, review checks 9/9, smoke (1 cycle and 3 cycles with 1 summary failure), crash check — all PASS.

`launch.sh` picks the first Node 22+ on PATH (hc terminals do not load the shell setup, so the first `node` can be v16). The check scripts read `poc/self-compact/pi-dist.mjs`, which finds the newest pi in the Homebrew Cellar. Override with `PI_NODE`, `PI_BIN`, or `PI_ROOT`.

In an hc terminal the terminal name must start with `sc.`, for example `sc.builder-auth`. Otherwise `launch.sh` exits 2. The tests clear `HC_TERMINAL_ID`.

## Scope and pin

Upstream: `disler/self-compact-pi-agent@576fe4abda021849f5cde5b6f5796467ffa4bcbd`. See `UPSTREAM.md`, `upstream.sha256`, and `upstream/LICENSE`.

Target runtime:

- Node: `/Users/tudors/.nvm/versions/node/v22.23.4/bin/node` (`v22.23.4`).
- Pi: `/Users/tudors/.nvm/versions/node/v22.23.4/lib/node_modules/@earendil-works/pi-coding-agent/dist/cli.js` (`1.8.0`).

`launch.sh` checks both versions. It sets Node's directory on PATH. It requires an explicit `--model` and rejects MiniMax model/provider arguments. The global default was MiniMax when this POC was built; do not inherit it.

The launcher adds only `-e adapter.ts` and these defaults:

| Phase | Tokens | Upstream flag |
|---|---:|---|
| Notice | 100,000 | `--compact-soft-at 100k` |
| Warning | 120,000 | `--compact-at 120k` |
| Tool gate | 140,000 | `--compact-buffer 20k` above warning |

Later threshold flags override launcher defaults. The smoke test verifies this behavior. Upstream caps thresholds at 90% of the active context window and can reject incompatible model windows. Check `/self-compact-info` before real work. With a 200,000-token window, these thresholds are 50% / 60% / 70%.

## Thin adapter

`adapter.ts` loads unchanged upstream code through a small API proxy:

1. Keep upstream threshold guidance, tool gate, durable note/state ledger, retries, and same-session handoff.
2. Suppress upstream `setFooter` and its `self-compact` status. Keep Token Weather as the gauge.
3. Validate checkpoint fields before upstream saves a note.
4. Let installed Pi generate manual/extension compaction summaries. Do not use upstream's Pi 0.85.1 summary wrapper.
5. Pass native `overflow` compaction through. Cancel native `threshold` compaction only when removable history exists. Without removable history, leave tools available and suppress impossible checkpoint follow-ups.
6. Journal native compaction intent before summary generation. On restart, associate the first subsequent summary on the active branch with that handoff. Preserve stored native summary bytes and details. Close intent on failure or cancellation.
7. Apply gauge suppression to both commands as well as event and tool contexts.

`self_compact` ends the current run. Upstream starts compaction from `agent_settled`, then returns the exact saved note as a custom message with `triggerTurn: true`. No `/new`, session switch, process restart, or human continuation prompt is required.

Normal launches retain existing auto-loaded extensions, including Token Weather. Nothing is installed into an extension discovery directory. Do not separately load upstream's extension: that would duplicate tools and restore its footer conflict.

### Checkpoint contract

Each `note_to_self` must contain nonempty fields with these exact labels. The final line must be a single exact next action. Use `BLOCKER: none` when applicable.

```text
GOAL: <task goal>
CONSTRAINTS: <scope, safety requirements, prohibited changes>
VERIFIED PROGRESS: <completed work, exact paths, commands and observed results>
BLOCKER: <current blocker or none>
NEXT ACTION: <exact command or edit to perform next>
```

The adapter validates structure, not truth. The worker must distinguish verified work from assumptions. Upstream stores the note in session state and tool-result details. It returns the note verbatim after compaction. Treat session files as task data.

Commands: `/self-compact-info`, `/self-compact-now`, built-in `/compact`. `view_context` remains available to the model while the gate blocks other tools. The gate engages only when upstream finds material to compact; it avoids locking an otherwise uncompacted short session.

`--compact-prompt` is unsupported in this POC. The launcher rejects it. Upstream info still lists its prompt sources, but its compaction prompt and summary-instruction overrides are not used. Native Pi owns summaries. Notice/warning prompt lookup remains upstream behavior, including project-local overrides.

## Deterministic checks

Run from any shell with these absolute paths. These are test programs, not live builders.

```bash
hc run --bg --name sc-checks --cwd /Users/tudors/.dotfiles \
  /Users/tudors/.nvm/versions/node/v22.23.4/bin/node --test \
  /Users/tudors/.dotfiles/poc/self-compact/checks.mjs
hc wait sc-checks
hc read sc-checks --lines 30

hc run --bg --name sc-smoke --cwd /Users/tudors/.dotfiles \
  /Users/tudors/.nvm/versions/node/v22.23.4/bin/node \
  /Users/tudors/.dotfiles/poc/self-compact/smoke.mjs
hc wait sc-smoke
hc read sc-smoke --lines 50
```

Both must exit `0`. Remove only these test terminals after inspection with `hc rm sc-checks` and `hc rm sc-smoke`.

The smoke uses 6,000 / 10,000 / 14,000 tokens. The scripted provider reports deterministic usage. Real shell output gives Pi material to compact. An isolated agent directory and a local `.pi/settings.json` set `keepRecentTokens: 500` for the test. No global settings or credentials are copied. Node 22 runs the `.mjs` runner; Pi's loader loads TypeScript. No npm install or Node 24 is needed.

Each run creates `verification/<timestamp>/` with `result.json`, `rpc.jsonl`, `trace.jsonl`, `stderr.log`, `result.txt`, and one session file. `verification/` is ignored by version control.

Verified on installed Pi 1.8.0 / Node 22.23.4:

- Notice, warning, forced phases in order.
- Ordinary tool blocked at 14,000 tokens.
- Successful compaction and exact checkpoint delivery.
- Automatic write after handoff: `result.txt` contains exactly `done`.
- One human prompt, two agent starts, one handoff, one session file.
- An intermediate `agent_settled` before handoff. Do not treat that event as task completion.
- Loader-level test: Token Weather still sets its status; adapter installs no footer or second gauge. Invalid checkpoint rejected. Manual/overflow handlers pass through; native threshold handler still cancels.

### Display and overflow limits

Unadapted upstream replaces the entire footer and does not render extension statuses. That hides Token Weather. The adapter prevents that replacement. This is checked with the real loader and a mock TUI context. No visual terminal capture was made. Token Weather's own smart-zone budget and `/compact or /handoff` hint remain unchanged; they are advisory, not the POC thresholds. Its history resets on compaction and updates on the next turn.

Native overflow recovery remains *available by handler routing*, when Pi auto-compaction is enabled. The local test proves pass-through, not a real provider overflow/retry cycle. No claim is made that it handles every provider error or every pending-handoff race. Check effective compaction settings before a live test. Do not disable native compaction globally. Native threshold compaction is deferred to upstream's self-handoff path only when history can be removed.

Review verification: loader/review tests pass **10/10**, including cancellation, unrelated summaries, active-branch isolation, two cycles, exact notes, and both command contexts. A real SIGKILL after native summary persistence but before ready-state persistence passes restart recovery without another prompt or summary. Run `node poc/self-compact/crash-check.mjs` from the repository root. The test-only `crash-hook.ts` must never be loaded into a worker.

Three-cycle smoke with one injected summary failure passes: `SC_REVIEW_CYCLES=3 SC_REVIEW_SUMMARY_FAIL=1 node poc/self-compact/smoke.mjs`. Evidence: `verification/2026-12-06T20-12-54.463Z/result.json`. Crash evidence: `verification/crash-2026-12-06T20-08-40.428Z/result.json`. Vendor SHA-256 verification and launcher shell syntax pass. The lifecycle replay passes by reproducing the historical premature root completion; it is not a fix or a live hc consumer test.

**P2 remains blocked: premature terminal completion is not fixed.** Pi 1.8.0 emits public `agent_settled` before deferred handoff continuation. Native `compact()` first aborts and waits for idle; awaiting it inside `agent_before_settle` can abort the boundary or deadlock. Boundary compaction requires an extension-supplied summary, which would violate native-summary preservation. A settlement-aware native compaction transaction is required from Pi. Do not use this POC as a reliable hc task-completion signal. No live PTY/hc wait regression proves otherwise.

Other limits: no live model compliance test or real provider overflow/retry cycle was run. Existing locks after history transitions need additional validation. Upstream's compactability helper reads legacy ordinary retention settings and raw branch entries; per-model retention overrides and context-edit-heavy histories need separate validation. A compacted session can still exceed very low smoke thresholds unless test retention is reduced.

## Later hc builder command — not executed

This exact command starts an interactive verification builder with explicit runtime/provider/model paths. It does not use an hc template or bare `pi`. Replace the quoted task only when a different builder scope is approved.

```bash
hc run --bg --name self-compact-builder --cwd /Users/tudors/.dotfiles \
  /bin/bash /Users/tudors/.dotfiles/poc/self-compact/launch.sh \
  --provider openai-codex --model gpt-6.1-sol --thinking medium \
  'Read /Users/tudors/.dotfiles/poc/self-compact/README.md and CHECKPOINT.md in the same directory. Validate this scoped POC with the documented checks. Preserve GOAL, CONSTRAINTS, VERIFIED PROGRESS, BLOCKER, and exact NEXT ACTION in every self_compact checkpoint. Do not delegate, commit, push, or change global Pi settings, auto-loaded extensions, or hc defaults. Report verified results and blockers with hc send t6p. Finish your final response with SC_BUILDER_COMPLETE only after all requested work and checks finish.'
```

The model ID matches the current worker runtime. Provider authentication and live availability were not tested. Normal launch uses existing Pi credentials and extension discovery. It does not copy or edit them.

### Do not accept premature hc wait completion

```bash
hc get self-compact-builder
hc wait self-compact-builder
hc get self-compact-builder
hc read self-compact-builder --lines 100
```

- Check launch/send delivery and turn advancement. A plain program launch with a positional Pi prompt is not an hc template task with `first_message` tracking. Startup idle alone does not prove prompt completion.
- A wait result with `reason: message`, `timeout`, or `not_started` does not prove completion. Read state/output before retrying or resending anything.
- `agent_end` is only a low-level run boundary. Even `agent_settled` can be intermediate here: upstream starts asynchronous compaction in that handler. The deterministic smoke observed this exact boundary before the returned checkpoint and second run.
- hc status may briefly report `done` or `idle` between runs. Check for a pending/compacting/ready/failed handoff with `/self-compact-info` when safe, or inspect the current session ledger. Do not inject commands during an active compaction.
- Require the worker's explicit final `SC_BUILDER_COMPLETE`, its report to `t6p`, and the requested artifacts/test results. Do not accept `done` status alone. A failed compaction can retain a checkpoint and locked tools; report it as a blocker.
- If work is still active, wait again. Do not relaunch a duplicate worker or blindly resend its task. Leave the interactive worker available for review.

## Files and reading record

- `launch.sh`: scoped runtime launcher.
- `adapter.ts`: upstream behavior adapter.
- `smoke-provider.ts`: legacy upstream fake-provider input adapter for Pi 1.8.0 transcripts; test only.
- `smoke.mjs`: bounded deterministic RPC lifecycle test.
- `checks.mjs`: loader-level display, routing, and checkpoint checks.
- `CHECKPOINT.md`: task checkpoint for this POC.
- `UPSTREAM.md`, `upstream.sha256`, `upstream/`: pin, integrity, and unchanged source subset.

Before implementation, installed `docs/extensions.md`, `docs/compaction.md`, `docs/custom-provider.md`, `docs/rpc.md`, and the full `examples/extensions/trigger-compact.ts` and `custom-compaction.ts` were read. Upstream entry, summary, provider harness, RPC harness, and Token Weather source were also inspected. No Pi SDK integration or TUI component was reimplemented.

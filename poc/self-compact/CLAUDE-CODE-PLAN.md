# Claude Code self-compaction POC plan

## Goal

Manage self-compaction for lean Claude Code worker agents in `hc`. The mechanism must work for any worker: any role (for example builder, verifier, or reviewer), any model, any number of workers at the same time, and a single task or one step of a multi-step plan. Orchestration is out of scope.

Workers often go above 200,000 tokens in one task. With a 100,000-token window, such a task goes through 2 or more compactions. Each compaction must keep the latest checkpoint.

Keep each worker's active context near or below the 100,000-token smart zone that Token Weather uses. The window is not the compaction start: compaction starts about 33,000 tokens below the window (see section 4). After compaction, the worker must keep its assigned goal and constraints and take the saved next action without a new user prompt. The token target is not a hard cap. A large tool result can exceed it.

Use the Pi POC as a reference for the checkpoint and acceptance tests, not as a Claude Code dependency. Use Claude Code's native compaction and summary. The first POC does not let the model trigger compaction at a task boundary.

## 1. Check the target machine

- Record `claude --version`, the Opus model ID, its context window, and the `hc` version. Check that an interactive `hc run` can start Claude Code with an explicit executable path and authenticate with the existing account.
- Confirm support for `--autocompact`, `--settings`, `PreCompact`, and `SessionStart` with the `compact` matcher. Check the effective window with `/autocompact` after the first response. Check for a `CLAUDE_CODE_AUTO_COMPACT_WINDOW` override and record the idle-compaction setting.
- In the POC settings file, set `"idleCompaction": false` and `"precomputeCompactionEnabled": false`. Then compaction can start only at the window. Reasons:
  - Idle compaction: after the 1-hour prompt cache expires, Claude Code can compact below the window with a summary that it wrote earlier.
  - Precompute: Claude Code writes the summary in the background before the window. If `PreCompact` runs at that time, it reads an older checkpoint. This is not verified; section 5 tests it.
- Keep this POC opt-in. Use one worker launch and one settings file passed with `--settings`. Do not change user settings, installed skills, `hc` defaults, or the Pi POC. Use a scratch task and an isolated checkpoint directory outside tracked files.

## 1a. Make the worker lean

The default setup fills too much of the window before work starts. In 32 main sessions on the Mac (last 14 days), the first request used 48,333 tokens (median), with p25 43,444 and p75 63,579. With a 100,000-token window, that leaves about 50,000 tokens for work. After each compaction, the worker starts again from the baseline plus the summary and the checkpoint.

A lean worker gets its task brief, Bash, and the built-in file tools. The session that starts it keeps the full setup and puts the needed ticket and design facts in the brief. The worker can still run `slack-latest`, `hc`, and `jj` through Bash. User skills that have `disable-model-invocation: true` cost almost no context and can stay.

One launcher serves all workers. Its arguments: model, window, brief file, an optional tool list, and an optional MCP config. The hooks and the settings file are the same for all workers. A tool list must not remove the tool that writes the checkpoint.

Worker launch, for each worker:

- `--strict-mcp-config` with no `--mcp-config`. This removes all MCP servers. If one task needs one server, give only that server with `--mcp-config <file>`.
- In the POC settings file, set `enabledPlugins` to `false` for each plugin in the user settings. Check that flag settings override the user value.
- Do not use `--bare`. It skips settings hooks, and it accepts only `ANTHROPIC_API_KEY` authentication.
- Keep the user `CLAUDE.md`. Measure its size and include it in the baseline.

Measure before you choose a window. Start the lean worker, send one short prompt, and record the first-request input tokens (input + cache read + cache creation) from the transcript. Record which removed item saved how many tokens. If a tool list or an MCP config changes the baseline much, measure that launch too. Target: a baseline of 20,000 tokens or less. The lowest first request in the sample above was 11,640 tokens.

## 2. Save the worker's task state

Give the worker a checkpoint skill or explicit launch instructions. Load the instructions at startup; do not rely on automatic skill selection. Ask the worker to save a checkpoint after a verified milestone and before a context-heavy step near the warning. Save these fields:

```text
GOAL: <assigned task>
CONSTRAINTS: <limits and prohibited changes>
VERIFIED PROGRESS: <paths, completed actions, and observed test results>
BLOCKER: <current blocker or none>
NEXT ACTION: <one exact unfinished operation>
```

Store a small file per Claude session. Use the session ID from the hook input. Test how the worker gets the correct path before choosing a method. Write to a temporary file, then replace the checkpoint file. Validate size, required fields, and the final next action. Do not treat a mechanically extracted transcript as verified progress. Do not store credentials or full transcripts in the checkpoint. If the checkpoint is absent, invalid, or belongs to another session, log the condition and do not restore it.

Several workers write to the same checkpoint directory at the same time. Use only the session ID in the file name, so two workers never write the same file. Do not use the hc terminal name as the key.

## 3. Pass the checkpoint through native compaction

- `PreCompact`: Read the current session's checkpoint. Put concise instructions on stdout to tell the native summarizer to preserve the task, constraints, verified state, and next action. Do not block compaction if the checkpoint is missing. Do not run a second model call in the hook.
- `SessionStart`, matcher `compact`: Return the saved checkpoint verbatim as `hookSpecificOutput.additionalContext`. Do not turn this hook into a prompt sender. Prove that an already active task resumes on its own instead of assuming this event starts a turn.
- `PostCompact` (optional): Log the session ID, trigger, and time. Use it for evidence, not for injection or completion. Do not log full summaries by default.
- Checkpoint gate (`PostToolUse` and `PreToolUse`): Native compaction starts at a time that the worker does not choose. The gate makes sure that the checkpoint is fresh at that time. Hooks do not get status-line JSON, so read the context usage from the last assistant `usage` in `transcript_path`.
  - At the warning, `PostToolUse` adds one message to the context: save a checkpoint now.
  - At the gate threshold, `PreToolUse` denies every tool except the write to this session's checkpoint file, until the checkpoint is newer than the last tool call that changed a file or ran a test. The deny reason tells the worker what to do.
  - Never deny the checkpoint write. The worker must always be able to open the gate. This is the difference from the Pi gate, which waits for a `self_compact` tool that Claude Code does not have.
  - If the usage reading is missing, allow the tool and log the condition.
- `Stop` fallback: If a compaction occurs at the end of a turn, the worker can stop and wait for a user prompt. The `Stop` hook prevents this. It returns `{"decision": "block", "reason": "<NEXT ACTION from the checkpoint>"}` only when all of these conditions are true:
  - a compaction occurred in this session after the last block by this hook (record it with `PostCompact` or `SessionStart` `compact`),
  - a valid checkpoint for this session exists,
  - the worker did not report `CLAUDE_SC_POC_COMPLETE`.
  Block at most once for each compaction. If the worker stops again, allow it and log a failure. The block reason is hook output, not a user prompt.

## 4. Set timing and show the threshold

- First live smoke: `--autocompact 100k`, the documented minimum window setting. Start with a small, bounded, benign workload that requires several verified steps. Use native automatic compaction, not a manually entered `/compact`, for the acceptance run.
- Normal pilot: keep native auto-compaction on. Record where compaction actually starts, then adjust.
  - Measured (see `claude/RESULTS.md`): native compaction starts about 33,000 tokens below the window (window - 20k output reserve - 13k buffer). For `--autocompact 100k` it starts at 66k-71k. For `--autocompact 140k` it starts at 107k-115k.
  - Pilot: `--autocompact 140k`, **warning at 95k**, **checkpoint gate at 102k**. Compaction then starts near the 100k smart zone. At compaction the context is 7k-15k above the smart zone. Record it as a known compromise.
  - `launch.sh` also accepts 100k (warning 55k, gate 62k) and 120k (warning 75k, gate 82k, calculated, not measured).
- Use the same thresholds for all workers and models unless a measurement shows a reason to change them. The launcher accepts a window for each worker.
- Known limit: Token Weather uses an 80k smart zone for Haiku. With the 140k pilot window, a Haiku worker compacts at about 107k, outside its smart zone. Use 100k for Haiku if this is a problem.
- If the measured compaction start is below the gate threshold, lower the gate until it is at least 5,000 tokens below the start.
- Add a status line for this launch only, for example `82k used | WARN 75k | GATE 90k | AUTO 100k`. Read the last reported context usage from status-line JSON. Show `unknown` before there is a reading. GATE is the checkpoint gate. AUTO is the configured window, not a promise to compact at that exact reading.
- Absolute tokens are the default. For percentage mode, distinguish a percentage of the full model window from a percentage of the auto-compact window. Where supported, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` applies to the auto-compact window and is subject to native limits. For a percentage of the full model window, resolve it against the active model's documented window at launch and show the resolved token count. Reject ambiguous or unsupported values. Verify the effective setting after a model switch before claiming dynamic support.

## 5. Prove continuation in `hc`

1. Test all hooks with recorded or fixture input. Cover exact checkpoint bytes, missing or malformed data, separation of two sessions, and repeated compaction. For the gate, cover: below the warning, between the warning and the gate, above the gate with a stale checkpoint, above the gate with a fresh checkpoint, the checkpoint write above the gate, and a missing usage reading. For `Stop`, cover: no compaction, compaction with a valid checkpoint, a second stop after the same compaction, a missing checkpoint, and `CLAUDE_SC_POC_COMPLETE`.
2. Run one live worker. Record the session ID, threshold settings, context before and after compaction, the saved next action, and the first operation after compaction. Require the expected artifact or test result, not just a message saying it resumed.
3. Confirm that there was one initial user prompt, the same session, no continuation prompt, no repeated completed work, and no lost constraint. Record how the worker continued: by the native loop or by the `Stop` fallback. Both are a pass, but report them separately. If the worker stops after the `Stop` fallback, report that as a failure, not a manual recovery pass.
4. Observe `hc wait` across the handoff. Do not send keys during compaction. Accept task completion only after an explicit `CLAUDE_SC_POC_COMPLETE` report and verification of the expected output. Report any early `done` separately.
5. If possible, compare the same bounded task with native compaction alone at the same window. Compare whether the first action was correct, whether any constraint was lost, and whether the worker repeated work. Do not claim better summary quality from a single successful handoff.
6. After steps 1-5 pass, run the same task again with `idleCompaction` and `precomputeCompactionEnabled` on. Record when `PreCompact` runs relative to the background summary, and whether the summary contains the latest checkpoint.
7. Run one worker on a task that is large enough for at least 3 compactions. Confirm that each compaction restored the latest checkpoint, not an older one, and that no completed work was done again.
8. Run at least 3 workers at the same time with the same launcher, with at least 2 different models and different tool lists. Make at least 2 workers compact. Confirm for each worker: its own checkpoint was restored, no checkpoint of another session was restored, it continued without a user prompt, and it reported `CLAUDE_SC_POC_COMPLETE`.

## Defer until the first POC passes

A good handoff and a good time to compact are separate problems. Keep saving checkpoints at useful task boundaries, but let the native threshold start compaction in this POC. Do not inject `/compact` with simulated keystrokes, replace the summarizer, add a gate that can block the checkpoint write, or build a supervisor. Revisit agent-chosen timing only if a supported trigger or a tested control interface can compact and resume without user input. Test Claude Code's built-in subagents separately; this POC covers standalone Claude Code workers launched by `hc`. Orchestration is out of scope: how a session splits work, starts workers, or tracks plan steps.

## References

- [Claude Code auto-compact window](https://code.claude.com/docs/en/model-config#set-the-auto-compact-window), [environment variables](https://code.claude.com/docs/en/env-vars), and [status line](https://code.claude.com/docs/en/statusline#context-window-fields).
- [Claude Code hooks](https://code.claude.com/docs/en/hooks#precompact): `PreCompact` stdout guides the summary; `SessionStart` can add context; `PostCompact` cannot.
- [`carryover`](https://github.com/rashedInt32/carryover) for the save-and-restore pattern. [`handoff-on-compact`](https://github.com/kendrick/handoff-on-compact) for structured handoffs; it documents that a user message is required to continue.
- [Agent-invocable compaction request #19877](https://github.com/anthropics/claude-code/issues/19877). [TUI injection failure report #76875](https://github.com/anthropics/claude-code/issues/76875).

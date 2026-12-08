# Claude Code self-compact POC: results

Measured 2026-12-07 on the Mac (Claude Code 2.1.337, hc 0.1.23) and on a Linux VM (Claude Code 2.1.337, hc 0.1.22, Linux). All runs use `launch.sh` with one initial user prompt. The window is 100k, except run w140.

## Result

The hooks keep the task through repeated native compaction. 15 live workers on 2 machines did 2 to 4 compactions each, 35 compactions in total. Each worker continued without a user prompt, did not repeat a completed part, kept all constraints, and passed its check. Compaction starts about 33k below the window: 66k-71k for 100k, 107k-115k for 140k.

Current windows (user decision, 2026-12-08): workers **140k** (WARN 95k, GATE 102k), orchestrator **200k** (compaction at about 167k, WARN 155k, GATE 162k, see "Orchestrator"). Compaction then starts near the 100k Token Weather smart zone, and a task needs fewer compactions. Known compromise: at compaction the context is 7k-15k above the smart zone.

## Workload

Each run processes N generated data parts in a scratch folder outside the repository. For each part the worker reads the file with the Read tool, appends the secret word to `results.txt`, and runs `node check.mjs`. The check compares each line with a SHA-256 hash, so a wrong, missing, or repeated line fails. Constraints: data files only with the Read tool, append only, no subagents.

Evidence comes from the session transcript (`compact_boundary` entries, usage, tool calls) and `events.jsonl` in the checkpoint folder.

## Runs

| Run | Plan step | Model | Tools | Parts | Compactions | preTokens at compaction | Continuation | Result |
|---|---|---|---|---:|---:|---|---|---|
| smoke1 | 2-4, 7 | opus-5-5 | Bash,Read,Write,Edit | 16 x 34 KB | 4 | 70,273 / 68,887 / 69,060 / 69,274 | native, mid-turn | ALL 16 OK, marker |
| par-opus | 8 | opus-5-5 | Bash,Read,Write,Edit | 10 x 34 KB | 2 | 70,963 / 69,589 | native, mid-turn | ALL 10 OK, marker |
| par-sonnet | 8 | sonnet-5-5 | Bash,Read,Write,Edit,Glob,Grep | 10 x 34 KB | 3 | 67,453 / 70,136 / 69,575 | native, mid-turn | ALL 10 OK, marker |
| par-haiku | 8 | haiku-5-5 | Bash,Read,Write | 10 x 34 KB | 3 | 68,097 / 71,050 / 68,686 | native, mid-turn | ALL 10 OK, marker |
| s6-pre | 6 | opus-5-5 | Bash,Read,Write,Edit | 10 x 34 KB | 3 | 66,339 / 69,781 / 69,061 | native, mid-turn | ALL 10 OK, marker |
| s6-native | 5 | opus-5-5 | Bash,Read,Write,Edit | 10 x 34 KB | 2 | 76,508 / 79,041 | native, mid-turn | ALL 10 OK (no marker: no instructions) |
| w140 | window | opus-5-5 | Bash,Read,Write,Edit | 16 x 34 KB | 2 | 108,662 / 110,786 | native, mid-turn | ALL 16 OK, marker |
| p140-opus | 8 at 140k | opus-5-5 | Bash,Read,Write,Edit | 14 x 34 KB | 2 | 108,739 / 111,919 | native, mid-turn | ALL 14 OK, marker |
| p140-sonnet | 8 at 140k | sonnet-5-5 | Bash,Read,Write,Edit,Glob,Grep | 14 x 34 KB | 2 | 110,424 / 113,918 | native, mid-turn | ALL 14 OK, marker |
| p140-haiku | 8 at 140k | haiku-5-5 | Bash,Read,Write | 14 x 34 KB | 2 | 109,285 / 113,134 | native, mid-turn | ALL 14 OK, marker |
| vm p140-opus | 8 at 140k, Linux VM | opus-5-5 | Bash,Read,Write,Edit | 14 x 34 KB | 2 | 107,436 / 114,478 | native, mid-turn | ALL 14 OK, marker |
| vm p140-sonnet | 8 at 140k, Linux VM | sonnet-5-5 | Bash,Read,Write,Edit,Glob,Grep | 14 x 34 KB | 2 | 110,022 / 111,852 | native, mid-turn | ALL 14 OK, marker |
| vm p140-haiku | 8 at 140k, Linux VM | haiku-5-5 | Bash,Read,Write | 14 x 34 KB | 2 | 113,805 / 114,954 | native, mid-turn | ALL 14 OK, marker |
| fix140 | review fixes | opus-5-5 | Bash,Read,Write,Edit | 14 x 34 KB | 2 | 109,184 / 110,961 | native, mid-turn | ALL 14 OK, marker |
| gate | gate | opus-5-5 | Bash,Read,Write,Edit | 60 x 3 KB | 2 | 67,150 / 68,351 | native, mid-turn | ALL 60 OK, marker |

All runs: 1 user text entry, 0 Bash commands that read a data file (p140-haiku ran `ls data/` once, before the first compaction), 0 repeated part reads, 0 duplicate result lines. Each group of 3 parallel workers ran at the same time with the same checkpoint folder. Each `SessionStart` `compact` restored only the checkpoint of its own session ID.

## Answers to the open questions

1. **Lean baseline**: 12,484 tokens (see `BASELINE.md`). The tool list saved 21,064, `--no-chrome` with the tool list another 11,707, plugins 2,216, user instruction files 2,426, MCP servers 144 at the first request.
2. **`enabledPlugins: false` in `--settings`**: yes, it overrides the user setting (see `BASELINE.md`).
3. **Compaction start for `--autocompact 100k`**: preTokens 66,339 to 71,050 with the POC hooks. The status line shows "10% until auto-compact" at 60k. This agrees with window - 20k output reserve - 13k buffer = 67k. Native only (no hooks, no instructions) compacted at 76,508 and 79,041, after a request of 67,149 and 69,645 tokens. Thus the start is near 67k in both setups. The trigger point relative to the last request is different. Consequence: WARN 75k and GATE 90k never fire. `launch.sh` now uses WARN 55k and GATE 62k for 100k (gate 5k below the start, plan section 4). The 120k values (WARN 75k, GATE 82k) are calculated, not measured. For `--autocompact 140k` the start is 108,662 and 110,786 (last request 99,469 and 101,593), so WARN 95k, GATE 102k. In that run the warning fired at 98,467 and 100,600, and 1 tool call above the gate was allowed with a fresh checkpoint.
4. **Continuation**: after each of the 19 auto-compactions the worker continued in the same turn (native loop). The `Stop` fallback did not block in any run. An end-of-turn compaction did not occur, so the `Stop` block after an end-of-turn compaction is tested only with fixtures.
5. **`PreCompact` with precompute on**: `PreCompact` ran 14-16 s before the `compact_boundary` entry. With precompute off it ran 9-18 s before it. No earlier background summary was seen. The summaries quote the checkpoint and its NEXT ACTION. Idle compaction was not tested: it needs more than 1 hour of idle time.
6. **Gate detection**: the gate counts Write, Edit, MultiEdit, NotebookEdit, and each Bash command as a change. It compares the time of the last change with the checkpoint mtime. In the gate run, 7 tool calls started above 62k. All 7 were allowed because the worker wrote a checkpoint after each step after the warning. A live deny did not occur. The deny path is tested only with fixtures.

## Native compaction alone (plan step 5)

With this small task, native compaction alone also continued, kept the constraints, and did not repeat work. This POC does not show better summary quality with the hooks. The hooks add a known checkpoint path, a restore that you can check in the log, and a `Stop` fallback.

## Review fixes

A code review (level medium) found 7 issues. Fixed: the gate allows a Read of the checkpoint, `launch.sh` stops reading optional arguments at `--`, the state write merges only changed keys, `Stop` allows the stop when no assistant text is available, a compaction pair closes only within 10 s, and MultiEdit counts as a checkpoint write. Run fix140 used the fixed hooks. Not fixed: an `env` block in the user settings can still override `--autocompact`.

## Known limits and observations

- Each new run folder shows the Claude Code trust dialog. hc reports the worker as `blocked`. The user must accept it. An agent must not answer it. A worker in a subfolder of a trusted folder shows no dialog.
- `hc run` does not forward the caller's environment. To set `CLAUDE_SC_DIR`, put `env CLAUDE_SC_DIR=... launch.sh ...` in the hc command.
- After a compaction, the next request is 16k-31k tokens: baseline 12.5k, plus the summary and the restored checkpoint, plus kept recent messages.
- With 14k-token steps the usage jumps from about 58k to above the start. The gate cannot catch a step of that size. Only the warning and the worker's own checkpoints apply.
- Haiku: the 80k Token Weather smart zone is above the measured 67k start of a 100k window, but below the 107k start of a 140k window. A Haiku worker with 140k compacts outside its smart zone.
- On the Linux VM, `~/.local/bin` must be on PATH for `node` in the hooks. Set PATH and `CLAUDE_BIN` in the hc command.
- Not tested: a live gate deny, a live `Stop` block, and idle compaction.

## Use with hc

The POC is not on master. Make 2 symlinks to the `poc/self-compact` workspace:

```sh
ln -sfn ~/.dotfiles-self-compact/poc/self-compact/claude/launch.sh ~/.local/bin/claude-worker
ln -sfn ~/.dotfiles-self-compact/herdr-core/templates ~/.config/herdr-core/templates
```

Then `hc templates` shows the generic `worker` and the role shortcuts `builder`, `verifier`, `reviewer` and `researcher`, each also with `-fable`. Each template starts `claude-worker` with opus-5-5 (or fable-5-2 for `-fable`) and the 140k window. The `orch` and `orch-fable` templates start an orchestrator (see "Orchestrator"). The hc terminal name must start with `sc.`, for example `sc.docs`. Otherwise `launch.sh` stops with exit 2.

Template runs (140k, native mid-turn continuation after each compaction, 1 user text entry, 0 repeated part reads, marker):

| Run | Template | Machine | Model | Parts | preTokens at compaction | Result |
|---|---|---|---|---:|---|---|
| sc.builder-tpl | builder | Mac | opus-5-5 | 12 x 34 KB | 109,493 | ALL 12 OK |
| sc.builder-fable | builder-fable | Mac | fable-5-2 | 14 x 34 KB | 112,159 / 116,015 | ALL 14 OK |
| sc.builder-vm | builder | Linux VM | opus-5-5 | 14 x 34 KB | 108,941 / 107,047 | ALL 14 OK |

Fable compacts in the same range as the other models (107k-116k). WARN 95k and GATE 102k are correct for Fable too. In each run the trust dialog stopped the template's first message. The template body and the task were sent again by hand. On the Linux VM the template started with no PATH change.

## Orchestrator

`CLAUDE_SC_FULL=1` keeps the user MCP servers, plugins, skills, Chrome and the full tool set. The checkpoint hooks, the window and the status line stay. The `orch` and `orch-fable` templates use it with a 200k window.

Changes for the orchestrator:

- `launch.sh` accepts any window `NNNk` (60k or more). GATE = window - 38k, WARN = GATE - 7k. This gives the measured values for 100k and 140k. Other windows are calculated.
- A single `hc ls`, `hc read`, `hc get`, `hc wait` or `hc send` command is not a change for the gate. A pipe, a redirect, a second command or a command substitution makes it a change.
- `CHECKPOINT-INSTRUCTIONS.md`: a worker sends each question or request for missing data, tools or permissions to its parent with `hc send`, writes it in BLOCKER, and waits. An orchestrator keeps a worker list in VERIFIED PROGRESS and runs `hc ls` first after compaction.

Run orch1 (Mac, 2026-12-08). The orchestrator started 2 workers, then read 16 data parts itself to fill its context. Only the orchestrator had the release code that each worker needed for its last line.

| Session | Template | Window | Parts | preTokens at compaction | Result |
|---|---|---|---:|---|---|
| sc.orch-test | orch-fable | 200k | 16 x 34 KB | 170,338 / 175,583 | ALL 16 OK, report to parent, marker |
| sc.test-a | worker-fable | 133k | 10 x 34 KB + code | 104,210 | ALL 11 OK, marker |
| sc.test-b | worker-fable | 133k | 6 x 34 KB + code | 100,624 | ALL 7 OK, marker |

- sc.test-b asked for its code before part 1. The orchestrator answered after 12 s, between its own parts. A worker message arrives in the running turn of the orchestrator (`queued_command`).
- sc.test-a asked 18 s after the first orchestrator compaction. The orchestrator sent the correct code after 9 s.
- sc.test-b compacted after it got its code and wrote the correct code after compaction.
- 0 repeated part reads, 0 duplicate result lines, 0 workers started twice, 1 user text entry per session.
- The workers in this run used a 133k window (a tested option, compaction at 100.6k-104.2k). The templates keep 140k. 200k: compaction at 170k-176k, 3k-9k above the calculated 167k.
- The worker `Stop` hook blocked once in sc.test-a when it stopped to wait for the answer after a compaction. The worker then checked the parent state, and the answer arrived. The block cost 1 extra turn.

Not tested: an orchestrator that waits for a long time (idle compaction), a gate deny in the orchestrator, MCP data in an answer.

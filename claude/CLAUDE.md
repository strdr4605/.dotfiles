@RTK.md
@../agents/AGENTS.md

# Local tools

- `slack-latest [hours] [-n]`: print recent Slack messages (channels, DMs, threads) as plain text. Default is 24 hours. `-n` skips the fetch. Read-only. Use it when I ask about Slack.
- `pr-resume <PR>`: reopen the Claude sessions listed in the PR body `author-sessions` block. A live session gets focus (hc: prints its terminal). Each other session resumes in a new Herdr tab (hc: a new terminal `pr-<PR>-<role>`). Run it inside Herdr or an hc terminal.

# PR author-sessions note

When you create a PR, or push changes to an open PR, keep this hidden block at the end of the PR body, before the generated-with footer:

```markdown
<!-- author-sessions
updated: <YYYY-MM-DD>
main:   <session-id>  dir: <cwd, with ~ for $HOME>  # <what this session did>
herdr:  <session-id>  dir: <cwd, with ~ for $HOME>  # <what this agent did>
-->
```

- `main` is your own session. Get the ID with `herdr agent get "$HERDR_PANE_ID" | jq -r '.result.agent.agent_session.value'`.
- In hc (`HC_TERMINAL_ID` is set, for example on the agents VM), use this command: `jq -r .sessionId ~/.claude/sessions/$(hc get "$HC_TERMINAL_ID" --json | jq -r .foreground.pid).json`.
- Add one `herdr` line for each Herdr or hc agent that you started or prompted for this PR. Get its ID the same way with its agent name, pane ID or terminal address. Herdr: dir from `.result.agent.cwd`. hc: dir from `.cwd` of `hc get`.
- Do not add subagents. They resume with the main session.
- On an update, keep the existing lines, add the new ones, and change `updated`.
- When you edit the PR body for other reasons (for example a recap skill), keep this block.
- If an ID is empty, write `main: unknown` (or `herdr: unknown`) and tell me. Do not guess an ID.
- `pr-resume` parses this block. Keep the line format exact: one ID, `dir:`, one path without spaces.

# Self-compact workers

For a long task, delegate to a lean Claude Code worker that compacts by itself. Use an hc template: `worker` (generic, the task says what to do), or a role shortcut `builder`, `verifier`, `reviewer` or `researcher`. These use Opus. Add `-fable` for Fable, for example `worker-fable`. Workers compact at about 107k-116k (window 140k).

To coordinate many workers, start an orchestrator with `orch` or `orch-fable`, named `sc.orch-<goal>`. It keeps the MCP servers, plugins and skills, and compacts at about 167k (window 200k).

```sh
hc run --bg --name sc.builder-auth builder "<task>. Report with hc send $HC_TERMINAL_ID when done or stuck."
```

- When I say "spawn sc.<template>" (for example `sc.orch-fable` or `sc.worker`), start that hc template with `hc run`, not a Claude subagent. Name the terminal `sc.<role>-<short goal>`, and put the goal and the facts that it needs in the task.
- The name must start with `sc.`, for example `sc.builder-auth` or `sc.docs`. The `sc.` prefix shows in `hc ls` that self-compaction is on. `claude-worker` does not start with a different name.
- The worker has no MCP servers and no plugins. Put the ticket and design facts that it needs in the task.
- A worker sends its questions and requests for missing data or tools to its parent with `hc send`. Answer them: get the data with your own tools, or ask me.
- Code and results: `poc/self-compact/claude/` on the `poc/self-compact` branch (workspace `~/.dotfiles-self-compact`).
- In a folder that Claude Code does not trust yet, the trust dialog stops the first message. Do not answer the dialog. Ask me to accept it. Then send the template body and the task with `hc send`.

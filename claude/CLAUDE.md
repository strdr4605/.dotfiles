@RTK.md
@../agents/AGENTS.md

# Local tools

- `slack-latest [hours] [-n]`: print recent Slack messages as plain text. Default is 24 hours. `-n` skips the fetch. Read-only. Use it when I ask about Slack.
- `pr-resume <PR>`: reopen the sessions in the PR `author-sessions` block. Run it inside Herdr or an hc terminal.
- `pr-nudge <PR>...`: ping on Slack the reviewers that a PR still awaits. Default is a dry run. Add `--send` only when I ask you to post. See `pr-nudge --help`.
- When you create a PR, push to an open PR, or edit a PR body, use the `pr-author-sessions` skill.

# Self-compact workers

- For a long task, start a self-compacting worker from an hc template: `worker`, or `verifier` (runs checks, changes no code). To coordinate many workers, use `orch`: it keeps the MCP servers, plugins and skills. Add `-fable` for Fable. "spawn sc.<template>" means this, not a Claude subagent.
- Example: `hc run --bg --name sc.worker-auth worker "<task and the facts that it needs>. Report with hc send $HC_TERMINAL_ID when done or stuck."` The name must start with `sc.`: `sc.<role>-<short goal>`.
- A worker has no MCP servers and no plugins. Put the ticket and design facts in the task. Answer its `hc send` questions with your tools, or ask me.
- In a folder that Claude Code does not trust yet, do not answer the trust dialog. Ask me to accept it. Then send the template body and the task with `hc send`. Code and results: `claude/self-compact/`.

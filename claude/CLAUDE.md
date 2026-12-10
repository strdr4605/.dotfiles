@RTK.md
@../agents/AGENTS.md

# Local tools

- `slack-latest [hours] [-n]`: print recent Slack messages as plain text. Default is 24 hours. `-n` skips the fetch. Read-only. Use it when I ask about Slack.
- `pr-resume <PR>`: reopen the sessions in the PR `author-sessions` block. Run it inside Herdr or an hc terminal.

# PR author-sessions note

When you create a PR, or push to an open PR, keep this hidden block at the end of the PR body, before the generated-with footer. `pr-resume` parses it: on each line keep one ID, `dir:`, and one path without spaces, with `~` for $HOME.

```markdown
<!-- author-sessions
updated: <YYYY-MM-DD>
main:   <session-id>  dir: <cwd>  # <what this session did>
herdr:  <session-id>  dir: <cwd>  # <what this agent did>
-->
```

- `main` is your session. Add one `herdr` line for each Herdr or hc agent that you started or prompted for this PR. Do not add subagents. Herdr: ID `herdr agent get <pane> | jq -r '.result.agent.agent_session.value'`, dir `.result.agent.cwd`. hc: ID `jq -r .sessionId ~/.claude/sessions/$(hc get <terminal> --json | jq -r .foreground.pid).json`, dir `.cwd` of `hc get`.
- On an update or another edit of the PR body, keep the block and its lines, add the new lines, and change `updated`. If an ID is empty, write `unknown` and tell me. Do not guess an ID.

# Self-compact workers

- For a long task, start a self-compacting worker from an hc template: `worker`, or `verifier` (runs checks, changes no code). To coordinate many workers, use `orch`: it keeps the MCP servers, plugins and skills. Add `-fable` for Fable. "spawn sc.<template>" means this, not a Claude subagent.
- Example: `hc run --bg --name sc.worker-auth worker "<task and the facts that it needs>. Report with hc send $HC_TERMINAL_ID when done or stuck."` The name must start with `sc.`: `sc.<role>-<short goal>`.
- A worker has no MCP servers and no plugins. Put the ticket and design facts in the task. Answer its `hc send` questions with your tools, or ask me.
- In a folder that Claude Code does not trust yet, do not answer the trust dialog. Ask me to accept it. Then send the template body and the task with `hc send`. Code and results: `claude/self-compact/`.

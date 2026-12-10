---
name: pr-author-sessions
description: "Keep the hidden author-sessions block in a PR body. Use when you create a PR, push changes to an open PR, or edit a PR body. pr-resume reads this block to reopen the Claude sessions of the PR."
---

# PR author-sessions block

When you create a PR, or push to an open PR, keep this hidden block at the end of the PR body, before the generated-with footer. `pr-resume` parses it: on each line keep one ID, `dir:`, and one path without spaces, with `~` for $HOME.

```markdown
<!-- author-sessions
updated: <YYYY-MM-DD>
main:   <session-id>  dir: <cwd>  # <what this session did>
herdr:  <session-id>  dir: <cwd>  # <what this agent did>
-->
```

- `main` is your session. Add one `herdr` line for each Herdr or hc agent that you started or prompted for this PR. Do not add subagents. They resume with the main session.
- Herdr: ID `herdr agent get <pane> | jq -r '.result.agent.agent_session.value'`, dir `.result.agent.cwd`. Your own pane is `$HERDR_PANE_ID`.
- hc: ID `jq -r .sessionId ~/.claude/sessions/$(hc get <terminal> --json | jq -r .foreground.pid).json`, dir `.cwd` of `hc get`. Your own terminal is `$HC_TERMINAL_ID`.
- On an update or another edit of the PR body, keep the block and its lines, add the new lines, and change `updated`.
- If an ID is empty, write `main: unknown` (or `herdr: unknown`) and tell me. Do not guess an ID.

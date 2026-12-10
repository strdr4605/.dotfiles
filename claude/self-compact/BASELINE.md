# Lean worker baseline

Measured 2026-12-07 on the Mac. Claude Code 2.1.337, hc 0.1.23, model `claude-opus-5-5`, cwd `~/.dotfiles-self-compact`.
Method: one interactive launch per row in `hc run --bg`, one prompt `baseline-<row>: reply with the single word OK.`, first assistant `usage` in the transcript.
Tokens = `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`.

## Result

Baseline **12,484 tokens** (`launch.sh claude-opus-5-5 100k`). Below 20,000, so: `--autocompact 100k`. Native compaction starts at about 67k-71k, so WARN 55k, GATE 62k (gate 5k below the start). Pilot window is 140k (WARN 95k, GATE 102k); see RESULTS.md. `/autocompact` in the worker shows `Window: 100k tokens`.

## Launches

"Lean" = `--strict-mcp-config`, plugins off in `--settings`, POC hooks and instructions on, default tool set, Chrome on.

| Launch | Tokens | vs lean |
|---|---:|---:|
| Full user setup, no flags | 42,807 | -2,453 |
| Lean | 45,260 | 0 |
| Lean + MCP servers (no `--strict-mcp-config`) | 45,404 | +144 |
| Lean + plugins on | 47,476 | +2,216 |
| Lean - user skills (`--disable-slash-commands`) | 49,996 | +4,736 |
| Lean - user CLAUDE.md and AGENTS.md (`claudeMdExcludes`) | 42,834 | -2,426 |
| Lean - Chrome (`--no-chrome`) | 42,860 | -2,400 |
| Lean + `--tools Bash,Read,Write,Edit` | 24,196 | -21,064 |
| Lean + `--tools Bash,Read,Write,Edit` + `--no-chrome` | 12,489 | -32,771 |
| `launch.sh` (same as previous row) | 12,484 | -32,776 |

## What fills the context

- Tool schemas are the largest item. Default set with strict MCP: 17 tools, 79,467 chars. `Artifact` alone 37,046 chars: with `--strict-mcp-config` it is one built-in tool; in the full setup it is deferred MCP tools. This is why lean with the default tool set is larger than the full setup.
- `--tools` without `--no-chrome`: ToolSearch is gone, so the 22 `claude-in-chrome` MCP tools load directly. `--strict-mcp-config` does not remove them. `claudeInChromeDefaultEnabled` is `true` in `~/.claude.json`.
- `--disable-slash-commands` removes the Skill tool and the skill listing (16,117 chars), but the tool schemas grow from 79,467 to 106,829 chars. Net +4,736. Not used.
- MCP servers: +144 at the first request, because their tools are deferred and some servers are still connecting. The later cost is not measured. `--strict-mcp-config` stays.
- User instructions: attachment 7,674 chars, 2,426 tokens. Files: `~/.claude/CLAUDE.md` 1,864 B, `RTK.md` 1,313 B, `agents/AGENTS.md` 1,464 B, `~/AGENTS.md` 1,464 B. The two AGENTS.md files have the same content, so it loads two times. Kept on purpose: the worker keeps the user instructions.
- `launch.sh` request: system 10,070 chars; tools 11,652 chars (`EndConversation` 4,044, `Bash` 3,704, `Read` 1,948, `Edit` 993, `Write` 668, `advisor` 91, placeholder 204); instructions 7,674 chars; POC SessionStart context 344 chars; user SessionStart hook 551 chars.

## Plugin override

`enabledPlugins: false` in `--settings` overrides `true` in `~/.claude/settings.json`. Evidence, lean vs plugins on:

- Skill listing: no `ponytail:*` and no `mcp-grafana:grafana` skills (16,117 vs 18,537 chars).
- No ponytail SessionStart hook output (7,884 chars in the plugins-on run).

`launch.sh` adds `false` for every key in the user `enabledPlugins` and for each `CLAUDE_CODE_PLUGIN_DIRS` plugin (`<name>@inline`) at launch. The tracked `settings.json` lists only public plugins.

## Known limits

- User hooks from `~/.claude/settings.json` still run (hook lists merge). The worker also inherits the user permission mode (auto mode in this run).
- `hc send` delivers text as a message. A slash command does not run. To type one: `hc keys <t> / a u t o c o m p a c t` then `hc keys <t> enter`.
- `precomputeCompactionEnabled` is not in the public docs. It is in the 2.1.337 settings schema ("Precompute the compaction summary in the background").

#!/usr/bin/env bash
# Start one lean Claude Code worker with self-compaction, interactive, for hc.
# In hc, the terminal name must start with "sc.", for example sc.builder-auth or sc.docs.
#
# Usage: claude-worker MODEL WINDOW BRIEF_FILE [TOOLS] [MCP_CONFIG] [-- CLAUDE_ARGS...]
#   MODEL       model ID, for example claude-opus-5-5
#   WINDOW      auto-compact window, for example 140k (worker) or 200k (orchestrator)
#   BRIEF_FILE  task brief, sent as the one initial user prompt
#               ("-" = no prompt, an hc template sends the task)
#   TOOLS       optional built-in tool list for --tools, must include Write
#               ("" = Bash,Read,Write,Edit; "default" = the full Claude Code set)
#   MCP_CONFIG  optional MCP config file, the only MCP servers of the worker ("" = none)
#   CLAUDE_ARGS optional extra claude flags after "--", for example --permission-mode
#
# CLAUDE_SC_FULL=1 keeps the user MCP servers, plugins, skills, Chrome and the full tool set
# (orchestrator). TOOLS and MCP_CONFIG are then ignored.
set -euo pipefail

# Resolve the symlink in ~/.local/bin, so that ROOT is the folder of the hooks.
ROOT="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
NAME_RULE='^sc\.[a-z0-9][a-z0-9_.-]*$'

main() {
  [[ $# -ge 3 ]] || usage
  local model="$1" window="$2" brief="$3" tools="" mcp=""
  shift 3

  # Stop at the first "--". Then extra claude flags do not become TOOLS or MCP_CONFIG.
  [[ $# -gt 0 && "$1" != -- ]] && { tools="$1"; shift; }
  [[ $# -gt 0 && "$1" != -- ]] && { mcp="$1"; shift; }
  [[ "${1:-}" == -- ]] && shift
  tools="${tools:-Bash,Read,Write,Edit}"

  check_hc_name
  set_thresholds "$window"
  check_inputs "$brief" "$tools" "$mcp"

  local claude settings
  claude="$(claude_bin)"
  settings="$(write_settings)"

  # These variables override --autocompact. The worker uses only the flag.
  unset CLAUDE_CODE_AUTO_COMPACT_WINDOW CLAUDE_AUTOCOMPACT_PCT_OVERRIDE

  local args=(
    --model "$model"
    --autocompact "$window"
    --settings "$settings"
    --append-system-prompt "$(<"$ROOT/CHECKPOINT-INSTRUCTIONS.md")"
  )
  if ! full_mode; then
    args+=(--strict-mcp-config --no-chrome --tools "$tools")
    [[ -n "$mcp" ]] && args+=(--mcp-config "$mcp")
  fi

  if [[ "$brief" == - ]]; then
    exec "$claude" "${args[@]}" ${1+"$@"}
  fi
  exec "$claude" "${args[@]}" ${1+"$@"} -- "$(<"$brief")"
}

# The "sc." prefix shows in hc ls that self-compaction is on for this agent.
check_hc_name() {
  [[ -n "${HC_TERMINAL_ID:-}" ]] || return 0

  local name
  name="$(hc get "$HC_TERMINAL_ID" --json | jq -r '.name // ""')" || name=""
  if [[ ! "$name" =~ $NAME_RULE ]]; then
    echo "hc terminal name '$name' does not start with 'sc.' (for example sc.builder-auth or sc.docs)." >&2
    echo "Example: hc run --bg --name sc.builder-auth worker \"<task>\"" >&2
    exit 2
  fi
}

usage() {
  sed -n '2,13s/^# \{0,1\}//p' "${BASH_SOURCE[0]}" >&2
  exit 2
}

full_mode() {
  [[ "${CLAUDE_SC_FULL:-}" == 1 ]]
}

# The warning and the gate follow the window (RESULTS.md).
# Native compaction starts about 33k below the window (measured: 66k-71k for 100k, 107k-116k for 140k).
# The gate is 5k below that start, the warning 7k below the gate. This gives the measured
# values for 100k (55k, 62k) and 140k (95k, 102k). Other windows are calculated, not measured.
set_thresholds() {
  [[ "$1" =~ ^[0-9]+k$ ]] && (( ${1%k} >= 100 )) || { echo "WINDOW must be a number of k, 100k or more (Claude Code minimum), for example 140k, not '$1'" >&2; exit 2; }

  CLAUDE_SC_AUTO=$(( ${1%k} * 1000 ))
  CLAUDE_SC_COMPACT=$(( CLAUDE_SC_AUTO - 33000 ))
  CLAUDE_SC_GATE=$(( CLAUDE_SC_COMPACT - 5000 ))
  CLAUDE_SC_WARN=$(( CLAUDE_SC_GATE - 7000 ))

  export CLAUDE_SC_ROOT="$ROOT" CLAUDE_SC_WARN CLAUDE_SC_GATE CLAUDE_SC_COMPACT CLAUDE_SC_AUTO
  export CLAUDE_SC_DIR="${CLAUDE_SC_DIR:-$HOME/.local/state/claude-sc}"
  mkdir -p -m 700 "$CLAUDE_SC_DIR"
}

check_inputs() {
  local brief="$1" tools="$2" mcp="$3"

  [[ "$brief" == - || -s "$brief" ]] || { echo "Brief file is missing or empty: $brief" >&2; exit 2; }
  [[ -z "$mcp" || -r "$mcp" ]] || { echo "MCP config is not readable: $mcp" >&2; exit 2; }

  # The worker writes its checkpoint with Write. A tool list must keep it.
  if [[ "$tools" != default && ",${tools// /}," != *,Write,* ]]; then
    echo "TOOLS must include Write (checkpoint writer): $tools" >&2
    exit 2
  fi
}

# Use an explicit executable path, not a shell alias or function.
claude_bin() {
  local bin="${CLAUDE_BIN:-$(command -v claude || true)}"
  [[ -x "$bin" ]] || { echo "claude not found; set CLAUDE_BIN" >&2; exit 2; }
  echo "$bin"
}

# Copy settings.json and turn off every plugin that the user settings
# or CLAUDE_CODE_PLUGIN_DIRS turn on. The tracked file cannot list
# private plugins, because the repository is public. Full mode keeps the plugins.
write_settings() {
  local out="$CLAUDE_SC_DIR/settings.json" tmp
  tmp="$(mktemp "$CLAUDE_SC_DIR/settings.XXXXXX")"

  if full_mode; then
    out="$CLAUDE_SC_DIR/settings-full.json"
    jq 'del(.enabledPlugins)' "$ROOT/settings.json" >"$tmp"
  else
    jq --argjson off "$(plugins_off)" '.enabledPlugins += $off' "$ROOT/settings.json" >"$tmp"
  fi
  mv "$tmp" "$out"
  echo "$out"
}

plugins_off() {
  local user="$HOME/.claude/settings.json" dirs dir

  dirs="${CLAUDE_CODE_PLUGIN_DIRS:-}:$(jq -r '.env.CLAUDE_CODE_PLUGIN_DIRS // empty' "$user" 2>/dev/null || true)"
  {
    jq -r '.enabledPlugins // {} | keys[]' "$user" 2>/dev/null || true

    IFS=: read -ra list <<<"$dirs"
    for dir in ${list[@]+"${list[@]}"}; do
      dir="${dir/#\~/$HOME}"
      if [[ -f "$dir/.claude-plugin/plugin.json" ]]; then
        jq -r '.name + "@inline"' "$dir/.claude-plugin/plugin.json"
      fi
    done
  } | jq -R . | jq -s 'map({(.): false}) | add // {}'
}

main "$@"

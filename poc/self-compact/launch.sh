#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE="${PI_NODE:-}"
node_ok() { [[ "$("$1" --version 2>/dev/null)" =~ ^v(2[2-9]|[3-9][0-9])\. ]]; }
# hc terminals do not load the shell setup, so the first node on PATH can be an old one.
if [[ -z "$NODE" ]]; then
  for candidate in $(type -a -p node 2>/dev/null) /opt/homebrew/bin/node; do
    node_ok "$candidate" && { NODE="$candidate"; break; }
  done
fi
[[ -n "$NODE" ]] || { echo 'Requires Node 22 or newer; set PI_NODE' >&2; exit 1; }
PI="${PI_BIN:-$(command -v pi)}"
export PATH="$(dirname "$NODE"):$PATH"
[[ "$($PI --version)" == 1.8.0 ]] || { echo 'Requires Pi 1.8.0' >&2; exit 1; }
has_model=false
previous=''
for arg in "$@"; do
  case "$arg" in
    --compact-prompt|--compact-prompt=*) echo 'POC uses native Pi summary; --compact-prompt unsupported' >&2; exit 2 ;;
    --model=*) has_model=true ;;
  esac
  if [[ "$previous" == --model && -n "$arg" ]]; then has_model=true; fi
  if [[ "$previous" == --model || "$previous" == --provider || "$arg" == --model=* || "$arg" == --provider=* ]]; then
    case "$arg" in *[Mm][Ii][Nn][Ii][Mm][Aa][Xx]*) echo 'MiniMax excluded from this POC' >&2; exit 2 ;; esac
  fi
  previous="$arg"
done
$has_model || { echo 'Pass explicit --model; do not inherit global provider/model' >&2; exit 2; }

# The "sc." prefix shows in hc ls that self-compaction is on for this agent.
check_hc_name() {
  [[ -n "${HC_TERMINAL_ID:-}" ]] || return 0
  local name
  # Node parses the JSON: jq is not installed on every machine.
  name="$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null | "$NODE" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).name??"")}catch{}})')" || name=""
  if [[ ! "$name" =~ ^sc\.[a-z0-9][a-z0-9_.-]*$ ]]; then
    echo "hc terminal name '$name' does not start with 'sc.' (for example sc.builder-auth or sc.docs)." >&2
    echo "Example: hc run --bg --name sc.builder-auth /bin/bash $ROOT/launch.sh --provider <p> --model <m>" >&2
    exit 2
  fi
}

check_hc_name
exec "$PI" -e "$ROOT/adapter.ts" --compact-soft-at 100k --compact-at 120k --compact-buffer 20k "$@"

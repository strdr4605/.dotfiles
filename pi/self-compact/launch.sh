#!/bin/bash
set -euo pipefail
# Resolve the PATH symlink so the adapter path stays relative to this launcher.
ROOT="$(dirname "$(/usr/bin/perl -MCwd=abs_path -e 'print abs_path(shift)' "${BASH_SOURCE[0]}")")"
NODE="${PI_NODE:-}"
node_ok() { [[ "$("$1" --version 2>/dev/null)" =~ ^v(2[2-9]|[3-9][0-9])\. ]]; }
# hc terminals do not load the shell setup, so the first node on PATH can be an old one.
if [[ -z "$NODE" ]]; then
  for candidate in $(type -a -p node 2>/dev/null) /opt/homebrew/bin/node; do
    node_ok "$candidate" && { NODE="$candidate"; break; }
  done
fi
if [[ -z "$NODE" && -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  candidate="$(set +u; source "${NVM_DIR:-$HOME/.nvm}/nvm.sh" --no-use && nvm which default)" || candidate=''
  node_ok "$candidate" && NODE="$candidate"
fi
[[ -n "$NODE" ]] || { echo 'Requires Node 22 or newer; set PI_NODE' >&2; exit 1; }
PI="${PI_BIN:-$(command -v pi || true)}"
export PATH="$(dirname "$NODE"):$PATH"
version="$("$PI" --version 2>/dev/null || true)"
if [[ -z "${PI_BIN:-}" && "$version" != 1.8.0 ]]; then
  PI="$HOME/.local/share/pi-1.8.0/bin/pi"
  version="$("$PI" --version 2>/dev/null || true)"
fi
[[ "$version" == 1.8.0 ]] || { echo 'Requires Pi 1.8.0' >&2; exit 1; }
has_thresholds=false
for arg in "$@"; do
  case "$arg" in
    --compact-prompt|--compact-prompt=*) echo 'POC uses native Pi summary; --compact-prompt unsupported' >&2; exit 2 ;;
    --compact-soft-at|--compact-soft-at=*|--compact-at|--compact-at=*|--compact-buffer|--compact-buffer=*) has_thresholds=true ;;
  esac
done
# The "sc." prefix shows in hc ls that self-compaction is on for this agent.
check_hc_name() {
  [[ -n "${HC_TERMINAL_ID:-}" ]] || return 0
  local name
  # Node parses the JSON: jq is not installed on every machine.
  name="$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null | "$NODE" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).name??"")}catch{}})')" || name=""
  if [[ ! "$name" =~ ^sc\.[a-z0-9][a-z0-9_.-]*$ ]]; then
    echo "hc terminal name '$name' does not start with 'sc.' (for example sc.builder-auth or sc.docs)." >&2
    echo "Example: hc run --bg --name sc.builder-auth /bin/bash $ROOT/launch.sh --compact-soft-at 100k" >&2
    exit 2
  fi
}

check_hc_name
$has_thresholds || set -- --compact-soft-at 100k --compact-at 120k --compact-buffer 20k "$@"
exec "$PI" -e "$ROOT/adapter.ts" "$@"

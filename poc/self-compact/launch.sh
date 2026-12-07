#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE=/Users/tudors/.nvm/versions/node/v22.23.4/bin/node
PI=/Users/tudors/.nvm/versions/node/v22.23.4/lib/node_modules/@earendil-works/pi-coding-agent/dist/cli.js
export PATH="/Users/tudors/.nvm/versions/node/v22.23.4/bin:$PATH"
[[ "$($NODE --version)" == v22.23.4 ]] || { echo 'Requires Node 22.23.4' >&2; exit 1; }
[[ "$($NODE "$PI" --version)" == 1.8.0 ]] || { echo 'Requires Pi 1.8.0' >&2; exit 1; }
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
exec "$NODE" "$PI" -e "$ROOT/adapter.ts" --compact-soft-at 100k --compact-at 120k --compact-buffer 20k "$@"

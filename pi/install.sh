#!/usr/bin/env bash
# Install the pi setup that every machine needs.
# The script is idempotent. Run it as often as you like.

set -euo pipefail

node_bin="${PI_NODE:-node}"
# Pi 1.8.0 needs Node >=22.19.0. An explicit PI_NODE is validated like the PATH node.
if ! "$node_bin" -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 19) ? 0 : 1)'; then
  echo "Requires Node 22.19.0 or newer to install Pi 1.8.0 (tried $node_bin)" >&2
  exit 1
fi

prefix="$HOME/.local/share/pi-1.8.0"
if [[ "$("$prefix/bin/pi" --version 2>/dev/null || true)" != 1.8.0 ]]; then
  echo ">>>> Installing Pi 1.8.0 for self-compaction"
  npm install -g --prefix "$prefix" @earendil-works/pi-coding-agent@1.8.0
  [[ "$("$prefix/bin/pi" --version)" == 1.8.0 ]]
fi

if [[ "${1:-}" == --self-compact-only ]]; then
  exit 0
fi

packages=(
  "npm:pi-web-access"
  "git:github.com/DietrichGebert/ponytail"
  "npm:surf-cli"
)

if ! command -v pi >/dev/null; then
  echo "pi is not installed. Install it with: npm install -g @earendil-works/pi-coding-agent"
  exit 1
fi

for package in "${packages[@]}"; do
  echo ">>>> Installing pi package $package"
  pi install "$package"
done

if ! command -v surf >/dev/null; then
  echo ">>>> Installing the surf CLI"
  npm install -g surf-cli
fi

echo ">>>> Refreshing the pi model catalog"
pi update --models || echo "Catalog refresh failed. Run 'pi update --models' later."

echo ">>>> Next: run ./pi/surf-host.sh to connect surf to the browser"

#!/usr/bin/env node
// Status line for the self-compact worker: "60k used | WARN 55k | GATE 62k | AUTO 100k".
// Claude Code gives the status-line JSON on stdin. launch.sh sets the thresholds.

const input = await readStdin();
console.log(statusLine(input, process.env));

function statusLine(input, env) {
  const used = usedTokens(input);
  const warn = Number(env.CLAUDE_SC_WARN || 55000);
  const gate = Number(env.CLAUDE_SC_GATE || 62000);
  const auto = Number(env.CLAUDE_SC_AUTO || 100000);

  return `${used === null ? 'unknown' : k(used)} used | WARN ${k(warn)} | GATE ${k(gate)} | AUTO ${k(auto)}`;
}

// current_usage is null before the first response, and null or all zeros after a compaction.
// In both cases there is no reading, so show "unknown".
function usedTokens(input) {
  const usage = input?.context_window?.current_usage;
  if (!usage) return null;

  const used = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  return used > 0 ? used : null;
}

function k(tokens) {
  return `${Math.round(tokens / 1000)}k`;
}

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

#!/usr/bin/env node
// Status line for the self-compact worker: "[###==========~!|----] 72% 101.0k/140.0k WARN".
// Claude Code gives the status-line JSON on stdin. launch.sh sets the window and the thresholds.
//
// The bar has 20 cells, each 5% of the window (CLAUDE_SC_AUTO). The format is the same as
// context-bar.ts of disler/self-compact-pi-agent:
//   # used and cached   = used, not cached   - free
//   ~ WARN   ! GATE   | start of native compaction (about 33k below the window)
// A marker sits in the cell whose upper bound is its threshold. When 2 markers share a cell,
// the stronger one shows: | before ! before ~.
// The tag after the numbers is WARN or GATE when the used tokens are at or above that threshold.

const CELLS = 20;

const input = await readStdin();
console.log(statusLine(input, process.env));

function statusLine(input, env) {
  const auto = Number(env.CLAUDE_SC_AUTO || 100000);
  const gate = Number(env.CLAUDE_SC_GATE || auto - 38000);
  const warn = Number(env.CLAUDE_SC_WARN || gate - 7000);
  const compact = Number(env.CLAUDE_SC_COMPACT || auto - 33000);

  const usage = usedTokens(input);
  const pct = tokens => (tokens / auto) * 100;

  const bar = renderBar({
    usedPct: usage ? pct(usage.used) : null,
    cachedPct: usage ? pct(usage.cached) : 0,
    marks: [[warn, '~'], [gate, '!'], [compact, '|']].map(([tokens, mark]) => [pct(tokens), mark]),
  });

  const label = usage ? `${Math.round(Math.min(100, pct(usage.used)))}%` : '--%';
  const tokens = `${formatTokens(usage?.used)}/${formatTokens(auto)}`;
  const tag = !usage ? '' : usage.used >= gate ? ' GATE' : usage.used >= warn ? ' WARN' : '';

  return `[${bar}] ${label} ${tokens}${tag}`;
}

// current_usage is null before the first response, and null or all zeros after a compaction.
// In both cases there is no reading, so the bar shows no used cells and the label shows "--%".
function usedTokens(input) {
  const usage = input?.context_window?.current_usage;
  if (!usage) return null;

  const cached = usage.cache_read_input_tokens || 0;
  const used = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + cached;
  return used > 0 ? { used, cached } : null;
}

// marks: [percent, character] pairs, weakest first. A later mark overwrites an earlier one in the same cell.
function renderBar({ usedPct, cachedPct, marks }) {
  const width = 100 / CELLS;
  const cells = new Array(CELLS).fill('-');

  if (usedPct !== null) {
    const used = clamp(Math.ceil(clamp(usedPct, 0, 100) / width), 0, CELLS);
    const cached = Math.min(used, clamp(Math.ceil(clamp(cachedPct, 0, 100) / width), 0, CELLS));
    for (let i = 0; i < used; i++) cells[i] = i < cached ? '#' : '=';
  }

  for (const [pct, mark] of marks) cells[clamp(Math.ceil(pct / width) - 1, 0, CELLS - 1)] = mark;

  return cells.join('');
}

// 950 -> "950", 120000 -> "120.0k", 1000000 -> "1.00M", null -> "?"
function formatTokens(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '?';
  if (n < 1_000) return `${Math.round(n)}`;
  if (n < 1_000_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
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

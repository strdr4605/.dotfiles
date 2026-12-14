#!/usr/bin/env node
// Status line for the self-compact worker: "█████████████████╏▓┃ 94% 100.3k/107.0k WARN".
// Claude Code gives the status-line JSON on stdin. launch.sh sets the window and the thresholds.
//
// The bar has 20 cells, each 5% of the start of native compaction (CLAUDE_SC_COMPACT, about 33k
// below the window). A full bar agrees with "0% until auto-compact" of Claude Code. The format
// has the same layout as context-bar.ts of disler/self-compact-pi-agent, with shade blocks and no brackets:
//   █ used and cached   ▓ used, not cached   ░ free
//   ╏ WARN   ┃ GATE
// A marker sits in the cell whose upper bound is its threshold. When 2 markers share a cell,
// the stronger one shows: ┃ before ╏.
// The tag after the numbers is WARN or GATE when the used tokens are at or above that threshold.
// The tag is BLOCKED at the gate when the checkpoint is not fresh: hook.mjs then denies the tools.
// After the tag comes the checkpoint of this session, with the time of the last save:
//   14:32     below WARN, where no hook acts on the checkpoint (dim)
//   ✓ 14:32   from WARN up, saved after the last file change or Bash command (green)
//   ✗ 14:32   from WARN up, a change came after the save (yellow at WARN, red at the gate)
//   ∅         no checkpoint (dim below WARN, then yellow, red at the gate)
// "↻2" at the end is the number of compactions of this session.
// Colors: WARN and ╏ yellow, GATE, BLOCKED and ┃ red, █ green, ▓ cyan, ░ dim, ↻ magenta. NO_COLOR turns them off.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CELLS = 20;
const YELLOW = 33;
const RED = 31;
const GREEN = 32;
const DIM = 2;
const MAGENTA = 35;
const CELL_COLORS = { '█': GREEN, '▓': 36, '░': DIM, '╏': YELLOW, '┃': RED };

const input = await readStdin();
console.log(statusLine(input, process.env));

function statusLine(input, env) {
  const auto = Number(env.CLAUDE_SC_AUTO || 100000);
  const gate = Number(env.CLAUDE_SC_GATE || auto - 38000);
  const warn = Number(env.CLAUDE_SC_WARN || gate - 7000);
  const compact = Number(env.CLAUDE_SC_COMPACT || auto - 33000);

  const usage = usedTokens(input);
  const session = readSession(input, env);
  const pct = tokens => (tokens / compact) * 100;
  const paint = (text, color) => (env.NO_COLOR || !color ? text : `\x1b[${color}m${text}\x1b[0m`);

  const bar = renderBar({
    usedPct: usage ? pct(usage.used) : null,
    cachedPct: usage ? pct(usage.cached) : 0,
    marks: [[warn, '╏'], [gate, '┃']].map(([tokens, mark]) => [pct(tokens), mark]),
  });

  const level = !usage ? '' : usage.used >= gate ? 'GATE' : usage.used >= warn ? 'WARN' : '';
  const tag = level === 'GATE' && session && !session.fresh ? 'BLOCKED' : level;

  return [
    [...bar].map(cell => paint(cell, CELL_COLORS[cell])).join(''),
    usage ? `${Math.round(Math.min(100, pct(usage.used)))}%` : '--%',
    `${formatTokens(usage?.used)}/${formatTokens(compact)}`,
    tag && paint(tag, tag === 'WARN' ? YELLOW : RED),
    session && checkpointText(session, level, paint),
    session?.compactions > 0 && paint(`↻${session.compactions}`, MAGENTA),
  ].filter(Boolean).join(' ');
}

function checkpointText(session, level, paint) {
  const alarm = level === 'GATE' ? RED : level === 'WARN' ? YELLOW : DIM;
  if (!session.saved) return paint('∅', alarm);

  const time = session.saved.toTimeString().slice(0, 5);
  if (!level) return paint(time, DIM);
  return session.fresh ? paint(`✓ ${time}`, GREEN) : paint(`✗ ${time}`, alarm);
}

// The file names and the "fresh" rule are the same as in hook.mjs. Returns null when the session ID is not known.
// shortcut: only the file time is read, so an invalid checkpoint also shows as saved; use readCheckpoint of hook.mjs if that misleads.
function readSession(input, env) {
  const id = input?.session_id ?? '';
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return null;

  const dir = env.CLAUDE_SC_DIR || path.join(os.homedir(), '.local/state/claude-sc');
  let saved = null;
  try {
    saved = fs.statSync(path.join(dir, `${id}.md`)).mtime;
  } catch {}

  let state = {};
  try {
    state = JSON.parse(fs.readFileSync(path.join(dir, `${id}.state.json`), 'utf8'));
  } catch {}

  return {
    saved,
    fresh: saved !== null && saved.getTime() > (state.lastMutateAt ?? 0),
    compactions: state.compactions ?? 0,
  };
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
  const cells = new Array(CELLS).fill('░');

  if (usedPct !== null) {
    const used = clamp(Math.ceil(clamp(usedPct, 0, 100) / width), 0, CELLS);
    const cached = Math.min(used, clamp(Math.ceil(clamp(cachedPct, 0, 100) / width), 0, CELLS));
    for (let i = 0; i < used; i++) cells[i] = i < cached ? '█' : '▓';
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

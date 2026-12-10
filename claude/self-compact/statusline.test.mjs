// Fixture tests for statusline.mjs. Run: node --test claude/self-compact/statusline.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STATUSLINE = path.join(import.meta.dirname, 'statusline.mjs');

test('Worker window 140k: the bar ends at compaction 107k, markers for WARN 95k and GATE 102k', () => {
  assert.equal(run(usage(20000, 40000), window(140)), '[########====-----~-!] 56% 60.0k/107.0k');
});

test('Tag shows WARN at WARN and GATE at GATE', () => {
  assert.equal(run(usage(5000, 90000), window(140)), '[#################~-!] 89% 95.0k/107.0k WARN');
  assert.equal(run(usage(2000, 100000), window(140)), '[#################~#!] 95% 102.0k/107.0k GATE');
});

test('Orchestrator window 200k: the bar ends at compaction 167k', () => {
  assert.equal(run(usage(10000, 0), window(200)), '[==----------------~!] 6% 10.0k/167.0k');
});

test('Window 100k: the bar ends at compaction 67k, markers for WARN 55k and GATE 62k', () => {
  assert.equal(run(usage(1000, 0), window(100)), '[=---------------~-!-] 1% 1.0k/67.0k');
});

test('No reading before the first response or after a compaction', () => {
  const empty = '[-----------------~-!] --% ?/107.0k';

  assert.equal(run({ context_window: { current_usage: null } }, window(140)), empty);
  assert.equal(run(usage(0, 0), window(140)), empty);
  assert.equal(run(null, window(140)), empty);
});

test('Without launch.sh variables the window is 100k and the thresholds follow it', () => {
  assert.equal(run(usage(1000, 0), {}), '[=---------------~-!-] 1% 1.0k/67.0k');
});

test('Usage above the compaction start fills the bar and the label stops at 100%', () => {
  assert.equal(run(usage(150000, 0), window(140)), '[=================~=!] 100% 150.0k/107.0k GATE');
});

test('Checkpoint: time of the save, fresh or old only from WARN up, BLOCKED at the gate, compaction count', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-statusline-'));
  const env = { ...window(140), CLAUDE_SC_DIR: dir, TZ: 'UTC' };
  const at = tokens => ({ ...usage(tokens, 0), session_id: 'abc-123' });
  const saved = new Date('2026-12-10T14:32:00Z');
  const state = change => fs.writeFileSync(path.join(dir, 'abc-123.state.json'), JSON.stringify(change));

  assert.equal(run(at(1000), env), '[=----------------~-!] 1% 1.0k/107.0k ∅');
  assert.equal(run(at(102000), env), '[=================~=!] 95% 102.0k/107.0k BLOCKED ∅');

  fs.writeFileSync(path.join(dir, 'abc-123.md'), 'GOAL: x');
  fs.utimesSync(path.join(dir, 'abc-123.md'), saved, saved);
  assert.equal(run(at(1000), env), '[=----------------~-!] 1% 1.0k/107.0k 14:32');
  assert.equal(run(at(102000), env), '[=================~=!] 95% 102.0k/107.0k GATE ✓ 14:32');

  state({ lastMutateAt: saved.getTime() + 1000, compactions: 2 });
  assert.equal(run(at(1000), env), '[=----------------~-!] 1% 1.0k/107.0k 14:32 ↻2');
  assert.equal(run(at(95000), env), '[=================~-!] 89% 95.0k/107.0k WARN ✗ 14:32 ↻2');
  assert.equal(run(at(102000), env), '[=================~=!] 95% 102.0k/107.0k BLOCKED ✗ 14:32 ↻2');
});

test('Colors: cells, markers, the tag, the checkpoint and the compaction count', () => {
  const esc = (color, text) => `\x1b[${color}m${text}\x1b[0m`;
  const cells = [esc(32, '#'), ...Array(16).fill(esc(36, '=')), esc(33, '~'), esc(2, '-'), esc(31, '!')].join('');
  const line = `[${cells}] 89% 95.0k/107.0k ${esc(33, 'WARN')}`;
  const env = { ...window(140), NO_COLOR: '' };

  assert.equal(run(usage(90000, 5000), env), line);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-statusline-'));
  fs.writeFileSync(path.join(dir, 'abc-123.state.json'), JSON.stringify({ compactions: 2 }));
  assert.equal(run({ ...usage(90000, 5000), session_id: 'abc-123' }, { ...env, CLAUDE_SC_DIR: dir }), `${line} ${esc(33, '∅')} ${esc(35, '↻2')}`);
});

function run(input, env) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('CLAUDE_SC_')));
  const out = spawnSync('node', [STATUSLINE], { input: JSON.stringify(input), env: { ...clean, NO_COLOR: '1', ...env }, encoding: 'utf8' });

  assert.equal(out.status, 0, out.stderr);
  return out.stdout.trimEnd();
}

// The same formula as set_thresholds in launch.sh.
function window(k) {
  const auto = k * 1000;
  const compact = auto - 33000;
  const gate = compact - 5000;

  return {
    CLAUDE_SC_AUTO: String(auto),
    CLAUDE_SC_COMPACT: String(compact),
    CLAUDE_SC_GATE: String(gate),
    CLAUDE_SC_WARN: String(gate - 7000),
  };
}

function usage(input, cacheRead) {
  return { context_window: { current_usage: { input_tokens: input, cache_creation_input_tokens: 0, cache_read_input_tokens: cacheRead } } };
}

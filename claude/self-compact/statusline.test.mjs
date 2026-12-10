// Fixture tests for statusline.mjs. Run: node --test claude/self-compact/statusline.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const STATUSLINE = path.join(import.meta.dirname, 'statusline.mjs');

test('Worker window 140k: markers for WARN 95k, GATE 102k and compaction 107k', () => {
  assert.equal(run(usage(20000, 40000), window(140)), '[######===----~!|----] 43% 60.0k/140.0k');
});

test('Tag shows WARN at WARN and GATE at GATE', () => {
  assert.equal(run(usage(5000, 90000), window(140)), '[#############~!|----] 68% 95.0k/140.0k WARN');
  assert.equal(run(usage(2000, 100000), window(140)), '[#############~!|----] 73% 102.0k/140.0k GATE');
});

test('Orchestrator window 200k: GATE 162k and compaction 167k share a cell, | shows', () => {
  assert.equal(run(usage(10000, 0), window(200)), '[=--------------~|---] 5% 10.0k/200.0k');
});

test('Window 100k: markers for WARN 55k, GATE 62k and compaction 67k', () => {
  assert.equal(run(usage(1000, 0), window(100)), '[=----------~!|------] 1% 1.0k/100.0k');
});

test('No reading before the first response or after a compaction', () => {
  const empty = '[-------------~!|----] --% ?/140.0k';

  assert.equal(run({ context_window: { current_usage: null } }, window(140)), empty);
  assert.equal(run(usage(0, 0), window(140)), empty);
  assert.equal(run(null, window(140)), empty);
});

test('Without launch.sh variables the window is 100k and the thresholds follow it', () => {
  assert.equal(run(usage(1000, 0), {}), '[=----------~!|------] 1% 1.0k/100.0k');
});

test('Usage above the window fills the bar and the label stops at 100%', () => {
  assert.equal(run(usage(150000, 0), window(140)), '[=============~!|====] 100% 150.0k/140.0k GATE');
});

function run(input, env) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('CLAUDE_SC_')));
  const out = spawnSync('node', [STATUSLINE], { input: JSON.stringify(input), env: { ...clean, ...env }, encoding: 'utf8' });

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

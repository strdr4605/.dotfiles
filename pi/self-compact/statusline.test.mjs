import test from 'node:test';
import assert from 'node:assert/strict';
import { statusLine } from './statusline.ts';

const savedAt = new Date(2026, 11, 10, 14, 32).getTime();
const worker = (tokens, options = {}) => statusLine({
  tokens, cachedTokens: 0, warnTokens: 120000, forcedTokens: 140000, noColor: true, ...options,
});

test('worker notice and no reading: plain cells, no checkpoint', () => {
  assert.equal(worker(100000, { cachedTokens: 35000 }), '█████▓▓▓▓▓▓▓▓▓▓░░╏░┃ 71% 100.0k/140.0k ∅');
  assert.equal(worker(null, { cachedTokens: 90000 }), '░░░░░░░░░░░░░░░░░╏░┃ --% ?/140.0k ∅');
  assert.equal(worker(950, { cachedTokens: 90000, savedAt }), '█░░░░░░░░░░░░░░░░╏░┃ 1% 950/140.0k 14:32');
});

test('warning and gate distinguish fresh, stale and absent checkpoints', () => {
  const stale = { savedAt, lastMutateAt: savedAt, cycle: 2 };
  assert.equal(worker(120000, { savedAt }), '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓╏░┃ 86% 120.0k/140.0k WARN ✓ 14:32');
  assert.equal(worker(120000, stale), '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓╏░┃ 86% 120.0k/140.0k WARN ✗ 14:32 ↻2');
  assert.equal(worker(140000, { savedAt }), '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓╏▓┃ 100% 140.0k/140.0k GATE ✓ 14:32');
  assert.equal(worker(140000, stale), '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓╏▓┃ 100% 140.0k/140.0k BLOCKED ✗ 14:32 ↻2');
  assert.equal(worker(150000), '▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓╏▓┃ 100% 150.0k/140.0k BLOCKED ∅');
});

test('the real upstream lock shows BLOCKED below the gate', () => {
  assert.equal(worker(1000, { locked: true }), '▓░░░░░░░░░░░░░░░░╏░┃ 1% 1.0k/140.0k BLOCKED ∅');
});

test('77000/140000 is 55% and fills 11 cells, not 12', () => {
  const line = worker(77000);
  assert.equal(line, '▓▓▓▓▓▓▓▓▓▓▓░░░░░░╏░┃ 55% 77.0k/140.0k ∅');
  assert.equal([...line].slice(0, 11).every(cell => cell === '▓'), true);
});

test('zero thresholds show 0% and no NaN', () => {
  const line = statusLine({ tokens: 0, cachedTokens: 0, warnTokens: 0, forcedTokens: 0, noColor: true });
  assert.equal(line, '╏░░░░░░░░░░░░░░░░░░┃ 0% 0/0 BLOCKED ∅');
  assert.doesNotMatch(line, /NaN/);
});

test('forced marker wins a shared cell', () => {
  assert.equal(worker(null, { warnTokens: 140000 }), '░░░░░░░░░░░░░░░░░░░┃ --% ?/140.0k ∅');
});

test('ANSI colors and NO_COLOR', () => {
  const esc = (color, text) => `\x1b[${color}m${text}\x1b[0m`;
  const options = { cachedTokens: 5000, cycle: 2 };
  const bar = esc(32, '█') + esc(36, '▓').repeat(16) + esc(33, '╏') + esc(2, '░') + esc(31, '┃');
  assert.equal(worker(120000, { ...options, noColor: false }),
    `${bar} 86% 120.0k/140.0k ${esc(33, 'WARN')} ${esc(33, '∅')} ${esc(35, '↻2')}`);
  assert.doesNotMatch(worker(120000, options), /\x1b/);
});

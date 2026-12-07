import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PI_DIST } from './pi-dist.mjs';

const { ProgramStatusReporter } = await import(join(PI_DIST, 'modes/interactive/program-status-reporter.js'));

test('actual smoke event replay exposes intermediate root done before handoff', () => {
  const events = readFileSync(new URL('./verification/2026-12-06T19-35-52.774Z/rpc.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse);
  const reports = [];
  const reporter = new ProgramStatusReporter(() => ({ setProgramStatus: status => reports.push(status) }), () => 'self-compact-review');
  const handoff = events.findIndex(e => e.type === 'message_end' && e.message?.customType === 'self-compact-handoff');
  assert.ok(handoff > 0);
  for (const event of events.slice(0, handoff)) reporter.handleEvent(event);
  assert.ok(reports.some(s => s.state === 'done'), 'OSC root done is emitted before checkpoint delivery');
  assert.ok(reports.some(s => s.state === 'working' && s.message === 'Compacting context'));
  for (const event of events.slice(handoff)) reporter.handleEvent(event);
  assert.equal(reports.at(-1).state, 'done');
  // This tests Pi's actual status reporter. It does not test a live hc wait or a PTY.
});
